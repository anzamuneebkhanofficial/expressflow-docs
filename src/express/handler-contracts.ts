export interface RequestBodyClue {
  evidence: "clue" | "inferred";
  contentType: "application/json" | "application/x-www-form-urlencoded" | "multipart/form-data" | "application/xml" | "unknown";
  fields: string[];
  required: boolean;
  schema: Record<string, unknown>;
}

export interface ResponseContract {
  status: string;
  description: string;
  contentType?: "application/json" | "text/plain" | "text/html";
  schema?: Record<string, unknown>;
  example?: unknown;
  evidence: "inferred";
}

export interface HandlerContractAnalysis {
  requestBody?: RequestBodyClue;
  responses: ResponseContract[];
  numericPathParams: string[];
  queryParams: Array<{
    name: string;
    required: false;
    description: string;
    schema: Record<string, unknown>;
  }>;
}

type AstNode = Record<string, unknown>;

export interface HandlerContractSource {
  functionNode: unknown;
  program: unknown;
  parameterValues?: Map<string, unknown>;
}

export interface HandlerContractOptions {
  handlers?: HandlerContractSource[];
  programs?: unknown[];
  hasJsonParser?: boolean;
  requestContextFields?: Map<string, Record<string, unknown>>;
  resolveFunction?: (
    source: HandlerContractSource,
    expression: unknown,
  ) => HandlerContractSource | null;
}

function node(value: unknown): AstNode | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as AstNode
    : null;
}

function children(value: AstNode): unknown[] {
  return Object.entries(value)
    .filter(([key]) => !["loc", "start", "end", "leadingComments", "trailingComments"].includes(key))
    .flatMap(([, child]) => Array.isArray(child) ? child : [child]);
}

function memberName(value: unknown): string | null {
  const member = node(value);
  if (member?.type !== "MemberExpression") return null;
  const property = node(member.property);
  if (property?.type === "Identifier" && typeof property.name === "string") return property.name;
  if (property?.type === "StringLiteral" && typeof property.value === "string") return property.value;
  return null;
}

function staticPropertyName(value: unknown): string | null {
  const property = node(value);
  if (property?.type === "Identifier" && typeof property.name === "string") return property.name;
  if (property?.type === "StringLiteral" && typeof property.value === "string") return property.value;
  if (property?.type === "NumericLiteral" && typeof property.value === "number") return String(property.value);
  return null;
}

function propertyEntries(value: unknown): Array<{ name: string; value: unknown }> {
  const object = node(value);
  if (object?.type !== "ObjectExpression" || !Array.isArray(object.properties)) return [];
  return object.properties.flatMap((rawProperty) => {
    const property = node(rawProperty);
    if (property?.type !== "ObjectProperty" || property.computed === true) return [];
    const name = staticPropertyName(property.key);
    return name === null ? [] : [{ name, value: property.value }];
  });
}

function collectDeclarations(value: unknown, output: Map<string, unknown>): void {
  const current = node(value);
  if (!current) return;
  if (current.type === "VariableDeclarator") {
    const id = node(current.id);
    if (id?.type === "Identifier" && typeof id.name === "string") output.set(id.name, current.init);
  }
  for (const child of children(current)) collectDeclarations(child, output);
}

function topLevelDeclarations(program: unknown): Map<string, unknown> {
  const declarations = new Map<string, unknown>();
  const current = node(program);
  if (!Array.isArray(current?.body)) return declarations;
  for (const rawStatement of current.body) {
    const statement = node(rawStatement);
    const declaration = statement?.type === "ExportNamedDeclaration"
      ? node(statement.declaration)
      : statement;
    if (declaration?.type !== "VariableDeclaration" || !Array.isArray(declaration.declarations)) continue;
    for (const rawDeclarator of declaration.declarations) {
      const declarator = node(rawDeclarator);
      const id = node(declarator?.id);
      if (id?.type === "Identifier" && typeof id.name === "string") declarations.set(id.name, declarator?.init);
    }
  }
  return declarations;
}

function functionDeclarations(program: unknown): Map<string, unknown> {
  const declarations = new Map<string, unknown>();
  const current = node(program);
  if (!Array.isArray(current?.body)) return declarations;
  for (const rawStatement of current.body) {
    const statement = node(rawStatement);
    if (statement?.type === "FunctionDeclaration") {
      const id = node(statement.id);
      if (id?.type === "Identifier" && typeof id.name === "string") declarations.set(id.name, statement);
    }
    if (statement?.type === "ExportNamedDeclaration") {
      const declaration = node(statement.declaration);
      if (declaration?.type === "FunctionDeclaration") {
        const id = node(declaration.id);
        if (id?.type === "Identifier" && typeof id.name === "string") declarations.set(id.name, declaration);
      }
    }
  }
  return declarations;
}

function callableBodies(handlerArguments: unknown[], functions: Map<string, unknown>): unknown[] {
  const found: unknown[] = [];
  const seen = new Set<unknown>();
  function visit(value: unknown): void {
    const current = node(value);
    if (!current || seen.has(value)) return;
    seen.add(value);
    if (current.type === "ArrowFunctionExpression" || current.type === "FunctionExpression" || current.type === "FunctionDeclaration") {
      found.push(current);
      return;
    }
    if (current.type === "Identifier" && typeof current.name === "string") {
      const declaration = functions.get(current.name);
      if (declaration) visit(declaration);
      return;
    }
    for (const child of children(current)) visit(child);
  }
  for (const handler of handlerArguments) visit(handler);
  return found;
}

