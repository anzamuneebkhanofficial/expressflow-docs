import type { ParsedSource } from "../parser.js";
import {
  analyzeHandlerContracts,
  type RequestBodyClue,
  type ResponseContract,
} from "./handler-contracts.js";

export interface FoundRoute {
  method: string;
  path: string;
  file: string;
  line: number;
  column: number;
  mountChain?: string[];
  requestBody?: RequestBodyClue;
  responses?: ResponseContract[];
  numericPathParams?: string[];
  queryParams?: Array<{
    name: string;
    required: false;
    description: string;
    schema: Record<string, unknown>;
  }>;
  authRequired?: boolean;
}

function getString(node: unknown): string | null {
  if (!node || typeof node !== "object") return null;
  const value = node as { type?: string; value?: unknown };
  if (value.type === "StringLiteral" && typeof value.value === "string") return value.value;
  return null;
}

function getStrings(node: unknown): string[] {
  const direct = getString(node);
  if (direct !== null) return [direct];
  if (!node || typeof node !== "object") return [];
  const value = node as { type?: string; elements?: unknown[] };
  if (value.type !== "ArrayExpression" || !Array.isArray(value.elements)) return [];
  const paths = value.elements.map(getString);
  return paths.every((item): item is string => item !== null)
    ? [...new Set(paths)]
    : [];
}

function findRouteCall(node: unknown): { arguments?: unknown[]; loc?: { start: { line: number; column: number } } } | null {
  if (!node || typeof node !== "object") return null;
  if ((node as { type?: string }).type !== "CallExpression") return null;

  const call = node as {
    callee?: { type?: string; property?: unknown; object?: unknown };
    arguments?: unknown[];
    loc?: { start: { line: number; column: number } };
  };
  const property = call.callee?.property as { type?: string; name?: string; value?: unknown } | undefined;
  const method = property?.type === "Identifier"
    ? property.name
    : typeof property?.value === "string"
      ? property.value
      : undefined;
  if (method === "route") return call;

  if (call.callee?.type === "MemberExpression") {
    return findRouteCall(call.callee.object);
  }
  return null;
}

export function extractLiteralRoutes(parsed: ParsedSource): FoundRoute[] {
  if (!parsed.ast) return [];
  const program = parsed.ast.program;
  const routes: FoundRoute[] = [];
  const methods = new Set(["get", "post", "put", "patch", "delete", "options", "head", "all"]);

  function visit(node: unknown): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }

    const value = node as Record<string, unknown>;
    if (value.type === "CallExpression") {
      const call = value as {
        callee?: { type?: string; property?: unknown; computed?: boolean };
        arguments?: unknown[];
        loc?: { start: { line: number; column: number } };
        object?: unknown;
      };
      if (call.callee?.type === "MemberExpression") {
        const property = call.callee.property as { type?: string; name?: string; value?: unknown };
        const method = property.type === "Identifier"
          ? property.name?.toLowerCase()
          : typeof property.value === "string"
            ? property.value.toLowerCase()
            : undefined;
        const calleeObject = (call.callee as { object?: unknown }).object;
        const receiverName = calleeObject && typeof calleeObject === "object"
          ? (calleeObject as { name?: unknown }).name
          : undefined;
        if (["req", "request", "res", "response"].includes(String(receiverName))) {
          for (const [key, child] of Object.entries(value)) {
            if (key === "loc" || key === "start" || key === "end") continue;
            visit(child);
          }
          return;
        }
        if (
          calleeObject &&
          typeof calleeObject === "object" &&
          (calleeObject as { type?: string }).type === "CallExpression"
        ) {
          const routeCall = findRouteCall(calleeObject);
          if (routeCall && method && methods.has(method) && routeCall.arguments?.[0]) {
            const routePaths = getStrings(routeCall.arguments[0]);
            if (routePaths.length > 0) {
              const contracts = analyzeHandlerContracts(call.arguments ?? [], program);
              for (const routePath of routePaths) {
                routes.push({
                  method: method === "all" ? "ALL" : method.toUpperCase(),
                  path: routePath,
                  file: parsed.file,
                  line: routeCall.loc?.start.line ?? call.loc?.start.line ?? 1,
                  column: (routeCall.loc?.start.column ?? call.loc?.start.column ?? 0) + 1,
                  ...contracts,
                });
              }
            }
          }
        }
        if (method && methods.has(method) && call.arguments?.[0]) {
          const routePaths = getStrings(call.arguments[0]);
          if (routePaths.length > 0) {
            const contracts = analyzeHandlerContracts(call.arguments.slice(1), program);
            for (const routePath of routePaths) {
              routes.push({
                method: method === "all" ? "ALL" : method.toUpperCase(),
                path: routePath,
                file: parsed.file,
                line: call.loc?.start.line ?? 1,
                column: (call.loc?.start.column ?? 0) + 1,
                ...contracts,
              });
            }
          }
        }
      }
    }

    for (const [key, child] of Object.entries(value)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      visit(child);
    }
  }

  visit(parsed.ast);
  return routes.sort((a, b) =>
    a.file.localeCompare(b.file) ||
    a.line - b.line ||
    a.column - b.column ||
    a.method.localeCompare(b.method));
}

export function extractMountPrefixes(parsed: ParsedSource): string[] {
  if (!parsed.ast) return [];
  const prefixes: string[] = [];
  function visit(node: unknown): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const value = node as Record<string, unknown>;
    if (value.type === "CallExpression") {
      const callee = (value.callee as { property?: { name?: string } } | undefined)?.property;
      if (callee?.name === "use") {
        const args = value.arguments as unknown[] | undefined;
        if (args?.[0]) {
          const prefix = getString(args[0]);
          if (prefix) prefixes.push(prefix);
        }
      }
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      visit(child);
    }
  }
  visit(parsed.ast);
  return [...new Set(prefixes)].sort();
}
