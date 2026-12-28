import { joinPaths, convertExpressPath } from "./express/paths.js";
import type { FoundRoute } from "./express/routes.js";

export interface OpenApiDocument {
  openapi: "3.1.2";
  info: { title: string; version: string; description?: string };
  servers?: Array<{ url: string }>;
  paths: Record<string, Record<string, unknown>>;
  tags?: Array<{ name: string }>;
  components: Record<string, unknown>;
}

export function routesToOpenApi(
  routes: FoundRoute[],
  title = "ExpressFlow API",
  version = "1.0.0",
): OpenApiDocument {
  const document: OpenApiDocument = {
    openapi: "3.1.2",
    info: { title, version },
    paths: {},
    components: {},
  };

  for (const route of routes) {
    const mountPrefix = route.mountChain?.join("") ?? "";
    const fullExpressPath = joinPaths(mountPrefix, route.path);
    const converted = convertExpressPath(fullExpressPath, "unknown");

    for (const openApiPath of converted.openApiPaths) {
      document.paths[openApiPath] ??= {};
      for (const method of route.method === "ALL"
        ? ["get", "post", "put", "patch", "delete"]
        : [route.method.toLowerCase()]) {
        if (document.paths[openApiPath][method]) continue;
        const requestBody = route.requestBody
          ? {
              description: "Fields observed in request.body. Confirm their types and requirements.",
              content: {
                [route.requestBody.contentType === "application/json" ? "application/json" : "*/*"]: {
                  schema: {
                    ...route.requestBody.schema,
                    "x-expressflow-evidence": "clue",
                  },
                },
              },
              "x-expressflow-evidence": "clue",
              "x-expressflow-fields": route.requestBody.fields,
            }
          : undefined;
        const responses: Record<string, unknown> = Object.fromEntries(
          (route.responses ?? []).map((response) => [
            response.status,
            {
              description: response.description,
              ...(response.schema && response.status !== "204"
                ? {
                    content: {
                      [response.contentType ?? "application/json"]: {
                        schema: {
                          ...response.schema,
                          "x-expressflow-evidence": response.evidence,
                        },
                        ...(response.example !== undefined
                          ? {
                              examples: {
                                handler: {
                                  summary: "Literal response from the handler",
                                  value: response.example,
                                },
                              },
                            }
                          : {}),
                      },
                    },
                  }
                : {}),
              "x-expressflow-evidence": response.evidence,
            },
          ]),
        );
        if (Object.keys(responses).length === 0) {
          responses.default = {
            description: "No response could be confirmed from this handler.",
            "x-expressflow-evidence": "unknown",
          };
        }
        const summary = createSummary(method, openApiPath);
        document.paths[openApiPath][method] = {
          operationId: createOperationId(method, openApiPath),
          summary,
          description: createDescription(method, openApiPath),
          tags: [tagFromPath(openApiPath)],
          parameters: parameterSchemas(openApiPath, route),
          ...(requestBody ? { requestBody } : {}),
          responses,
          "x-expressflow-evidence": "inferred",
          "x-expressflow-review": true,
        };
      }
    }
  }

  const tags = [...new Set(Object.values(document.paths).flatMap((pathItem) =>
    Object.values(pathItem).flatMap((operation) => {
      const typed = operation as { tags?: string[] };
      return typed.tags ?? [];
    }),
  ))].sort();
  document.tags = tags.map((name) => ({ name }));
  return document;
}

function createOperationId(method: string, openApiPath: string): string {
  const slug = openApiPath
    .replace(/[{}]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  return `${method}_${slug || "root"}`;
}

function tagFromPath(openApiPath: string): string {
  const segment = openApiPath.split("/").find((part) => part && !part.includes("{"));
  return segment ? segment[0]!.toUpperCase() + segment.slice(1) : "General";
}

function resourceFromPath(openApiPath: string): { singular: string; plural: string; hasId: boolean } {
  const segments = openApiPath.split("/").filter(Boolean);
  const resource = [...segments].reverse().find((part) => !part.startsWith("{")) ?? "resource";
  const plural = resource;
  const singular = resource.endsWith("ies")
    ? `${resource.slice(0, -3)}y`
    : resource.endsWith("s")
      ? resource.slice(0, -1)
      : resource;
  return {
    singular,
    plural,
    hasId: segments.some((part) => part.startsWith("{")),
  };
}

function createSummary(method: string, openApiPath: string): string {
  const resource = resourceFromPath(openApiPath);
  switch (method.toLowerCase()) {
    case "get":
      return resource.hasId ? `Get ${resource.singular} by ID` : `List ${resource.plural}`;
    case "post":
      return `Create ${resource.singular}`;
    case "put":
      return `Replace ${resource.singular}`;
    case "patch":
      return `Update ${resource.singular}`;
    case "delete":
      return `Delete ${resource.singular}`;
    default:
      return `${method.toUpperCase()} ${openApiPath}`;
  }
}

function createDescription(method: string, openApiPath: string): string {
  const resource = resourceFromPath(openApiPath);
  switch (method.toLowerCase()) {
    case "get":
      return resource.hasId
        ? `Returns one ${resource.singular} by its ID.`
        : `Returns the ${resource.plural} collection.`;
    case "post":
      return `Creates a ${resource.singular}.`;
    case "put":
      return `Replaces a ${resource.singular}.`;
    case "patch":
      return `Updates one ${resource.singular} by its ID.`;
    case "delete":
      return `Deletes one ${resource.singular} by its ID.`;
    default:
      return `Handles the ${method.toUpperCase()} operation for ${openApiPath}.`;
  }
}

function parameterSchemas(openApiPath: string, route: FoundRoute): unknown[] {
  return [...openApiPath.matchAll(/\{([^}]+)\}/g)].map((match) => ({
    name: match[1],
    in: "path",
    required: true,
    schema: { type: route.numericPathParams?.includes(match[1]!) ? "integer" : "string" },
  }));
}
