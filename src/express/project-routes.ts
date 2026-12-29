import path from "node:path";
import { createPathsMatcher, getTsconfig } from "get-tsconfig";
import { ResolverFactory } from "oxc-resolver";
import { collectSourceFiles, type SourceFile } from "../project/walker.js";
import { parseSource, type ParsedSource } from "../parser.js";
import {
  analyzeHandlerContracts,
  type HandlerContractOptions,
  type HandlerContractSource,
} from "./handler-contracts.js";
import { joinPaths } from "./paths.js";
import type { FoundRoute } from "./routes.js";

type AstNode = Record<string, unknown>;
type SymbolKind = "app" | "router" | "express" | "router-factory" | "namespace" | "app-factory";

interface ResolvedValue {
  kind: SymbolKind;
  id?: string;
  module?: ModuleModel;
  functionNode?: AstNode;
  objectNode?: AstNode;
  mergeParams?: boolean;
}

interface ImportBinding {
  specifier: string;
  imported: string;
}

interface ModuleModel {
  file: SourceFile;
  parsed: ParsedSource;
  bindings: Map<string, ImportBinding>;
  variables: Map<string, unknown>;
  functions: Map<string, AstNode>;
  exports: Map<string, unknown>;
  reExports: Map<string, { specifier: string; imported: string }>;
  starExports: string[];
  scopeId?: string;
  scopeBindings?: Set<string>;
}

interface RawRoute extends FoundRoute {
  routerId: string;
}

interface MountEdge {
  parentId: string;
  childId: string;
  prefixes: string[];
  file: string;
  line: number;
  column: number;
  authRequired?: boolean;
}

export interface RouteDiagnostic {
  code: "EF202" | "EF203" | "EF204" | "EF205" | "EF206" | "EF207";
  severity: "warning" | "error" | "info";
  file: string;
  line: number;
  column: number;
  message: string;
  why?: string;
  suggestion?: string;
}

export interface ProjectRouteDiscovery {
  routes: FoundRoute[];
  diagnostics: RouteDiagnostic[];
  errorSchema?: Record<string, unknown>;
}

const SOURCE_EXTENSIONS = [".js", ".mjs", ".cjs", ".ts", ".mts", ".cts"];
const ROUTE_METHODS = new Set([
  "get", "post", "put", "patch", "delete", "options", "head", "all",
]);

function astNode(value: unknown): AstNode | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as AstNode
    : null;
}

function nodeChildren(value: AstNode): unknown[] {
  return Object.entries(value)
    .filter(([key]) => !["loc", "start", "end", "leadingComments", "trailingComments"].includes(key))
    .flatMap(([, child]) => Array.isArray(child) ? child : [child]);
}

function identifier(value: unknown): string | null {
  const current = astNode(value);
  return current?.type === "Identifier" && typeof current.name === "string"
    ? current.name
    : null;
}

function stringLiteral(value: unknown): string | null {
  const current = astNode(value);
  return current?.type === "StringLiteral" && typeof current.value === "string"
    ? current.value
    : null;
}

function staticName(value: unknown): string | null {
  const current = astNode(value);
  if (current?.type === "Identifier" && typeof current.name === "string") return current.name;
  if (current?.type === "StringLiteral" && typeof current.value === "string") return current.value;
  return null;
}

function memberName(value: unknown): string | null {
  const current = astNode(value);
  if (current?.type !== "MemberExpression") return null;
  return staticName(current.property);
}

function callArguments(value: unknown): unknown[] {
  const current = astNode(value);
  return current?.type === "CallExpression" && Array.isArray(current.arguments)
    ? current.arguments
    : [];
}

function callCallee(value: unknown): unknown {
  return astNode(value)?.callee;
}

function callExpression(value: unknown): boolean {
  return astNode(value)?.type === "CallExpression";
}

function sourceLocation(value: unknown): { line: number; column: number } {
  const location = astNode(astNode(value)?.loc)?.start;
  const start = astNode(location);
  return {
    line: typeof start?.line === "number" ? start.line : 1,
    column: typeof start?.column === "number" ? start.column + 1 : 1,
  };
}

function topLevelStatements(program: unknown): AstNode[] {
  const current = astNode(program);
  if (!Array.isArray(current?.body)) return [];
  return current.body.map(astNode).filter((item): item is AstNode => item !== null);
}

function variableDeclarators(value: unknown): AstNode[] {
  const current = astNode(value);
  if (current?.type === "ExportNamedDeclaration") return variableDeclarators(current.declaration);
  if (current?.type !== "VariableDeclaration" || !Array.isArray(current.declarations)) return [];
  return current.declarations.map(astNode).filter((item): item is AstNode => item !== null);
}

function propertyValue(property: unknown): { name: string; value: unknown } | null {
  const current = astNode(property);
  if (current?.type !== "ObjectProperty" && current?.type !== "ObjectMethod") return null;
  const name = staticName(current.key);
  if (!name) return null;
  if (current.type === "ObjectMethod") return { name, value: current };
  if (current.shorthand === true) return { name, value: current.key };
  return { name, value: current.value };
}

function moduleId(file: SourceFile): string {
  return path.resolve(file.absolutePath);
}

