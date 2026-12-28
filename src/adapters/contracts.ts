import type { ParsedSource } from "../parser.js";

export interface ContractHints {
  schemas: Record<string, unknown>;
  responseStatuses: Record<string, string[]>;
  warnings: string[];
  authLikeNames: string[];
}

function objectProperties(node: unknown): Record<string, unknown> {
  if (!node || typeof node !== "object") return {};
  const record = node as Record<string, unknown>;
  if (record.type !== "ObjectExpression") return {};
  const properties = (record.properties as unknown[] | undefined) ?? [];
  const output: Record<string, unknown> = {};
  for (const property of properties) {
    if (!property || typeof property !== "object") continue;
    const item = property as Record<string, unknown>;
    const key = item.key as { name?: string; value?: unknown } | undefined;
    const name = key?.name ?? (typeof key?.value === "string" ? key.value : null);
    if (!name) continue;
    const value = item.value as Record<string, unknown> | undefined;
    const call = value?.type === "CallExpression"
      ? value
      : undefined;
    const chain = call?.callee as { type?: string; property?: { name?: string }; object?: unknown } | undefined;
    const propertyName = chain?.property?.name;
    if (propertyName === "string" || propertyName === "email" || propertyName === "uuid" || propertyName === "url") {
      output[name] = { type: "string" };
    } else if (propertyName === "number") {
      output[name] = { type: "number" };
    } else if (propertyName === "boolean") {
      output[name] = { type: "boolean" };
    } else if (propertyName === "array") {
      output[name] = { type: "array", items: {} };
    } else {
      output[name] = {};
    }
  }
  return output;
}

export function extractContractHints(parsed: ParsedSource): ContractHints {
  const hints: ContractHints = { schemas: {}, responseStatuses: {}, warnings: [], authLikeNames: [] };
  if (!parsed.ast) return hints;

  function visit(node: unknown): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const record = node as Record<string, unknown>;

    if (record.type === "VariableDeclarator") {
      const id = record.id as { name?: string } | undefined;
      const init = record.init as Record<string, unknown> | undefined;
      if (id?.name && init?.type === "CallExpression") {
        const call = init;
        const callee = call.callee as { type?: string; object?: unknown; property?: { name?: string } } | undefined;
        if (callee?.type === "MemberExpression" && callee.object && typeof callee.object === "object") {
          const objectName = (callee.object as { name?: string }).name;
          const propertyName = callee.property?.name;
          if (objectName === "z" && propertyName === "object") {
            const argument = (call.arguments as unknown[] | undefined)?.[0];
            hints.schemas[id.name] = {
              type: "object",
              properties: objectProperties(argument),
              additionalProperties: true,
              "x-expressflow-evidence": "inferred",
            };
          }
          if (objectName === "Joi" && propertyName === "object") {
            const argument = (call.arguments as unknown[] | undefined)?.[0];
            hints.schemas[id.name] = {
              type: "object",
              properties: objectProperties(argument),
              additionalProperties: true,
              "x-expressflow-evidence": "inferred",
            };
          }
        }
      }
    }

    if (record.type === "CallExpression") {
      const call = record;
      const callee = call.callee as { type?: string; property?: { name?: string }; object?: unknown } | undefined;
      if (callee?.type === "MemberExpression") {
        const method = callee.property?.name;
        if (method === "status") {
          const argument = (call.arguments as unknown[] | undefined)?.[0] as { value?: unknown } | undefined;
          if (typeof argument?.value === "number") {
            const status = String(argument.value);
            hints.responseStatuses[status] ??= [];
          }
        }
      }
    }

    for (const [key, child] of Object.entries(record)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      visit(child);
    }
  }
  visit(parsed.ast);
  return hints;
}
