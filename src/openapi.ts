import { joinPaths, convertExpressPath } from "./express/paths.js";
import type { FoundRoute } from "./express/routes.js";
import type { RouteDiagnostic } from "./express/project-routes.js";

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
  expressMajor: 4 | 5 | "unknown" = "unknown",
  diagnostics?: RouteDiagnostic[],
  errorSchema?: Record<string, unknown>,
): OpenApiDocument {
  const document: OpenApiDocument = {
    openapi: "3.1.2",
    info: { title, version },
    paths: {},
    components: {},
  };
  const emittedOperations = new Map<string, { path: string; route: FoundRoute }>();
  const usedOperationIds = new Set<string>();
  const reportedConflictKeys = new Set<string>(
    (diagnostics ?? [])
      .filter((diagnostic) => diagnostic.code === "EF204")
      .map((diagnostic) => `${diagnostic.file}:${diagnostic.line}:${diagnostic.column}`),
  );
  let anyAuthRequired = false;

  for (const route of routes) {
    const mountPrefix = route.mountChain?.join("") ?? "";
    const fullExpressPath = joinPaths(mountPrefix, route.path);
    const converted = convertExpressPath(fullExpressPath, expressMajor);
    if (converted.unresolved || converted.openApiPaths.length === 0) {
      diagnostics?.push({
        code: "EF202",
        severity: "warning",
        file: route.file,
        line: route.line,
        column: route.column,
        message: `Cannot represent route path "${fullExpressPath}" in OpenAPI${converted.notes.length ? `: ${converted.notes.join(" ")}` : "."}`,
      });
      continue;
    }

    for (const openApiPath of converted.openApiPaths) {
      for (const method of route.method === "ALL"
        ? ["get", "post", "put", "patch", "delete"]
        : [route.method.toLowerCase()]) {
        const canonicalPath = openApiPath.replace(/\{[^}]+\}/g, "{}");
        const operationKey = `${method}:${canonicalPath}`;
        const first = emittedOperations.get(operationKey);
        if (first) {
          const conflictKey = `${route.file}:${route.line}:${route.column}`;
          if (!reportedConflictKeys.has(conflictKey)) {
            reportedConflictKeys.add(conflictKey);
            diagnostics?.push({
              code: "EF204",
              severity: "error",
              file: route.file,
              line: route.line,
              column: route.column,
              message: `${method.toUpperCase()} ${openApiPath} conflicts with ${method.toUpperCase()} ${first.path}; the first operation was kept.`,
            });
          }
          continue;
        }
        emittedOperations.set(operationKey, { path: openApiPath, route });
        document.paths[openApiPath] ??= {};
        const requestBody = route.requestBody
          ? {
              description: route.requestBody.evidence === "inferred"
                ? "Auto-detected from your code. Please check before sharing."
                : "Fields seen in request.body. Check types and required status.",
              required: route.requestBody.required,
              content: {
                [route.requestBody.contentType !== "unknown" ? route.requestBody.contentType : "*/*"]: {
                  schema: {
                    ...route.requestBody.schema,
                    "x-expressflow-evidence": route.requestBody.evidence,
                  },
                },
              },
              "x-expressflow-evidence": route.requestBody.evidence,
              "x-expressflow-fields": route.requestBody.fields,
            }
          : undefined;
        const responses: Record<string, unknown> = Object.fromEntries(
          (route.responses ?? []).map((response) => {
            const isErrorStatus = Number(response.status) >= 400;
            const resolvedSchema = response.schema ?? (isErrorStatus ? errorSchema : undefined);
            return [
              response.status,
              {
                description: response.description,
                ...(resolvedSchema && response.status !== "204"
                  ? {
                      content: {
                        [response.contentType ?? "application/json"]: {
                          schema: {
                            ...resolvedSchema,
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
            ];
          }),
        );
        if (Object.keys(responses).length === 0) {
          responses.default = {
            description: "No response found in this handler yet. Add it in expressflow.overrides.json if needed.",
            "x-expressflow-evidence": "unknown",
            "x-expressflow-reason": "No res.json(), res.send(), or res.sendStatus() call was found while reading this handler.",
            "x-expressflow-suggestion": "Add a response in expressflow.overrides.json, or return a response using res.status(code).json(...).",
          };
        }
        const summary = createSummary(method, openApiPath);
        let operationId = createOperationId(method, openApiPath);
        if (usedOperationIds.has(operationId)) {
          let suffix = 2;
          while (usedOperationIds.has(`${operationId}${suffix}`)) suffix += 1;
          operationId = `${operationId}${suffix}`;
        }
        usedOperationIds.add(operationId);
        if (route.authRequired) {
          anyAuthRequired = true;
          if (!responses["401"]) {
            responses["401"] = {
              description: "Authentication required",
              "x-expressflow-evidence": "inferred",
            };
          }
        }
        document.paths[openApiPath][method] = {
          operationId,
          summary,
          description: createDescription(method, openApiPath),
          tags: [tagFromPath(openApiPath)],
          parameters: parameterSchemas(openApiPath, route),
          ...(route.authRequired ? { security: [{ bearerAuth: [] }] } : {}),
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
  if (anyAuthRequired) {
    document.components.securitySchemes = {
      ...((document.components.securitySchemes as Record<string, unknown> | undefined) ?? {}),
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        "x-expressflow-evidence": "inferred",
      },
    };
  }
  if (errorSchema) {
    document.components.schemas = {
      ...((document.components.schemas as Record<string, unknown> | undefined) ?? {}),
      ErrorResponse: {
        ...errorSchema,
        "x-expressflow-evidence": "inferred",
      },
    };
  }
  return document;
}

function createOperationId(method: string, openApiPath: string): string {
  const parts = openApiPath
    .split("/")
    .filter(Boolean)
    .map((part) => part.replace(/[{}]/g, ""))
    .filter((part) => !/^api$/i.test(part) && !/^v\d+$/i.test(part))
    .flatMap((part) => part.split(/[^A-Za-z0-9]+/))
    .filter(Boolean)
    .map((part) => part[0]!.toUpperCase() + part.slice(1).toLowerCase());
  return `${method.toLowerCase()}${parts.join("") || "Root"}`;
}

function tagFromPath(openApiPath: string): string {
  const segments = openApiPath.split("/").filter((part) => part && !part.includes("{"));
  const resource = segments.find((part) => !/^api$/i.test(part) && !/^v\d+$/i.test(part)) ?? segments[0];
  return resource ? resource[0]!.toUpperCase() + resource.slice(1) : "General";
}

function singularize(word: string): string {
  const lower = word.toLowerCase();
  if (lower.endsWith("ss") || lower.endsWith("us") || lower.endsWith("is")) return word;
  if (lower.endsWith("ies") && word.length > 3) return `${word.slice(0, -3)}y`;
  if (lower.endsWith("s") && word.length > 1) return word.slice(0, -1);
  return word;
}

function resourceFromPath(openApiPath: string): { singular: string; plural: string; hasId: boolean } {
  const segments = openApiPath.split("/").filter(Boolean);
  const resource = [...segments].reverse().find((part) => !part.startsWith("{")) ?? "resource";
  const lastSegment = segments[segments.length - 1] ?? "";
  return {
    singular: singularize(resource),
    plural: resource,
    hasId: lastSegment.startsWith("{"),
  };
}

function createSummary(method: string, openApiPath: string): string {
  const normalized = openApiPath.toLowerCase();
  if (method.toLowerCase() === "get") {
    if (/^\/api\/v\d+$/.test(normalized)) return "Get API information";
    if (normalized.endsWith("/health/live")) return "Check API liveness";
    if (normalized.endsWith("/health/ready")) return "Check API readiness";
  }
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
  const normalized = openApiPath.toLowerCase();
  if (method.toLowerCase() === "get") {
    if (/^\/api\/v\d+$/.test(normalized)) return "Returns basic API information and available resource links.";
    if (normalized.endsWith("/health/live")) return "Checks whether the API process is running.";
    if (normalized.endsWith("/health/ready")) return "Checks whether the API is ready to accept requests.";
  }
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
  const pathParams = [...openApiPath.matchAll(/\{([^}]+)\}/g)].map((match) => ({
    name: match[1],
    in: "path",
    required: true,
    schema: { type: route.numericPathParams?.includes(match[1]!) ? "integer" : "string" },
  }));
  const queryParams = (route.queryParams ?? []).map((param) => ({
    name: param.name,
    in: "query",
    required: false,
    description: param.description,
    schema: param.schema,
  }));
  return [...pathParams, ...queryParams];
}