function requestBodyProperty(value: unknown): string | null {
  const current = node(value);
  if (current?.type !== "MemberExpression") return null;
  const base = node(current.object);
  if (base?.type !== "MemberExpression" || memberName(base) !== "body") return null;
  const request = node(base.object);
  if (request?.type !== "Identifier" || !["req", "request"].includes(String(request.name))) return null;
  return staticPropertyName(current.property);
}

function collectsRequestFields(value: unknown, fields: Set<string>, directBody: { found: boolean }): void {
  const current = node(value);
  if (!current) return;
  if (current.type === "MemberExpression") {
    const direct = node(current.object);
    if (
      direct?.type === "Identifier" &&
      ["req", "request"].includes(String(direct.name)) &&
      memberName(current) === "body"
    ) {
      directBody.found = true;
    }
    const field = requestBodyProperty(current);
    if (field) fields.add(field);
  }
  for (const child of children(current)) collectsRequestFields(child, fields, directBody);
}

function pathParamUsedAsNumber(argument: unknown): string | null {
  const member = node(argument);
  if (member?.type !== "MemberExpression" || memberName(member.object) !== "params") return null;
  const params = node(member.object);
  const request = node(params?.object);
  if (request?.type !== "Identifier" || !["req", "request"].includes(String(request.name))) return null;
  return staticPropertyName(member.property);
}

function collectQueryParams(
  value: unknown,
  output: Map<string, { type: "string" | "integer" | "number" | "boolean" }>,
): void {
  const current = node(value);
  if (!current) return;

  if (current.type === "CallExpression") {
    const callee = node(current.callee);
    const castName = callee?.type === "Identifier" ? String(callee.name) : "";
    const firstArg = Array.isArray(current.arguments) ? current.arguments[0] : undefined;
    const queryMember = queryParamMember(firstArg);
    if (queryMember) {
      if (castName === "Number" || castName === "parseInt") {
        output.set(queryMember, { type: "integer" });
      } else if (castName === "parseFloat") {
        output.set(queryMember, { type: "number" });
      } else if (castName === "Boolean") {
        output.set(queryMember, { type: "boolean" });
      }
    }
  }

  if (current.type === "MemberExpression") {
    const queryName = queryParamMember(current);
    if (queryName && !output.has(queryName)) {
      output.set(queryName, { type: "string" });
    }
  }

  if (current.type === "VariableDeclarator") {
    const id = node(current.id);
    const init = node(current.init);
    if (
      id?.type === "ObjectPattern" &&
      Array.isArray(id.properties) &&
      init?.type === "MemberExpression" &&
      memberName(init) === "query"
    ) {
      const request = node(init.object);
      if (request?.type === "Identifier" && ["req", "request"].includes(String(request.name))) {
        for (const rawProperty of id.properties) {
          const property = node(rawProperty);
          if (property?.type !== "ObjectProperty") continue;
          const name = staticPropertyName(property.key);
          if (name && !output.has(name)) {
            output.set(name, { type: "string" });
          }
        }
      }
    }
  }

  for (const child of children(current)) collectQueryParams(child, output);
}

function queryParamMember(value: unknown): string | null {
  const member = node(value);
  if (member?.type !== "MemberExpression") return null;
  const query = node(member.object);
  if (query?.type !== "MemberExpression" || memberName(query) !== "query") return null;
  const request = node(query.object);
  if (request?.type !== "Identifier" || !["req", "request"].includes(String(request.name))) return null;
  return staticPropertyName(member.property);
}

function isResponseReceiver(call: AstNode): boolean {
  const callee = node(call.callee);
  const direct = node(callee?.object);
  if (direct?.type === "Identifier" && ["res", "response"].includes(String(direct.name))) {
    return true;
  }
  if (direct?.type === "CallExpression") {
    const chainedCallee = node(direct.callee);
    const chainedReceiver = node(chainedCallee?.object);
    return chainedReceiver?.type === "Identifier" &&
      ["res", "response"].includes(String(chainedReceiver.name));
  }
  return false;
}

function queryObjectExpression(value: unknown): boolean {
  const member = node(value);
  if (member?.type !== "MemberExpression" || memberName(member) !== "query") return false;
  const request = node(member.object);
  return request?.type === "Identifier" && ["req", "request"].includes(String(request.name));
}