function makeModule(file: SourceFile, parsed: ParsedSource): ModuleModel {
  const model: ModuleModel = {
    file,
    parsed,
    bindings: new Map(),
    variables: new Map(),
    functions: new Map(),
    exports: new Map(),
    reExports: new Map(),
    starExports: [],
  };
  if (!parsed.ast) return model;

  for (const statement of topLevelStatements(parsed.ast.program)) {
    if (statement.type === "FunctionDeclaration") {
      const name = identifier(statement.id);
      if (name) model.functions.set(name, statement);
    }

    if (statement.type === "ImportDeclaration") {
      const specifier = stringLiteral(statement.source);
      if (!specifier || !Array.isArray(statement.specifiers)) continue;
      for (const rawSpecifier of statement.specifiers) {
        const importSpecifier = astNode(rawSpecifier);
        const local = identifier(importSpecifier?.local);
        if (!local) continue;
        const imported = importSpecifier?.type === "ImportDefaultSpecifier"
          ? "default"
          : importSpecifier?.type === "ImportNamespaceSpecifier"
            ? "*"
            : staticName(importSpecifier?.imported) ?? "default";
        model.bindings.set(local, { specifier, imported });
      }
    }

    for (const declarator of variableDeclarators(statement)) {
      const init = declarator.init;
      const id = astNode(declarator.id);
      const local = identifier(id);
      if (local) {
        model.variables.set(local, init);
        const initializer = astNode(init);
        if (
          initializer?.type === "FunctionExpression" ||
          initializer?.type === "ArrowFunctionExpression"
        ) {
          model.functions.set(local, initializer);
        }
        const required = requiredModule(init);
        if (required) model.bindings.set(local, { specifier: required, imported: "*" });
      } else if (id?.type === "ObjectPattern" && Array.isArray(id.properties)) {
        const required = requiredModule(init);
        if (!required) continue;
        for (const rawProperty of id.properties) {
          const entry = propertyValue(rawProperty);
          const bindingName = identifier(astNode(rawProperty)?.value) ?? entry?.name;
          if (entry && bindingName) {
            model.bindings.set(bindingName, { specifier: required, imported: entry.name });
          }
        }
      }
    }

    if (statement.type === "ExportDefaultDeclaration") {
      model.exports.set("default", statement.declaration);
    }

    if (statement.type === "ExportNamedDeclaration") {
      const declaration = astNode(statement.declaration);
      for (const declarator of variableDeclarators(declaration)) {
        const local = identifier(declarator.id);
        if (local) model.exports.set(local, { type: "Identifier", name: local });
      }
      const declaredName = identifier(declaration?.id);
      if (declaredName) model.exports.set(declaredName, { type: "Identifier", name: declaredName });

      const reExportSpecifier = stringLiteral(statement.source);
      if (Array.isArray(statement.specifiers)) {
        for (const rawSpecifier of statement.specifiers) {
          const specifierNode = astNode(rawSpecifier);
          const exported = staticName(specifierNode?.exported);
          const local = staticName(specifierNode?.local);
          if (!exported || !local) continue;
          if (reExportSpecifier) {
            model.reExports.set(exported, { specifier: reExportSpecifier, imported: local });
          } else {
            model.exports.set(exported, { type: "Identifier", name: local });
          }
        }
      }
    }

    if (statement.type === "ExportAllDeclaration") {
      const specifier = stringLiteral(statement.source);
      if (specifier) model.starExports.push(specifier);
    }
  }

  visitAst(parsed.ast.program, (node) => {
    if (node.type !== "AssignmentExpression") return;
    const left = astNode(node.left);
    const right = node.right;
    if (!left) return;
    if (isModuleExports(left)) {
      const object = astNode(right);
      if (object?.type === "ObjectExpression" && Array.isArray(object.properties)) {
        for (const rawProperty of object.properties) {
          const entry = propertyValue(rawProperty);
          if (entry) model.exports.set(entry.name, entry.value);
        }
      } else {
        model.exports.set("default", right);
      }
      return;
    }
    if (isExportsProperty(left)) {
      const name = exportMemberName(left);
      if (name) model.exports.set(name, right);
    }
  });

  return model;
}

function visitAst(value: unknown, visitor: (node: AstNode) => void): void {
  const current = astNode(value);
  if (!current) return;
  visitor(current);
  for (const child of nodeChildren(current)) {
    if (Array.isArray(child)) {
      for (const item of child) visitAst(item, visitor);
    } else {
      visitAst(child, visitor);
    }
  }
}

function requiredModule(value: unknown): string | null {
  const current = astNode(value);
  if (current?.type !== "CallExpression" || identifier(current.callee) !== "require") return null;
  return stringLiteral(callArguments(value)[0]);
}

function isModuleExports(value: AstNode): boolean {
  return memberName(value) === "exports" && identifier(astNode(value.object)) === "module";
}

function isExportsProperty(value: AstNode): boolean {
  const object = astNode(value.object);
  return identifier(object) === "exports" ||
    (object !== null && isModuleExports(object));
}

function exportMemberName(value: AstNode): string | null {
  return value.computed === true
    ? stringLiteral(value.property)
    : staticName(value.property);
}

interface ModuleResolver {
  resolve(importer: ModuleModel, specifier: string, modules: Map<string, ModuleModel>): ModuleModel | null;
}

