export interface RequestBodyClue {
  evidence: "clue";
  contentType: "application/json" | "unknown";
  fields: string[];
  schema: Record<string, unknown>;
}

export interface ResponseContract {
  status: string;
  description: string;
  contentType?: "application/json";
  schema?: Record<string, unknown>;
  example?: unknown;
  evidence: "inferred";
}

export interface HandlerContractAnalysis {
  requestBody?: RequestBodyClue;
  responses: ResponseContract[];
  numericPathParams: string[];
}

type AstNode = Record<string, unknown>;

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
  if (current.type === "UpdateExpression" || current.type === "UnaryExpression" && current.operator === "typeof") {
    return { type: "integer" };
  }

  if (current.type === "Identifier" && typeof current.name === "string") {
    const name = current.name;
    if (resolving.has(name)) return {};
    const initializer = local.get(name) ?? globals.get(name);
    if (initializer === undefined) return {};
    const nextResolving = new Set(resolving);
    nextResolving.add(name);
    return inferSchema(initializer, local, globals, depth + 1, nextResolving);
  }

  if (current.type === "ArrayExpression" && Array.isArray(current.elements)) {
    const firstItem = current.elements.find((item) => item !== null);
    return {
      type: "array",
      items: firstItem === undefined ? {} : inferSchema(firstItem, local, globals, depth + 1, resolving),
    };
  }

  if (current.type === "ObjectExpression") {
    const properties: Record<string, unknown> = {};
    for (const entry of propertyEntries(current)) {
      properties[entry.name] = inferSchema(entry.value, local, globals, depth + 1, resolving);
    }
    return { type: "object", properties, additionalProperties: true };
  }

  if (current.type === "CallExpression") {
    const method = memberName(current.callee);
    if (method === "find") {
      const callee = node(current.callee);
      const source = node(callee?.object);
      if (source?.type === "Identifier") {
        const sourceSchema = inferSchema(source, local, globals, depth + 1, resolving);
        if (sourceSchema.type === "array" && node(sourceSchema.items)) {
          return sourceSchema.items as Record<string, unknown>;
        }
      }
    }
    if (method === "Number") return { type: "integer" };
  }

  return {};
}

function inferLiteralExample(value: unknown, depth = 0): unknown {
  if (depth > 8) return undefined;
  const current = node(value);
  if (!current) return undefined;
  if (current.type === "StringLiteral" || current.type === "NumericLiteral" || current.type === "BooleanLiteral") {
    return current.value;
  }
  if (current.type === "NullLiteral") return null;
  if (current.type === "ArrayExpression" && Array.isArray(current.elements)) {
    const examples = current.elements.map((item) => inferLiteralExample(item, depth + 1));
    return examples.some((item) => item === undefined) ? undefined : examples;
  }
  if (current.type === "ObjectExpression") {
    const example: Record<string, unknown> = {};
    for (const entry of propertyEntries(current)) {
      example[entry.name] = /password|secret|token|api.?key|authorization|cookie/i.test(entry.name)
        ? "<redacted>"
        : inferLiteralExample(entry.value, depth + 1);
      if (example[entry.name] === undefined) return undefined;
    }
    return example;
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

function responseStatus(call: AstNode): string {
  const callee = node(call.callee);
  const receiverCall = node(callee?.object);
  if (receiverCall?.type === "CallExpression" && memberName(receiverCall.callee) === "status") {
    const argument = node(Array.isArray(receiverCall.arguments) ? receiverCall.arguments[0] : undefined);
    if (argument?.type === "NumericLiteral" && typeof argument.value === "number") return String(argument.value);
  }
  return "200";
}

function extractResponses(
  body: unknown,
  local: Map<string, unknown>,
  globals: Map<string, unknown>,
): ResponseContract[] {
  const responses: ResponseContract[] = [];
  function visit(value: unknown): void {
    const current = node(value);
    if (!current) return;
    if (current.type === "CallExpression") {
      const method = memberName(current.callee);
      const args = Array.isArray(current.arguments) ? current.arguments : [];
      if (method === "sendStatus") {
        const argument = node(args[0]);
        if (argument?.type === "NumericLiteral" && typeof argument.value === "number") {
          const status = String(argument.value);
          responses.push({ status, description: inferResponseDescription(status), evidence: "inferred" });
        }
      } else if (method === "json" || method === "send") {
        const status = responseStatus(current);
        const schema = args.length > 0 ? inferSchema(args[0], local, globals) : undefined;
        const response: ResponseContract = {
          status,
          description: inferResponseDescription(status),
          contentType: method === "json" ? "application/json" : undefined,
          evidence: "inferred",
        };
        if (schema) response.schema = schema;
        const example = inferLiteralExample(args[0]);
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

function usesJsonParser(program: unknown): boolean {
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
  visit(program);
  return found;
}

export function analyzeHandlerContracts(
  handlerArguments: unknown[],
  program: unknown,
): HandlerContractAnalysis {
  const functions = functionDeclarations(program);
  const globals = topLevelDeclarations(program);
  const handlers = callableBodies(handlerArguments, functions);
  const responseMap = new Map<string, ResponseContract>();
  const requestFields = new Set<string>();
  const directBody = { found: false };
  const numericPathParams = new Set<string>();

  for (const handler of handlers) {
    const current = node(handler);
    if (!current) continue;
    const local = new Map<string, unknown>();
    collectDeclarations(current.body, local);
    collectsRequestFields(current.body, requestFields, directBody);
    collectNumericPathParams(current.body, numericPathParams);
    for (const response of extractResponses(current.body, local, globals)) {
      const key = `${response.status}:${JSON.stringify(response.schema ?? null)}`;
      if (!responseMap.has(key)) responseMap.set(key, response);
    }
  }

  const fields = [...requestFields].sort();
  const requestBody = fields.length > 0 || directBody.found
    ? {
        evidence: "clue" as const,
        contentType: usesJsonParser(program) ? "application/json" as const : "unknown" as const,
        fields,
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
  };
}