function collectQueryParamsFromHelper(
  fn: AstNode,
  output: Map<string, { type: "string" | "integer" | "number" | "boolean" }>,
): void {
  const params = Array.isArray(fn.params) ? fn.params : [];
  const firstParam = node(params[0]);
  const paramNode = firstParam?.type === "AssignmentPattern" ? node(firstParam.left) : firstParam;
  const paramName = paramNode?.type === "Identifier" && typeof paramNode.name === "string"
    ? paramNode.name
    : null;
  if (!paramName) return;

  function queryProp(value: unknown): string | null {
    const member = node(value);
    if (member?.type !== "MemberExpression") return null;
    const obj = node(member.object);
    if (obj?.type !== "Identifier" || obj.name !== paramName) return null;
    return staticPropertyName(member.property);
  }

  function visit(value: unknown): void {
    const current = node(value);
    if (!current) return;
    if (current.type === "CallExpression") {
      const callee = node(current.callee);
      const castName = callee?.type === "Identifier" ? String(callee.name) : "";
      const firstArg = Array.isArray(current.arguments) ? current.arguments[0] : undefined;
      let target: unknown = firstArg;
      if (node(firstArg)?.type === "LogicalExpression") {
        target = node(firstArg)?.left;
      }
      const name = queryProp(target);
      if (name) {
        if (castName === "Number" || castName === "parseInt") output.set(name, { type: "integer" });
        else if (castName === "parseFloat") output.set(name, { type: "number" });
        else if (castName === "Boolean") output.set(name, { type: "boolean" });
      }
    }
    if (current.type === "MemberExpression") {
      const name = queryProp(current);
      if (name && !output.has(name)) output.set(name, { type: "string" });
    }
    for (const child of children(current)) {
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  }
  visit(fn.body);
}

function collectThrownErrorResponses(
  body: unknown,
  local: Map<string, unknown>,
  globals: Map<string, unknown>,
): ResponseContract[] {
  const responses: ResponseContract[] = [];
  function visit(value: unknown): void {
    const current = node(value);
    if (!current) return;
    if (current.type === "ThrowStatement") {
      const argument = node(current.argument);
      if (argument?.type === "NewExpression" && Array.isArray(argument.arguments)) {
        const callee = node(argument.callee);
        const className = callee?.type === "Identifier" ? String(callee.name) : "";
        if (/error/i.test(className)) {
          const status = literalNumber(argument.arguments[0], local, globals);
          if (status !== null && status >= 400 && status <= 599) {
            const statusText = String(status);
            responses.push({
              status: statusText,
              description: inferResponseDescription(statusText),
              contentType: "application/json",
              evidence: "inferred",
            });
          }
        }
      }
    }
    for (const child of children(current)) {
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  }
  visit(body);
  return responses;
}

function collectNumericPathParams(value: unknown, params: Set<string>): void {
  const current = node(value);
  if (!current) return;
  if (current.type === "CallExpression") {
    const callee = node(current.callee);
    const isNumberCast =
      callee?.type === "Identifier" &&
      ["Number", "parseInt", "parseFloat"].includes(String(callee.name));
    if (isNumberCast && Array.isArray(current.arguments)) {
      const name = pathParamUsedAsNumber(current.arguments[0]);
      if (name) params.add(name);
    }
  }
  for (const child of children(current)) collectNumericPathParams(child, params);
}

function inferSchema(
  value: unknown,
  local: Map<string, unknown>,
  globals: Map<string, unknown>,
  depth = 0,
  resolving = new Set<string>(),
  contextFields?: Map<string, Record<string, unknown>>,
): Record<string, unknown> {
  if (depth > 8) return {};
  const current = node(value);
  if (!current) return {};

  if (current.type === "StringLiteral" || current.type === "TemplateLiteral") return { type: "string" };
  if (current.type === "NumericLiteral") {
    return { type: Number.isInteger(current.value) ? "integer" : "number" };
  }
  if (current.type === "BooleanLiteral") return { type: "boolean" };
  if (current.type === "NullLiteral") return { type: "null" };
  if (current.type === "UpdateExpression") {
    return { type: "integer" };
  }
  if (current.type === "UnaryExpression" && current.operator === "typeof") {
    return { type: "string" };
  }

  if (current.type === "MemberExpression" && contextFields) {
    const obj = node(current.object);
    const prop = memberName(current);
    if (obj?.type === "Identifier" && ["req", "request"].includes(String(obj.name)) && prop) {
      const ctx = contextFields.get(prop);
      if (ctx) return { ...ctx };
    }
  }

  if (current.type === "Identifier" && typeof current.name === "string") {
    const name = current.name;
    if (resolving.has(name)) return {};
    const initializer = local.get(name) ?? globals.get(name);
    if (initializer === undefined) return {};
    const nextResolving = new Set(resolving);
    nextResolving.add(name);
    return inferSchema(initializer, local, globals, depth + 1, nextResolving, contextFields);
  }

  if (current.type === "ArrayExpression" && Array.isArray(current.elements)) {
    const firstItem = current.elements.find((item) => item !== null);
    return {
      type: "array",
      items: firstItem === undefined ? {} : inferSchema(firstItem, local, globals, depth + 1, resolving, contextFields),
    };
  }

  if (current.type === "ObjectExpression") {
    const properties: Record<string, unknown> = {};
    if (Array.isArray(current.properties)) {
      for (const rawProperty of current.properties) {
        const property = node(rawProperty);
        if (property?.type === "SpreadElement") {
          const spreadSchema = inferSchema(property.argument, local, globals, depth + 1, resolving, contextFields);
          if (spreadSchema.type === "object" && spreadSchema.properties && typeof spreadSchema.properties === "object") {
            Object.assign(properties, spreadSchema.properties);
          }
          continue;
        }
        if (property?.type === "ObjectProperty" && property.computed !== true) {
          const name = staticPropertyName(property.key);
          if (name !== null) {
            properties[name] = inferSchema(property.value, local, globals, depth + 1, resolving, contextFields);
          }
        }
      }
    }
    return { type: "object", properties, additionalProperties: true };
  }

  if (current.type === "CallExpression") {
    const calleeNode = node(current.callee);
    const method = memberName(current.callee) ??
      (calleeNode?.type === "Identifier" && typeof calleeNode.name === "string"
        ? calleeNode.name
        : null);
    if (method === "find") {
      const callee = node(current.callee);
      const source = node(callee?.object);
      if (source?.type === "Identifier") {
        const sourceSchema = inferSchema(source, local, globals, depth + 1, resolving, contextFields);
        if (sourceSchema.type === "array" && node(sourceSchema.items)) {
          return sourceSchema.items as Record<string, unknown>;
        }
      }
    }
    if (method === "Number" || method === "parseInt") return { type: "integer" };
    if (method === "parseFloat") return { type: "number" };
    if (method === "toISOString") return { type: "string", format: "date-time" };
    if (method === "randomUUID") return { type: "string", format: "uuid" };
  }

  return {};
}

function inferLiteralExample(
  value: unknown,
  depth = 0,
  local = new Map<string, unknown>(),
  globals = new Map<string, unknown>(),
  resolving = new Set<string>(),
): unknown {
  if (depth > 8) return undefined;
  const current = node(value);
  if (!current) return undefined;
  if (current.type === "Identifier" && typeof current.name === "string") {
    if (resolving.has(current.name)) return undefined;
    const initializer = local.get(current.name) ?? globals.get(current.name);
    if (initializer === undefined) return undefined;
    const nextResolving = new Set(resolving);
    nextResolving.add(current.name);
    return inferLiteralExample(initializer, depth + 1, local, globals, nextResolving);
  }
  if (current.type === "StringLiteral" || current.type === "NumericLiteral" || current.type === "BooleanLiteral") {
    return current.value;
  }
  if (current.type === "NullLiteral") return null;
  if (current.type === "ArrayExpression" && Array.isArray(current.elements)) {
    const examples = current.elements.map((item) =>
      inferLiteralExample(item, depth + 1, local, globals, resolving));
    return examples.some((item) => item === undefined) ? undefined : examples;
  }
  if (current.type === "ObjectExpression") {
    const example: Record<string, unknown> = {};
    let hasLiteral = false;
    for (const entry of propertyEntries(current)) {
      if (/password|secret|token|api.?key|authorization|cookie/i.test(entry.name)) {
        example[entry.name] = "<redacted>";
        hasLiteral = true;
        continue;
      }
      const val = inferLiteralExample(entry.value, depth + 1, local, globals, resolving);
      if (val !== undefined) {
        example[entry.name] = val;
        hasLiteral = true;
      }
    }
    if (Array.isArray(current.properties) &&
      current.properties.some((property) => node(property)?.type === "SpreadElement")) return undefined;
    return hasLiteral ? example : undefined;
  }
  return undefined;
}

function inferResponseDescription(status: string): string {
  const descriptions: Record<string, string> = {
    "200": "Successful response",
    "201": "Resource created",
    "202": "Request accepted",
    "204": "No content",
    "400": "Bad request",
    "401": "Authentication required",
    "403": "Forbidden",
    "404": "Resource not found",
    "409": "Conflict",
    "422": "Validation failed",
    "500": "Internal server error",
  };
  return descriptions[status] ?? "Response returned by the handler";
}

function literalNumber(
  value: unknown,
  local: Map<string, unknown>,
  globals: Map<string, unknown>,
  resolving = new Set<string>(),
): number | null {
  const current = node(value);
  if (current?.type === "NumericLiteral" && typeof current.value === "number") return current.value;
  if (current?.type !== "Identifier" || typeof current.name !== "string" || resolving.has(current.name)) {
    return null;
  }
  const initializer = local.get(current.name) ?? globals.get(current.name);
  if (initializer === undefined) return null;
  const nextResolving = new Set(resolving);
  nextResolving.add(current.name);
  return literalNumber(initializer, local, globals, nextResolving);
}

function responseStatus(
  call: AstNode,
  local: Map<string, unknown>,
  globals: Map<string, unknown>,
): string {
  const callee = node(call.callee);
  const receiverCall = node(callee?.object);
  if (receiverCall?.type === "CallExpression" && memberName(receiverCall.callee) === "status") {
    const status = literalNumber(
      Array.isArray(receiverCall.arguments) ? receiverCall.arguments[0] : undefined,
      local,
      globals,
    );
    if (status !== null) return String(status);
  }
  return "200";
}

function extractResponses(
  body: unknown,
  local: Map<string, unknown>,
  globals: Map<string, unknown>,
  contextFields?: Map<string, Record<string, unknown>>,
): ResponseContract[] {
  const responses: ResponseContract[] = [];
  function visit(value: unknown): void {
    const current = node(value);
    if (!current) return;
    if (current.type === "CallExpression") {
      if (!isResponseReceiver(current)) {
        for (const child of children(current)) visit(child);
        return;
      }
      const method = memberName(current.callee);
      const args = Array.isArray(current.arguments) ? current.arguments : [];
      if (method === "sendStatus") {
        const statusCode = literalNumber(args[0], local, globals);
        if (statusCode !== null) {
          const status = String(statusCode);
          responses.push({ status, description: inferResponseDescription(status), evidence: "inferred" });
        }
      } else if (method === "json" || method === "send") {
        const status = responseStatus(current, local, globals);
        const schema = args.length > 0 && status !== "204"
          ? inferSchema(args[0], local, globals, 0, new Set(), contextFields)
          : undefined;
        const example = args.length > 0
          ? inferLiteralExample(args[0], 0, local, globals)
          : undefined;
        let contentType: ResponseContract["contentType"];
        if (method === "json") {
          contentType = "application/json";
        } else if (status !== "204") {
          if (schema?.type === "string" || typeof example === "string") {
            const sample = typeof example === "string" ? example.trim() : "";
            contentType = sample.startsWith("<") && sample.endsWith(">") ? "text/html" : "text/plain";
          } else {
            contentType = "application/json";
          }
        }
        const response: ResponseContract = {
          status,
          description: inferResponseDescription(status),
          contentType,
          evidence: "inferred",
        };
        if (schema) response.schema = schema;
        if (example !== undefined) response.example = example;
        responses.push(response);
      }
    }
    for (const child of children(current)) visit(child);
  }
  visit(body);
  const unique = new Map<string, ResponseContract>();
  for (const response of responses) {
    const key = `${response.status}:${JSON.stringify(response.schema ?? null)}`;
    if (!unique.has(key)) unique.set(key, response);
  }
  return [...unique.values()];
}

function parameterValues(
  fn: AstNode,
  argumentsList: unknown[],
  local: Map<string, unknown>,
  globals: Map<string, unknown>,
): Map<string, unknown> {
  const values = new Map<string, unknown>();
  const params = Array.isArray(fn.params) ? fn.params : [];
  for (let index = 0; index < params.length; index += 1) {
    const rawParameter = node(params[index]);
    const parameter = rawParameter?.type === "AssignmentPattern"
      ? node(rawParameter.left)
      : rawParameter;
    if (parameter?.type !== "Identifier" || typeof parameter.name !== "string") continue;
    const argument = argumentsList[index] ?? (
      rawParameter?.type === "AssignmentPattern" ? rawParameter.right : undefined
    );
    if (argument !== undefined) values.set(parameter.name, resolveAlias(argument, local, globals));
  }
  return values;
}

function resolveAlias(
  value: unknown,
  local: Map<string, unknown>,
  globals: Map<string, unknown>,
  resolving = new Set<string>(),
): unknown {
  const current = node(value);
  if (current?.type !== "Identifier" || typeof current.name !== "string" || resolving.has(current.name)) {
    return value;
  }
  const initializer = local.get(current.name) ?? globals.get(current.name);
  if (initializer === undefined) return value;
  const nextResolving = new Set(resolving);
  nextResolving.add(current.name);
  return resolveAlias(initializer, local, globals, nextResolving);
}

function fieldOnParameter(
  value: unknown,
  parameterNames: string | Set<string>,
): string | null {
  const current = node(value);
  if (current?.type !== "MemberExpression") return null;
  const object = node(current.object);
  if (object?.type !== "Identifier" || typeof object.name !== "string") return null;
  const matches = typeof parameterNames === "string"
    ? object.name === parameterNames
    : parameterNames.has(object.name);
  return matches ? staticPropertyName(current.property) : null;
}

function referencesIdentifier(value: unknown, targetName: string): boolean {
  const current = node(value);
  if (!current) return false;
  if (current.type === "Identifier" && current.name === targetName) return true;
  if (current.type === "ConditionalExpression") {
    return referencesIdentifier(current.consequent, targetName) ||
      referencesIdentifier(current.alternate, targetName);
  }
  if (current.type === "LogicalExpression") {
    return referencesIdentifier(current.left, targetName) ||
      referencesIdentifier(current.right, targetName);
  }
  return false;
}

function parameterAliases(body: unknown, rootParameterName: string): Set<string> {
  const aliases = new Set<string>([rootParameterName]);
  let changed = true;
  while (changed) {
    changed = false;
    function visit(value: unknown): void {
      const current = node(value);
      if (!current) return;
      if (current.type === "VariableDeclarator") {
        const id = node(current.id);
        if (id?.type === "Identifier" && typeof id.name === "string" && !aliases.has(id.name)) {
          for (const alias of aliases) {
            if (referencesIdentifier(current.init, alias)) {
              aliases.add(id.name);
              changed = true;
              break;
            }
          }
        }
      }
      for (const child of children(current)) {
        if (Array.isArray(child)) child.forEach(visit);
        else visit(child);
      }
    }
    visit(body);
  }
  return aliases;
}

function typeGuards(value: unknown, parameterNames: string | Set<string>): Array<{ field: string; type: string }> {
  const current = node(value);
  if (!current) return [];
  if (current.type === "BinaryExpression" && ["!==", "!="].includes(String(current.operator))) {
    const left = node(current.left);
    const right = node(current.right);
    const unary = left?.type === "UnaryExpression" && left.operator === "typeof" ? left : null;
    const typeName = right?.type === "StringLiteral" ? right.value : null;
    const field = unary ? fieldOnParameter(unary.argument, parameterNames) : null;
    if (field && typeof typeName === "string") return [{ field, type: typeName }];
  }
  return children(current).flatMap((child) =>
    Array.isArray(child)
      ? child.flatMap((item) => typeGuards(item, parameterNames))
      : typeGuards(child, parameterNames));
}

function conditionValue(
  value: unknown,
  parameters: Map<string, unknown>,
  inputParameter: string,
  absentField: string,
  resolving = new Set<string>(),
): unknown {
  const current = node(value);
  if (!current) return undefined;
  if (current.type === "BooleanLiteral" || current.type === "StringLiteral" ||
    current.type === "NumericLiteral" || current.type === "NullLiteral") return current.value;
  if (current.type === "Identifier" && typeof current.name === "string") {
    if (current.name === "undefined") return undefined;
    if (resolving.has(current.name) || !parameters.has(current.name)) return null;
    const next = new Set(resolving);
    next.add(current.name);
    return conditionValue(parameters.get(current.name), parameters, inputParameter, absentField, next);
  }
  if (current.type === "MemberExpression" && fieldOnParameter(value, inputParameter) === absentField) {
    return undefined;
  }
  if (current.type === "UnaryExpression") {
    if (current.operator === "!") {
      const operand = conditionValue(current.argument, parameters, inputParameter, absentField, resolving);
      return operand === null ? null : !operand;
    }
    if (current.operator === "typeof") {
      const argument = node(current.argument);
      if (fieldOnParameter(argument, inputParameter) === absentField) return "undefined";
    }
    return null;
  }
  if (current.type === "LogicalExpression") {
    const left = conditionValue(current.left, parameters, inputParameter, absentField, resolving);
    const right = conditionValue(current.right, parameters, inputParameter, absentField, resolving);
    if (current.operator === "||") {
      if (left === true || right === true) return true;
      return left === false && right === false ? false : null;
    }
    if (current.operator === "&&") {
      if (left === false || right === false) return false;
      return left === true && right === true ? true : null;
    }
    return null;
  }
  if (current.type === "BinaryExpression") {
    const left = conditionValue(current.left, parameters, inputParameter, absentField, resolving);
    const right = conditionValue(current.right, parameters, inputParameter, absentField, resolving);
    if (left === null || right === null) return null;
    switch (current.operator) {
      case "===": return left === right;
      case "!==": return left !== right;
      case "==": return left == right;
      case "!=": return left != right;
      default: return null;
    }
  }
  return null;
}

function validatorSchema(source: HandlerContractSource, programs: unknown[]): RequestBodyClue | null {
  const fn = node(source.functionNode);
  if (!fn) return null;
  const params = Array.isArray(fn.params) ? fn.params : [];
  const firstParameter = node(params[0]);
  const inputParameter = firstParameter?.type === "AssignmentPattern"
    ? node(firstParameter.left)
    : firstParameter;
  const inputName = inputParameter?.type === "Identifier" && typeof inputParameter.name === "string"
    ? inputParameter.name
    : null;
  if (inputName === null) return null;
  const parameterName: string = inputName;

  const local = new Map<string, unknown>();
  for (const [name, value] of source.parameterValues ?? []) local.set(name, value);
  collectDeclarations(fn.body, local);
  const globals = topLevelDeclarations(source.program);
  const aliases = parameterAliases(fn.body, parameterName);
  const properties = new Map<string, Record<string, unknown>>();
  const required = new Set<string>();

  function inspectValidationCall(value: unknown): void {
    const current = node(value);
    if (!current) return;
    if (current.type === "CallExpression") {
      const callee = node(current.callee);
      const method = memberName(current.callee);
      const receiver = node(callee?.object);
      const callArgs = Array.isArray(current.arguments) ? current.arguments : [];
      if (method === "isArray" && receiver?.type === "Identifier" && receiver.name === "Array") {
        const field = fieldOnParameter(callArgs[0], aliases);
        if (field) properties.set(field, { type: "array", items: {} });
      }
      if (method === "includes" && receiver?.type === "Identifier") {
        const field = fieldOnParameter(callArgs[0], aliases);
        const values = inferLiteralExample(receiver, 0, local, globals);
        if (field && Array.isArray(values)) {
          properties.set(field, {
            ...(properties.get(field) ?? {}),
            type: "string",
            enum: values,
          });
        }
      }
    }
    for (const child of children(current)) {
      if (Array.isArray(child)) child.forEach(inspectValidationCall);
      else inspectValidationCall(child);
    }
  }

  function visit(value: unknown, conditions: Array<{ test: unknown; branch: boolean }>): void {
    const current = node(value);
    if (!current) return;
    if (current.type === "IfStatement") {
      inspectValidationCall(current.test);
      for (const guard of typeGuards(current.test, aliases)) {
        properties.set(guard.field, {
          ...(properties.get(guard.field) ?? {}),
          type: guard.type === "number" ? "number" : guard.type,
        });
        const executesForMissingField = conditions.every(({ test, branch }) =>
          conditionValue(test, source.parameterValues ?? new Map(), parameterName, guard.field) === branch);
        if (executesForMissingField) required.add(guard.field);
      }
      if (Array.isArray(current.consequent) || node(current.consequent)) {
        visit(current.consequent, [...conditions, { test: current.test, branch: true }]);
      }
      if (current.alternate) {
        visit(current.alternate, [...conditions, { test: current.test, branch: false }]);
      }
      return;
    }

    if (current.type === "CallExpression") {
      inspectValidationCall(current);
    }

    for (const child of children(current)) {
      if (Array.isArray(child)) {
        for (const item of child) visit(item, conditions);
      } else {
        visit(child, conditions);
      }
    }
  }

  visit(fn.body, []);
  if (properties.size === 0) return null;
  const fields = [...properties.keys()].sort();
  const requiredFields = [...required].filter((field) => properties.has(field)).sort();
  return {
    evidence: "inferred",
    contentType: usesJsonParser(programs) ? "application/json" : "unknown",
    fields,
    required: true,
    schema: {
      type: "object",
      properties: Object.fromEntries([...properties.entries()].sort(([a], [b]) => a.localeCompare(b))),
      ...(requiredFields.length > 0 ? { required: requiredFields } : {}),
      additionalProperties: true,
    },
  };
}

function detectRequestContentType(
  handlerArguments: unknown[],
  programs: unknown[],
  hasJsonParser: boolean,
): RequestBodyClue["contentType"] {
  let foundMulter = false;
  let foundXml = false;
  let foundUrlEncoded = false;

  function scanHandler(value: unknown): void {
    const current = node(value);
    if (!current) return;
    if (current.type === "CallExpression") {
      const callee = node(current.callee);
      const method = memberName(current.callee);
      const receiver = node(callee?.object);
      const receiverName = receiver?.type === "Identifier" ? String(receiver.name) : "";
      if (
        method &&
        ["single", "array", "fields", "any", "none"].includes(method) &&
        /upload|multer/i.test(receiverName)
      ) {
        foundMulter = true;
      }
      if (method === "urlencoded" && receiverName === "express") {
        foundUrlEncoded = true;
      }
    }
    if (current.type === "StringLiteral" && typeof current.value === "string") {
      if (/application\/xml|text\/xml/i.test(current.value)) foundXml = true;
      if (/multipart\/form-data/i.test(current.value)) foundMulter = true;
      if (/application\/x-www-form-urlencoded/i.test(current.value)) foundUrlEncoded = true;
    }
    for (const child of children(current)) {
      if (Array.isArray(child)) child.forEach(scanHandler);
      else scanHandler(child);
    }
  }

  for (const arg of handlerArguments) scanHandler(arg);
  if (foundMulter) return "multipart/form-data";
  if (foundXml) return "application/xml";
  if (foundUrlEncoded) return "application/x-www-form-urlencoded";
  if (hasJsonParser) return "application/json";

  for (const prog of programs) scanHandler(prog);
  if (foundMulter) return "multipart/form-data";
  if (foundXml) return "application/xml";
  if (foundUrlEncoded) return "application/x-www-form-urlencoded";
  return "unknown";
}

function usesJsonParser(programs: unknown[]): boolean {
  let found = false;
  function visit(value: unknown): void {
    const current = node(value);
    if (!current || found) return;
    if (current.type === "CallExpression" && memberName(current.callee) === "json") {
      const callee = node(current.callee);
      const receiver = node(callee?.object);
      if (receiver?.type === "Identifier" && receiver.name === "express") found = true;
    }
    for (const child of children(current)) visit(child);
  }
  for (const program of programs) visit(program);
  return found;
}

function requestBodyExpression(value: unknown): boolean {
  const member = node(value);
  if (member?.type !== "MemberExpression" || memberName(member) !== "body") return false;
  const request = node(member.object);
  return request?.type === "Identifier" && ["req", "request"].includes(String(request.name));
}

function expressionName(value: unknown): string | null {
  const current = node(value);
  if (current?.type === "Identifier" && typeof current.name === "string") return current.name;
  return memberName(value);
}

function containsResponseCall(value: unknown): boolean {
  let found = false;
  function visit(currentValue: unknown): void {
    const current = node(currentValue);
    if (!current || found) return;
    if (current.type === "CallExpression" && ["json", "send", "sendStatus"].includes(memberName(current.callee) ?? "")) {
      const callee = node(current.callee);
      const receiverCall = node(callee?.object);
      const receiver = receiverCall?.type === "CallExpression"
        ? node(node(receiverCall.callee)?.object)
        : node(callee?.object);
      if (receiver?.type === "Identifier" && ["res", "response"].includes(String(receiver.name))) {
        found = true;
      }
    }
    for (const child of children(current)) {
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  }
  visit(value);
  return found;
}

function bindFunctionSource(
  resolved: HandlerContractSource,
  argumentsList: unknown[],
  local: Map<string, unknown>,
  globals: Map<string, unknown>,
): HandlerContractSource {
  const fn = node(resolved.functionNode);
  return fn
    ? { ...resolved, parameterValues: parameterValues(fn, argumentsList, local, globals) }
    : resolved;
}

export function analyzeHandlerContracts(
  handlerArguments: unknown[],
  program: unknown,
  options: HandlerContractOptions = {},
): HandlerContractAnalysis {
  const functions = functionDeclarations(program);
  const sources: HandlerContractSource[] = callableBodies(handlerArguments, functions)
    .map((functionNode) => ({ functionNode, program }));
  sources.push(...(options.handlers ?? []));
  const seenFunctions = new Set<unknown>();
  const validationSources: HandlerContractSource[] = [];
  const responseMap = new Map<string, ResponseContract>();
  const requestFields = new Set<string>();
  const directBody = { found: false };
  const numericPathParams = new Set<string>();
  const queryParamMap = new Map<string, { type: "string" | "integer" | "number" | "boolean" }>();

  for (let index = 0; index < sources.length; index += 1) {
    const source = sources[index]!;
    if (seenFunctions.has(source.functionNode)) continue;
    seenFunctions.add(source.functionNode);
    const current = node(source.functionNode);
    if (!current) continue;
    const globals = topLevelDeclarations(source.program);
    const local = new Map<string, unknown>();
    for (const [name, value] of source.parameterValues ?? []) local.set(name, value);
    collectDeclarations(current.body, local);
    collectsRequestFields(current.body, requestFields, directBody);
    collectNumericPathParams(current.body, numericPathParams);
    collectQueryParams(current.body, queryParamMap);
    for (const response of extractResponses(current.body, local, globals, options.requestContextFields)) {
      const key = `${response.status}:${JSON.stringify(response.schema ?? null)}`;
      if (!responseMap.has(key)) responseMap.set(key, response);
    }
    for (const response of collectThrownErrorResponses(current.body, local, globals)) {
      const key = `${response.status}:${JSON.stringify(response.schema ?? null)}`;
      if (!responseMap.has(key)) responseMap.set(key, response);
    }

    const resolveFunction = options.resolveFunction;
    if (typeof resolveFunction !== "function") continue;
    const resolveFunctionForSource = resolveFunction;
    const visitedErrorFns = new Set<unknown>();
    function traceServiceErrors(targetSource: HandlerContractSource, depth: number): void {
      if (depth > 4 || visitedErrorFns.has(targetSource.functionNode)) return;
      visitedErrorFns.add(targetSource.functionNode);
      const fnNode = node(targetSource.functionNode);
      if (!fnNode) return;
      const fnGlobals = topLevelDeclarations(targetSource.program);
      const fnLocal = new Map<string, unknown>();
      for (const [k, v] of targetSource.parameterValues ?? []) fnLocal.set(k, v);
      collectDeclarations(fnNode.body, fnLocal);
      for (const response of collectThrownErrorResponses(fnNode.body, fnLocal, fnGlobals)) {
        const key = `${response.status}:${JSON.stringify(response.schema ?? null)}`;
        if (!responseMap.has(key)) responseMap.set(key, response);
      }
      function walkCalls(val: unknown): void {
        const call = node(val);
        if (!call) return;
        if (call.type === "CallExpression") {
          const inner = resolveFunctionForSource(targetSource, call.callee);
          if (inner) traceServiceErrors(inner, depth + 1);
        }
        for (const child of children(call)) {
          if (Array.isArray(child)) child.forEach(walkCalls);
          else walkCalls(child);
        }
      }
      walkCalls(fnNode.body);
    }
    function findCalls(value: unknown): void {
      const call = node(value);
      if (!call) return;
      if (call.type === "CallExpression") {
        const callee = call.callee;
        const args = Array.isArray(call.arguments) ? call.arguments : [];
        const name = expressionName(callee) ?? "";
        const resolved = resolveFunctionForSource(source, callee);
        const resolvedNode = node(resolved?.functionNode);
        if (resolved && resolvedNode) {
          const nested = bindFunctionSource(resolved, args, local, globals);
          if (args.length > 0 && requestBodyExpression(args[0]) && /^(validate|parse|assert|check)/i.test(name)) {
            validationSources.push(nested);
          }
          if (args.length > 0 && queryObjectExpression(args[0])) {
            collectQueryParamsFromHelper(resolvedNode, queryParamMap);
          }
          if (containsResponseCall(resolvedNode.body)) {
            sources.push(nested);
          } else {
            traceServiceErrors(nested, 1);
          }
        }
      }
      for (const child of children(call)) {
        if (Array.isArray(child)) child.forEach(findCalls);
        else findCalls(child);
      }
    }
    findCalls(current.body);
  }

  for (const source of validationSources) {
    const contract = validatorSchema(source, options.programs ?? [source.program]);
    if (contract) {
      for (const field of contract.fields) requestFields.add(field);
    }
    const fn = node(source.functionNode);
    if (fn) {
      const vGlobals = topLevelDeclarations(source.program);
      const vLocal = new Map<string, unknown>();
      for (const [k, v] of source.parameterValues ?? []) vLocal.set(k, v);
      collectDeclarations(fn.body, vLocal);
      for (const response of collectThrownErrorResponses(fn.body, vLocal, vGlobals)) {
        const key = `${response.status}:${JSON.stringify(response.schema ?? null)}`;
        if (!responseMap.has(key)) responseMap.set(key, response);
      }
    }
  }

  const fields = [...requestFields].sort();
  const inferredBodies = validationSources
    .map((source) => validatorSchema(source, options.programs ?? [source.program]))
    .filter((contract): contract is RequestBodyClue => contract !== null);
  const inferredProperties = Object.assign(
    {},
    ...inferredBodies.map((contract) => contract.schema.properties as Record<string, unknown>),
  );
  const inferredRequired = [...new Set(inferredBodies.flatMap((contract) =>
    Array.isArray(contract.schema.required) ? contract.schema.required as string[] : [],
  ))].sort();
  const jsonParserActive = options.hasJsonParser ?? usesJsonParser(options.programs ?? [program]);
  const detectedContentType = detectRequestContentType(
    handlerArguments,
    options.programs ?? [program],
    jsonParserActive,
  );
  const requestBody = inferredBodies.length > 0
    ? {
        evidence: "inferred" as const,
        contentType: detectedContentType !== "unknown"
          ? detectedContentType
          : inferredBodies.some((contract) => contract.contentType === "application/json")
            ? "application/json" as const
            : "unknown" as const,
        fields,
        required: true,
        schema: {
          type: "object",
          properties: inferredProperties,
          ...(inferredRequired.length > 0 ? { required: inferredRequired } : {}),
          additionalProperties: true,
        },
      }
    : fields.length > 0 || directBody.found
      ? {
          evidence: "clue" as const,
          contentType: detectedContentType,
          fields,
          required: false,
          schema: {
            type: "object",
            properties: Object.fromEntries(fields.map((field) => [field, {}])),
            additionalProperties: true,
          },
        }
      : undefined;

  return {
    requestBody,
    responses: [...responseMap.values()],
    numericPathParams: [...numericPathParams].sort(),
    queryParams: [...queryParamMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, schema]) => ({
        name,
        required: false as const,
        description: `Query parameter "${name}" observed in handler source.`,
        schema,
      })),
  };
}