const activeResolvers = new WeakMap<Map<string, ModuleModel>, ModuleResolver>();

function createModuleResolver(projectDir: string): ModuleResolver {
  const tsconfig = getTsconfig(projectDir);
  const pathsMatcher = tsconfig ? createPathsMatcher(tsconfig) : null;
  const oxcResolver = new ResolverFactory({
    extensions: SOURCE_EXTENSIONS,
    conditionNames: ["node", "import", "require", "default"],
    mainFields: ["module", "main"],
    extensionAlias: {
      ".js": [".ts", ".mts", ".cts", ".js", ".mjs", ".cjs"],
      ".mjs": [".mts", ".mjs"],
      ".cjs": [".cts", ".cjs"],
    },
  });

  function matchCandidates(base: string, modules: Map<string, ModuleModel>): ModuleModel | null {
    const extension = path.extname(base);
    const candidates = SOURCE_EXTENSIONS.includes(extension)
      ? [base, ...SOURCE_EXTENSIONS.map((ext) => base.slice(0, -extension.length) + ext)]
      : [
          base,
          ...SOURCE_EXTENSIONS.map((ext) => base + ext),
          ...SOURCE_EXTENSIONS.map((ext) => path.join(base, `index${ext}`)),
        ];
    for (const candidate of candidates) {
      const found = modules.get(path.resolve(candidate));
      if (found) return found;
    }
    return null;
  }

  return {
    resolve(importer, specifier, modules) {
      if (specifier.startsWith(".")) {
        const base = path.resolve(path.dirname(importer.file.absolutePath), specifier);
        return matchCandidates(base, modules);
      }
      if (specifier === "express" || specifier.startsWith("node:")) return null;
      if (pathsMatcher) {
        const matched = pathsMatcher(specifier);
        for (const candidateBase of matched) {
          const found = matchCandidates(candidateBase, modules);
          if (found) return found;
        }
      }
      try {
        const resolved = oxcResolver.sync(path.dirname(importer.file.absolutePath), specifier);
        if (resolved.path && !resolved.path.includes(`${path.sep}node_modules${path.sep}`)) {
          const found = modules.get(path.resolve(resolved.path));
          if (found) return found;
        }
      } catch {
        // Unresolvable external/alias specifier; caller reports EF205 if it is a router mount.
      }
      return null;
    },
  };
}

function modulePathFor(importer: ModuleModel, specifier: string, modules: Map<string, ModuleModel>): ModuleModel | null {
  const resolver = activeResolvers.get(modules);
  if (resolver) return resolver.resolve(importer, specifier, modules);
  if (!specifier.startsWith(".")) return null;
  const base = path.resolve(path.dirname(importer.file.absolutePath), specifier);
  const extension = path.extname(base);
  const candidates = SOURCE_EXTENSIONS.includes(extension)
    ? [base, ...SOURCE_EXTENSIONS.map((ext) => base.slice(0, -extension.length) + ext)]
    : [
        base,
        ...SOURCE_EXTENSIONS.map((ext) => base + ext),
        ...SOURCE_EXTENSIONS.map((ext) => path.join(base, `index${ext}`)),
      ];
  for (const candidate of candidates) {
    const found = modules.get(path.resolve(candidate));
    if (found) return found;
  }
  return null;
}

function resolveExport(
  model: ModuleModel,
  name: string,
  modules: Map<string, ModuleModel>,
  visited: Set<string>,
): ResolvedValue | null {
  const key = `${moduleId(model.file)}:${name}`;
  if (visited.has(key)) return null;
  const nextVisited = new Set(visited);
  nextVisited.add(key);
  const expression = model.exports.get(name);
  if (expression !== undefined) return resolveValue(model, expression, modules, nextVisited, `${moduleId(model.file)}#${name}`);
  if (name !== "default" && model.exports.has("default")) {
    const defaultValue = resolveValue(model, model.exports.get("default"), modules, nextVisited, `${moduleId(model.file)}#default`);
    if (defaultValue?.kind === "namespace" && defaultValue.objectNode && defaultValue.module) {
      const props = Array.isArray(defaultValue.objectNode.properties) ? defaultValue.objectNode.properties : [];
      for (const rawProp of props) {
        const entry = propertyValue(rawProp);
        if (entry?.name === name) {
          return resolveValue(defaultValue.module, entry.value, modules, nextVisited);
        }
      }
    }
  }
  const reExport = model.reExports.get(name);
  if (reExport) {
    const target = modulePathFor(model, reExport.specifier, modules);
    return target ? resolveExport(target, reExport.imported, modules, nextVisited) : null;
  }
  for (const specifier of model.starExports) {
    const target = modulePathFor(model, specifier, modules);
    const value = target ? resolveExport(target, name, modules, nextVisited) : null;
    if (value) return value;
  }
  return null;
}

function resolveImport(
  model: ModuleModel,
  binding: ImportBinding,
  modules: Map<string, ModuleModel>,
  visited: Set<string>,
): ResolvedValue | null {
  if (binding.specifier === "express") {
    return binding.imported === "Router"
      ? { kind: "router-factory" }
      : binding.imported === "*" || binding.imported === "default"
        ? { kind: "express" }
        : null;
  }
  const target = modulePathFor(model, binding.specifier, modules);
  if (!target) return null;
  if (binding.imported === "*") return { kind: "namespace", module: target };
  return resolveExport(target, binding.imported, modules, visited);
}

function resolveValue(
  model: ModuleModel,
  expression: unknown,
  modules: Map<string, ModuleModel>,
  visited: Set<string>,
  identity?: string,
): ResolvedValue | null {
  const current = astNode(expression);
  if (!current) return null;

  if (current.type === "Identifier" && typeof current.name === "string") {
    const name = current.name;
    const key = `${moduleId(model.file)}#${model.scopeId ? `${model.scopeId}#` : ""}${name}`;
    if (visited.has(key)) return null;
    const nextVisited = new Set(visited);
    nextVisited.add(key);
    const binding = model.scopeBindings?.has(name) ? undefined : model.bindings.get(name);
    if (binding) return resolveImport(model, binding, modules, nextVisited);
    if (model.variables.has(name)) {
      return resolveValue(
        model,
        model.variables.get(name),
        modules,
        nextVisited,
        key,
      );
    }
    const fn = model.functions.get(name);
    if (fn) return { kind: "app-factory", functionNode: fn, module: model };
    return null;
  }

  if (
    current.type === "FunctionDeclaration" ||
    current.type === "FunctionExpression" ||
    current.type === "ArrowFunctionExpression" ||
    current.type === "ObjectMethod"
  ) {
    return { kind: "app-factory", id: identity, functionNode: current, module: model };
  }

  if (current.type === "ObjectExpression") {
    return { kind: "namespace", id: identity, objectNode: current, module: model };
  }

  if (current.type === "CallExpression") {
    const callee = resolveValue(model, current.callee, modules, visited);
    if (callee?.kind === "router-factory") {
      const optionsArg = astNode(callArguments(expression)[0]);
      let mergeParams = false;
      if (optionsArg?.type === "ObjectExpression" && Array.isArray(optionsArg.properties)) {
        for (const prop of optionsArg.properties) {
          const entry = propertyValue(prop);
          if (entry?.name === "mergeParams" && astNode(entry.value)?.type === "BooleanLiteral") {
            mergeParams = astNode(entry.value)?.value === true;
          }
        }
      }
      return { kind: "router", id: identity, mergeParams };
    }
    if (callee?.kind === "express") return { kind: "app", id: identity };
    if (identifier(current.callee) === "require") {
      const specifier = stringLiteral(callArguments(expression)[0]);
      if (specifier === "express") return { kind: "express" };
      const target = specifier ? modulePathFor(model, specifier, modules) : null;
      return target ? { kind: "namespace", module: target } : null;
    }
    return null;
  }

  if (current.type === "MemberExpression") {
    const property = memberName(current);
    const receiver = resolveValue(model, current.object, modules, visited);
    if (receiver?.kind === "express" && property === "Router") return { kind: "router-factory" };
    if (receiver?.kind === "namespace" && receiver.objectNode && receiver.module && property) {
      const props = Array.isArray(receiver.objectNode.properties) ? receiver.objectNode.properties : [];
      for (const rawProp of props) {
        const entry = propertyValue(rawProp);
        if (entry?.name === property) {
          return resolveValue(receiver.module, entry.value, modules, visited);
        }
      }
    }
    if (receiver?.kind === "namespace" && receiver.module && property) {
      return resolveExport(receiver.module, property, modules, visited);
    }
  }

  return null;
}

function expressionPaths(value: unknown): { paths: string[]; dynamic: boolean } {
  const current = astNode(value);
  if (!current) return { paths: [], dynamic: true };
  if (current.type === "StringLiteral" && typeof current.value === "string") {
    return { paths: [current.value], dynamic: false };
  }
  if (current.type === "ArrayExpression" && Array.isArray(current.elements)) {
    const paths = current.elements.map(stringLiteral);
    return paths.every((item): item is string => item !== null)
      ? { paths: [...new Set(paths)], dynamic: false }
      : { paths: [], dynamic: true };
  }
  return { paths: [], dynamic: true };
}

function routeCall(value: unknown): AstNode | null {
  const current = astNode(value);
  if (current?.type !== "CallExpression") return null;
  if (memberName(current.callee) === "route") return current;
  const callee = astNode(current.callee);
  return callee?.type === "MemberExpression" && callExpression(callee.object)
    ? routeCall(callee.object)
    : null;
}

function modelVariables(model: ModuleModel, modules: Map<string, ModuleModel>): Array<[string, ResolvedValue]> {
  const values: Array<[string, ResolvedValue]> = [];
  for (const name of new Set([...model.variables.keys(), ...model.bindings.keys()])) {
    const resolved = resolveValue(
      model,
      { type: "Identifier", name },
      modules,
      new Set(),
    );
    if (resolved) values.push([name, resolved]);
  }
  return values;
}

function mountTargets(
  model: ModuleModel,
  expression: unknown,
  modules: Map<string, ModuleModel>,
): ResolvedValue[] {
  const resolved = resolveValue(model, expression, modules, new Set());
  if (resolved?.kind === "router" || resolved?.kind === "app") return [resolved];
  if (resolved?.kind === "namespace" && resolved.module) {
    const defaultExport = resolveExport(resolved.module, "default", modules, new Set());
    return defaultExport?.kind === "router" || defaultExport?.kind === "app"
      ? [defaultExport]
      : [];
  }
  const current = astNode(expression);
  if (current?.type === "ArrayExpression" && Array.isArray(current.elements)) {
    return current.elements.flatMap((item) => mountTargets(model, item, modules));
  }
  return [];
}

function unresolvedRouterMount(
  model: ModuleModel,
  expression: unknown,
  modules: Map<string, ModuleModel>,
): { name: string; specifier?: string } | null {
  const current = astNode(expression);
  if (current?.type === "ArrayExpression" && Array.isArray(current.elements)) {
    for (const item of current.elements) {
      const unresolved = unresolvedRouterMount(model, item, modules);
      if (unresolved) return unresolved;
    }
    return null;
  }
  const name = identifier(expression);
  if (!name || !/router|routes?/i.test(name)) return null;
  const binding = model.bindings.get(name);
  if (!binding || binding.specifier === "express") return { name };
  if (mountTargets(model, expression, modules).length > 0) return null;
  return { name, specifier: binding.specifier };
}

function canonicalRoutePath(routePath: string): string {
  return routePath
    .replace(/:([A-Za-z0-9_]+)/g, "{}")
    .replace(/\{[^}]+\}/g, "{}");
}

function mountPathArguments(args: unknown[]): { prefixes: string[]; offset: number } {
  const first = args[0];
  const current = astNode(first);
  if (
    current?.type === "StringLiteral" ||
    (current?.type === "ArrayExpression" && Array.isArray(current.elements) &&
      current.elements.every((item) => stringLiteral(item) !== null))
  ) {
    return { prefixes: expressionPaths(first).paths, offset: 1 };
  }
  return { prefixes: [""], offset: 0 };
}

function functionNode(value: unknown): boolean {
  const type = astNode(value)?.type;
  return type === "FunctionDeclaration" ||
    type === "FunctionExpression" ||
    type === "ArrowFunctionExpression";
}

function functionScope(model: ModuleModel, fn: AstNode): ModuleModel {
  const variables = new Map(model.variables);
  const scopeBindings = new Set<string>();
  const body = astNode(fn.body);

  function collect(value: unknown, root = false): void {
    const current = astNode(value);
    if (!current || (!root && functionNode(current))) return;
    if (current.type === "VariableDeclarator") {
      const name = identifier(current.id);
      if (name) {
        variables.set(name, current.init);
        scopeBindings.add(name);
      }
    }
    for (const child of nodeChildren(current)) {
      if (Array.isArray(child)) {
        for (const item of child) collect(item);
      } else {
        collect(child);
      }
    }
  }

  collect(body, true);
  const location = sourceLocation(fn);
  return {
    ...model,
    variables,
    scopeId: `function-${location.line}-${location.column}`,
    scopeBindings,
  };
}

function returnedAppIds(
  model: ModuleModel,
  fn: AstNode,
  modules: Map<string, ModuleModel>,
): string[] {
  const ids = new Set<string>();

  function findReturns(value: unknown, root = false): void {
    const current = astNode(value);
    if (!current || (!root && functionNode(current))) return;
    if (current.type === "ReturnStatement") {
      const returned = resolveValue(model, current.argument, modules, new Set());
      if (returned?.kind === "app" && returned.id) ids.add(returned.id);
    }
    for (const child of nodeChildren(current)) {
      if (Array.isArray(child)) {
        for (const item of child) findReturns(item);
      } else {
        findReturns(child);
      }
    }
  }

  findReturns(fn.body, true);
  return [...ids];
}

function routeHandlerSources(
  model: ModuleModel,
  handlers: unknown[],
  modules: Map<string, ModuleModel>,
): HandlerContractSource[] {
  const sources: HandlerContractSource[] = [];
  const seen = new Set<string>();

  function add(fn: AstNode, owner: ModuleModel): void {
    const location = sourceLocation(fn);
    const key = `${moduleId(owner.file)}:${location.line}:${location.column}`;
    if (seen.has(key)) return;
    seen.add(key);
    sources.push({
      functionNode: fn,
      program: owner.parsed.ast?.program,
    });
  }

  function visit(expression: unknown): void {
    const current = astNode(expression);
    if (!current) return;
    if (functionNode(current)) {
      add(current, model);
      return;
    }
    if (current.type === "ArrayExpression" && Array.isArray(current.elements)) {
      for (const item of current.elements) visit(item);
      return;
    }
    if (current.type === "CallExpression") {
      const wrapperName = memberName(current.callee) ?? identifier(current.callee);
      if (wrapperName && /async.?handler|catch.?async|wrap.?async/i.test(wrapperName)) {
        for (const argument of callArguments(expression)) visit(argument);
        return;
      }
    }
    const resolved = resolveValue(model, expression, modules, new Set());
    if (resolved?.functionNode && resolved.module) {
      add(resolved.functionNode, resolved.module);
    }
  }

  for (const handler of handlers) visit(handler);
  return sources;
}

const AUTH_MIDDLEWARE_PATTERN = /^(auth|authenticate|requireAuth|verifyToken|verifyJwt|protect|ensureAuth|jwtAuth|requireRole)/i;

function isAuthMiddlewareExpression(expression: unknown): boolean {
  const current = astNode(expression);
  if (!current) return false;
  if (current.type === "Identifier" && typeof current.name === "string") {
    return AUTH_MIDDLEWARE_PATTERN.test(current.name);
  }
  if (current.type === "MemberExpression") {
    const prop = memberName(current);
    return prop !== null && AUTH_MIDDLEWARE_PATTERN.test(prop);
  }
  if (current.type === "CallExpression") {
    const calleeName = memberName(current.callee) ?? identifier(current.callee);
    return calleeName !== null && AUTH_MIDDLEWARE_PATTERN.test(calleeName);
  }
  if (current.type === "ArrayExpression" && Array.isArray(current.elements)) {
    return current.elements.some((el) => isAuthMiddlewareExpression(el));
  }
  return false;
}

function routerReadsParam(routes: RawRoute[], paramName: string): boolean {
  for (const route of routes) {
    if (route.numericPathParams?.includes(paramName)) return true;
  }
  return false;
}

function extractGraph(
  projectDir: string,
  sources: Array<{ file: SourceFile; parsed: ParsedSource }>,
): ProjectRouteDiscovery {
  const modules = new Map<string, ModuleModel>();
  activeResolvers.set(modules, createModuleResolver(projectDir));
  for (const source of sources) {
    modules.set(moduleId(source.file), makeModule(source.file, source.parsed));
  }
  const moduleByProgram = new Map<unknown, ModuleModel>();
  const requestContextFields = new Map<string, Record<string, unknown>>();
  let projectHasJsonParser = false;
  let globalErrorSchema: Record<string, unknown> | undefined;
  for (const model of modules.values()) {
    if (model.parsed.ast?.program) {
      moduleByProgram.set(model.parsed.ast.program, model);
      visitAst(model.parsed.ast.program, (node) => {
        if (!projectHasJsonParser && node.type === "CallExpression" && memberName(node.callee) === "json") {
          const callee = astNode(node.callee);
          if (identifier(callee?.object) === "express") projectHasJsonParser = true;
        }
        if (node.type === "AssignmentExpression") {
          const left = astNode(node.left);
          if (left?.type === "MemberExpression" && ["req", "request"].includes(identifier(left.object) ?? "")) {
            const prop = memberName(left);
            const right = astNode(node.right);
            if (prop && right) {
              if (right.type === "CallExpression") {
                const fnName = memberName(right.callee) ?? identifier(right.callee);
                if (fnName === "randomUUID") requestContextFields.set(prop, { type: "string", format: "uuid" });
                else if (fnName === "toISOString") requestContextFields.set(prop, { type: "string", format: "date-time" });
                else if (fnName === "Number" || fnName === "parseInt") requestContextFields.set(prop, { type: "integer" });
              } else if (right.type === "StringLiteral" || right.type === "TemplateLiteral") {
                requestContextFields.set(prop, { type: "string" });
              } else if (right.type === "BooleanLiteral") {
                requestContextFields.set(prop, { type: "boolean" });
              } else if (right.type === "NumericLiteral") {
                requestContextFields.set(prop, { type: "number" });
              }
            }
          }
        }
      });
    }
  }
  for (const model of modules.values()) {
    if (!model.parsed.ast?.program || globalErrorSchema) continue;
    visitAst(model.parsed.ast.program, (node) => {
      if (globalErrorSchema) return;
      if (
        (node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression") &&
        Array.isArray(node.params) &&
        node.params.length === 4
      ) {
        const resParam = identifier(node.params[2]);
        if (resParam !== "res" && resParam !== "response") return;
        const analyzed = analyzeHandlerContracts([node], model.parsed.ast!.program, {
          hasJsonParser: projectHasJsonParser,
          requestContextFields,
        });
        const errResp = analyzed.responses.find((r) => r.schema && typeof r.schema === "object");
        if (errResp?.schema) globalErrorSchema = errResp.schema;
      }
    });
  }

  const roots: string[] = [];
  const routes: RawRoute[] = [];
  const mounts: MountEdge[] = [];
  const diagnostics: RouteDiagnostic[] = [];
  const routerMergeParams = new Map<string, boolean>();
  const routerAuthRequired = new Set<string>();

  function analyzeAst(model: ModuleModel, ast: unknown): void {
    visitAst(ast, (node) => {
      if (node.type !== "CallExpression") return;
      const callee = astNode(node.callee);
      if (callee?.type !== "MemberExpression") return;
      const methodName = memberName(node.callee)?.toLowerCase();
      if (!methodName) return;
      const args = Array.isArray(node.arguments) ? node.arguments : [];
      const location = sourceLocation(node);

      if (methodName === "use") {
        const parent = resolveValue(model, callee.object, modules, new Set());
        if (!parent || (parent.kind !== "app" && parent.kind !== "router") || !parent.id) return;
        const mount = mountPathArguments(args);
        const mountArgs = args.slice(mount.offset);
        const mountHasAuth = mountArgs.some((expr) => isAuthMiddlewareExpression(expr));
        if (mountHasAuth && mountArgs.every((expr) => mountTargets(model, expr, modules).length === 0)) {
          routerAuthRequired.add(parent.id);
        }
        for (const expression of mountArgs) {
          const targets = mountTargets(model, expression, modules);
          if (targets.length === 0) {
            const unresolved = unresolvedRouterMount(model, expression, modules);
            if (unresolved) {
              diagnostics.push({
                code: "EF205",
                severity: "warning",
                file: model.file.relativePath,
                ...location,
                message: `Cannot resolve mounted router "${unresolved.name}"${unresolved.specifier ? ` imported from "${unresolved.specifier}"` : ""}; its routes are not included.`,
                why: "The static analyzer could not map this import specifier to a scanned source file.",
                suggestion: "Use a relative import path or configure TypeScript paths in tsconfig.json so the target router file can be resolved statically.",
              });
            }
          }
          for (const target of targets) {
            if (target.id) {
              if (target.kind === "router") {
                routerMergeParams.set(target.id, target.mergeParams === true);
              }
              mounts.push({
                parentId: parent.id,
                childId: target.id,
                prefixes: mount.prefixes,
                file: model.file.relativePath,
                ...location,
                authRequired: mountHasAuth,
              });
            }
          }
        }
        return;
      }

      if (!ROUTE_METHODS.has(methodName)) return;
      const chainedRoute = routeCall(callee.object);
      const routeReceiver = chainedRoute
        ? astNode(callCallee(chainedRoute))?.object
        : callee.object;
      const target = resolveValue(model, routeReceiver, modules, new Set());
      if (!target || (target.kind !== "app" && target.kind !== "router") || !target.id) return;

      const routePathExpression = chainedRoute
        ? callArguments(chainedRoute)[0]
        : args[0];
      const parsedPaths = expressionPaths(routePathExpression);
      const routeLocation = sourceLocation(chainedRoute ?? node);
      if (parsedPaths.dynamic) {
        diagnostics.push({
          code: "EF202",
          severity: "warning",
          file: model.file.relativePath,
          ...routeLocation,
          message: `Cannot resolve the ${methodName.toUpperCase()} route path statically; use a literal string or an array of literal strings.`,
          why: "Dynamic expressions and runtime-computed strings cannot be evaluated safely without executing project code.",
          suggestion: "Replace the dynamic path with a literal string or an array of literal strings, or document it in expressflow.overrides.json.",
        });
        return;
      }

      const handlers = chainedRoute ? args : args.slice(1);
      const routeHasAuth = handlers.some((expr) => isAuthMiddlewareExpression(expr));
      if (target.kind === "router" && target.mergeParams !== undefined) {
        routerMergeParams.set(target.id, target.mergeParams);
      }
      const contractOptions: HandlerContractOptions = {
        handlers: routeHandlerSources(model, handlers, modules),
        hasJsonParser: projectHasJsonParser,
        requestContextFields,
        resolveFunction: (source, expression) => {
          const owner = moduleByProgram.get(source.program);
          if (!owner) return null;
          const resolved = resolveValue(owner, expression, modules, new Set());
          if (!resolved?.functionNode || !resolved.module?.parsed.ast?.program) return null;
          return {
            functionNode: resolved.functionNode,
            program: resolved.module.parsed.ast.program,
          };
        },
      };
      const contracts = analyzeHandlerContracts(handlers, model.parsed.ast?.program, contractOptions);
      for (const routePath of parsedPaths.paths) {
        routes.push({
          method: methodName === "all" ? "ALL" : methodName.toUpperCase(),
          path: routePath,
          file: model.file.relativePath,
          line: routeLocation.line,
          column: routeLocation.column,
          requestBody: contracts.requestBody,
          responses: contracts.responses,
          numericPathParams: contracts.numericPathParams,
          queryParams: contracts.queryParams,
          authRequired: routeHasAuth || undefined,
          routerId: target.id,
        });
      }
    });
  }

  for (const model of modules.values()) {
    if (!model.parsed.ast) continue;
    for (const [, value] of modelVariables(model, modules)) {
      if (value.kind === "app" && value.id) roots.push(value.id);
    }

    analyzeAst(model, model.parsed.ast.program);

    const analyzedFactories = new Set<AstNode>();
    for (const name of model.exports.keys()) {
      const exported = resolveExport(model, name, modules, new Set());
      const fn = exported?.kind === "app-factory" ? exported.functionNode : undefined;
      if (!fn || analyzedFactories.has(fn)) continue;
      const scopedModel = functionScope(model, fn);
      const appIds = returnedAppIds(scopedModel, fn, modules);
      if (appIds.length === 0) continue;
      analyzedFactories.add(fn);
      roots.push(...appIds);
      analyzeAst(scopedModel, fn.body);
    }
  }

  const reachedRouteKeys = new Set<string>();
  const effectiveRoutes: RawRoute[] = [];
  const edgesByParent = new Map<string, MountEdge[]>();
  const routesByRouter = new Map<string, RawRoute[]>();
  for (const edge of mounts) {
    let list = edgesByParent.get(edge.parentId);
    if (!list) {
      list = [];
      edgesByParent.set(edge.parentId, list);
    }
    list.push(edge);
  }
  for (const route of routes) {
    let list = routesByRouter.get(route.routerId);
    if (!list) {
      list = [];
      routesByRouter.set(route.routerId, list);
    }
    list.push(route);
  }

  function walk(routerId: string, prefix: string, chain: string[], inheritedAuth = false): void {
    const isAuth = inheritedAuth || routerAuthRequired.has(routerId);
    for (const route of routesByRouter.get(routerId) ?? []) {
      reachedRouteKeys.add(`${route.routerId}:${route.file}:${route.line}:${route.column}:${route.method}:${route.path}`);
      effectiveRoutes.push({
        ...route,
        authRequired: isAuth || route.authRequired ? true : undefined,
        path: joinPaths(prefix, route.path),
      });
    }
    for (const edge of edgesByParent.get(routerId) ?? []) {
      if (chain.includes(edge.childId)) {
        diagnostics.push({
          code: "EF206",
          severity: "warning",
          file: edge.file,
          line: edge.line,
          column: edge.column,
          message: "This router mount creates a cycle; routes beyond it were not traversed.",
          why: "Cyclic router mounts would cause infinite prefix expansion during static analysis.",
          suggestion: "Verify that this router is not mounted inside itself or one of its descendants.",
        });
        continue;
      }
      for (const mountPrefix of edge.prefixes) {
        const joinedPrefix = joinPaths(prefix, mountPrefix);
        if (routerMergeParams.get(edge.childId) === false) {
          const childRoutes = routesByRouter.get(edge.childId) ?? [];
          const parentParams = [...mountPrefix.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => m[1]!);
          for (const paramName of parentParams) {
            if (routerReadsParam(childRoutes, paramName)) {
              diagnostics.push({
                code: "EF207",
                severity: "warning",
                file: edge.file,
                line: edge.line,
                column: edge.column,
                message: `Child router mounted at "${mountPrefix}" reads ":${paramName}" without { mergeParams: true }.`,
                why: "Express isolates route parameters between parent and child routers unless mergeParams is enabled.",
                suggestion: "Change express.Router() to express.Router({ mergeParams: true }) in the mounted child router.",
              });
            }
          }
        }
        walk(edge.childId, joinedPrefix, [...chain, edge.childId], isAuth || edge.authRequired === true);
      }
    }
  }

  for (const root of [...new Set(roots)].sort()) walk(root, "", [root]);

  for (const route of routes) {
    const key = `${route.routerId}:${route.file}:${route.line}:${route.column}:${route.method}:${route.path}`;
    if (!reachedRouteKeys.has(key)) {
      diagnostics.push({
        code: "EF203",
        severity: "warning",
        file: route.file,
        line: route.line,
        column: route.column,
        message: `Route ${route.method} ${route.path} belongs to a router that could not be reached from a statically resolved Express app mount.`,
        why: "No top-level app or exported app factory statically mounts this router via app.use()/router.use().",
        suggestion: "Mount this router using a relative import on your Express app or exported app factory so its full prefix can be resolved.",
      });
    }
  }

  const seenOperations = new Map<string, RawRoute>();
  for (const route of effectiveRoutes) {
    const methods = route.method === "ALL"
      ? ["GET", "POST", "PUT", "PATCH", "DELETE"]
      : [route.method];
    for (const method of methods) {
      const key = `${method} ${canonicalRoutePath(route.path)}`;
      const first = seenOperations.get(key);
      if (first) {
        diagnostics.push({
          code: "EF204",
          severity: "error",
          file: route.file,
          line: route.line,
          column: route.column,
          message: `${method} ${route.path} conflicts with an existing route using the same parameterized path; first registration is ${first.file}:${first.line}:${first.column}.`,
          why: "OpenAPI cannot represent two distinct operations for the same HTTP method and canonical path template.",
          suggestion: "Rename or remove the duplicate route registration, or use distinct static path segments.",
        });
      } else {
        seenOperations.set(key, route);
      }
    }
  }

  const sanitizedRoutes = effectiveRoutes.map(({ routerId: _routerId, ...route }) => route);
  const uniqueDiagnostics = new Map<string, RouteDiagnostic>();
  for (const diagnostic of diagnostics) {
    const key = `${diagnostic.code}:${diagnostic.file}:${diagnostic.line}:${diagnostic.column}:${diagnostic.message}`;
    uniqueDiagnostics.set(key, diagnostic);
  }
  return {
    routes: sanitizedRoutes.sort((a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column ||
      a.path.localeCompare(b.path) || a.method.localeCompare(b.method)),
    diagnostics: [...uniqueDiagnostics.values()].sort((a, b) =>
      a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column ||
      a.code.localeCompare(b.code)),
    ...(globalErrorSchema ? { errorSchema: globalErrorSchema } : {}),
  };
}

export async function discoverProjectRoutes(projectDir: string): Promise<ProjectRouteDiscovery> {
  const absoluteProjectDir = path.resolve(projectDir);
  const files = await collectSourceFiles(absoluteProjectDir);
  const sources: Array<{ file: SourceFile; parsed: ParsedSource }> = [];
  for (const file of files) {
    sources.push({
      file,
      parsed: await parseSource(file.absolutePath, file.relativePath),
    });
  }
  return extractProjectRoutes(absoluteProjectDir, sources);
}

export function extractProjectRoutes(
  projectDir: string,
  sources: Array<{ file: SourceFile; parsed: ParsedSource }>,
): ProjectRouteDiscovery {
  return extractGraph(path.resolve(projectDir), sources);
}
