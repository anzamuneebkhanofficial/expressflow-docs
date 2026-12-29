#!/usr/bin/env node

import { parseArgs } from "node:util";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { collectSourceFiles, type SourceFile } from "./project/walker.js";
import { parseSource, type ParsedSource } from "./parser.js";
import type { FoundRoute } from "./express/routes.js";
import { extractProjectRoutes, type RouteDiagnostic } from "./express/project-routes.js";
import { extractContractHints, type ContractHints } from "./adapters/contracts.js";
import { routesToOpenApi } from "./openapi.js";
import { exportGenerated, renderRoutesMarkdown } from "./exporter.js";
import {
  initConfig,
  normalizeApiBaseUrl,
  readJsonFile,
  type ExpressFlowConfig,
  type ExpressFlowOverrides,
} from "./config.js";
import { createServer } from "node:http";
import { realpath, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Validator } from "@seriousme/openapi-schema-validator";
import yazl from "yazl";

interface ScanResult {
  project: string;
  projectVersion?: string;
  expressVersion: string;
  filesScanned: number;
  routes: FoundRoute[];
  routeDiagnostics: RouteDiagnostic[];
  errorSchema?: Record<string, unknown>;
  parseErrors: Array<{ file: string; line: number; column: number; message: string }>;
  contracts: ContractHints;
}

async function findProject(projectArg?: string): Promise<{ dir: string; expressVersion: string; projectVersion?: string }> {
  const dir = path.resolve(projectArg ?? process.cwd());
  let expressVersion = "unknown";
  let projectVersion: string | undefined;

  try {
    const packageText = await readFile(path.join(dir, "package.json"), "utf8");
    const packageJson = JSON.parse(packageText) as {
      version?: string;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expressVersion =
      packageJson.dependencies?.express ??
      packageJson.devDependencies?.express ??
      "unknown";
    if (typeof packageJson.version === "string" && packageJson.version.trim()) {
      projectVersion = packageJson.version.trim();
    }
  } catch {
    // The project may not have package.json yet; scan results remain valid.
  }

  return { dir, expressVersion, projectVersion };
}

async function scan(projectArg?: string): Promise<ScanResult> {
  const project = await findProject(projectArg);
  const files = await collectSourceFiles(project.dir);
  const routes: FoundRoute[] = [];
  const parseErrors: ScanResult["parseErrors"] = [];
  const contracts: ContractHints = { schemas: {}, responseStatuses: {}, warnings: [], authLikeNames: [] };
  const parsedSources: Array<{ file: SourceFile; parsed: ParsedSource }> = [];

  for (const sourceFile of files) {
    const parsed = await parseSource(sourceFile.absolutePath, sourceFile.relativePath);
    parsedSources.push({ file: sourceFile, parsed });
    if (parsed.error) {
      parseErrors.push({ file: parsed.file, ...parsed.error });
    } else {
      const hints = extractContractHints(parsed);
      Object.assign(contracts.schemas, hints.schemas);
      for (const [status, methods] of Object.entries(hints.responseStatuses)) {
        contracts.responseStatuses[status] ??= [];
        contracts.responseStatuses[status].push(...methods);
      }
      contracts.warnings.push(...hints.warnings);
      contracts.authLikeNames.push(...hints.authLikeNames);
    }
  }

  const discovered = extractProjectRoutes(project.dir, parsedSources);
  routes.push(...discovered.routes);
  return {
    project: path.basename(project.dir),
    projectVersion: project.projectVersion,
    expressVersion: project.expressVersion,
    filesScanned: files.length,
    routes,
    routeDiagnostics: discovered.diagnostics,
    errorSchema: discovered.errorSchema,
    parseErrors,
    contracts,
  };
}

function printText(result: ScanResult, version: string): void {
  console.log(`ExpressFlow Docs ${version}`);
  console.log(`Project: ${result.project}   Express: ${result.expressVersion}   Files: ${result.filesScanned}`);
  console.log(`Routes found: ${result.routes.length}`);

  for (const route of result.routes) {
    console.log(`${route.method.padEnd(7)} ${route.path.padEnd(25)} ${route.file}:${route.line}:${route.column}`);
  }

  for (const diagnostic of result.routeDiagnostics) {
    console.error(`${diagnostic.code} ${diagnostic.file}:${diagnostic.line}:${diagnostic.column} (${diagnostic.severity.toUpperCase()})`);
    console.error(`  ${diagnostic.message}`);
    if (diagnostic.why) console.error(`  WHY: ${diagnostic.why}`);
    if (diagnostic.suggestion) console.error(`  SUGGESTION: ${diagnostic.suggestion}`);
  }

  for (const error of result.parseErrors) {
    console.error(`EF101 ${error.file}:${error.line}:${error.column}`);
    console.error(`  We could not parse this source file.`);
    console.error(`  Why: ${error.message}`);
  }
}

async function readOptionalJson<T>(file: string): Promise<T | null> {
  try {
    return await readJsonFile<T>(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function mergeOverrides(
  spec: ReturnType<typeof routesToOpenApi>,
  overrides: ExpressFlowOverrides | null,
): ReturnType<typeof routesToOpenApi> {
  if (!overrides) return spec;
  const extended = overrides as ExpressFlowOverrides & {
    servers?: Array<{ url: string }>;
    components?: { schemas?: Record<string, unknown>; securitySchemes?: Record<string, unknown> };
  };
  if (overrides.info) {
    spec.info = { ...spec.info, ...overrides.info };
  }
  if (Array.isArray(extended.servers)) {
    spec.servers = extended.servers;
  }
  if (extended.components?.schemas) {
    spec.components ??= {};
    spec.components.schemas = {
      ...((spec.components.schemas as Record<string, unknown> | undefined) ?? {}),
      ...extended.components.schemas,
    };
  }
  if (extended.components?.securitySchemes) {
    spec.components ??= {};
    spec.components.securitySchemes = {
      ...((spec.components.securitySchemes as Record<string, unknown> | undefined) ?? {}),
      ...extended.components.securitySchemes,
    };
  }
  for (const [key, operationOverride] of Object.entries(overrides.operations ?? {})) {
    const separator = key.indexOf(" ");
    if (separator < 1) continue;
    const method = key.slice(0, separator).toLowerCase();
    const routePath = key.slice(separator + 1);
    spec.paths[routePath] ??= {};
    spec.paths[routePath]![method] = {
      ...(spec.paths[routePath]![method] ?? {}),
      ...operationOverride,
    };
  }
  return spec;
}

async function createZip(directory: string, zipFile: string, generatedFiles: string[]): Promise<void> {
  const zip = new yazl.ZipFile();
  const fixedTime = new Date("1980-01-01T00:00:00.000Z");
  for (const relativePath of generatedFiles) {
    zip.addFile(path.join(directory, relativePath), relativePath, { mtime: fixedTime });
  }
  await new Promise<void>((resolve, reject) => {
    const out = createWriteStream(zipFile);
    out.on("error", reject);
    zip.outputStream.on("error", reject);
    zip.outputStream.pipe(out);
    out.on("close", resolve);
    zip.end();
  });
}

async function validateSpec(spec: unknown): Promise<{ valid: boolean; errors?: unknown }> {
  const validator = new Validator();
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    return { valid: false, errors: "OpenAPI document must be a JSON object." };
  }
  const result = await validator.validate(spec as Record<string, unknown>);
  if (!result.valid) return result;

  const semanticErrors: string[] = [];
  const doc = spec as { paths?: Record<string, Record<string, Record<string, unknown>>> };
  const operationIds = new Set<string>();
  const httpMethods = new Set(["get", "post", "put", "patch", "delete", "options", "head"]);
  for (const [routePath, pathItem] of Object.entries(doc.paths ?? {})) {
    if (!pathItem || typeof pathItem !== "object") continue;
    const templateParams = [...routePath.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]!);
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!httpMethods.has(method) || !operation || typeof operation !== "object") continue;
      if (typeof operation.operationId === "string" && operation.operationId.length > 0) {
        if (operationIds.has(operation.operationId)) {
          semanticErrors.push(`Duplicate operationId "${operation.operationId}" at ${method.toUpperCase()} ${routePath}.`);
        }
        operationIds.add(operation.operationId);
      }
      const declaredPathParams = new Set(
        (Array.isArray(operation.parameters) ? operation.parameters : [])
          .filter((param): param is { in?: string; name?: string; required?: boolean } =>
            Boolean(param && typeof param === "object"))
          .filter((param) => param.in === "path" && typeof param.name === "string")
          .map((param) => param.name!),
      );
      for (const paramName of templateParams) {
        if (!declaredPathParams.has(paramName)) {
          semanticErrors.push(`Missing path parameter declaration for "{${paramName}}" at ${method.toUpperCase()} ${routePath}.`);
        }
      }
    }
  }
  if (semanticErrors.length > 0) {
    return { valid: false, errors: semanticErrors };
  }
  return result;
}

function printHelp(): void {
  console.log(`Usage: expressflow-docs [command] [options]

Commands:
  scan       List supported literal Express routes
  init       Create starter config and override files
  validate   Validate generated OpenAPI JSON
  preview    Serve generated docs on localhost
  generate   Scan the current project and generate docs (default)

Options:
  --project <folder>  Select the Express project folder
  --out <folder>      Select the generated or preview folder
  --port <number>     Port for preview server (default: 4173)
  --no-zip            Skip the generated ZIP archive
  --json              Print scan output as JSON
  -h, --help          Show this help
  --version           Show the package version`);
}

async function getPackageVersion(): Promise<string> {
  const packagePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "package.json");
  const packageJson = JSON.parse(await readFile(packagePath, "utf8")) as { version: string };
  return packageJson.version;
}

async function printVersion(): Promise<void> {
  console.log(await getPackageVersion());
}

function parseCliArgs(args: string[]) {
  return parseArgs({
    args,
    options: {
      project: { type: "string" },
      out: { type: "string" },
      port: { type: "string" },
      "no-zip": { type: "boolean" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean" },
    },
    allowPositionals: false,
  });
}

function expressMajorVersion(version: string): 4 | 5 | "unknown" {
  const major = /(?:^|[^\d])([45])\.\d/.exec(version)?.[1];
  return major === "4" ? 4 : major === "5" ? 5 : "unknown";
}

async function preview(outputDir: string, port = 4173): Promise<number> {
  const root = await realpath(path.resolve(outputDir));
  const info = await stat(root);
  if (!info.isDirectory()) throw new Error("The output folder does not exist.");

  const server = createServer(async (request, response) => {
    if (!["localhost", "127.0.0.1"].includes((request.headers.host ?? "").split(":")[0] ?? "")) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }
    const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method === "POST" && requestUrl.pathname === "/__expressflow-proxy") {
      try {
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of request) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buf.length;
          if (total > 1024 * 1024) {
            response.writeHead(413, { "Content-Type": "application/json; charset=utf-8" });
            response.end(JSON.stringify({ error: "Request body exceeds 1 MB proxy limit." }));
            return;
          }
          chunks.push(buf);
        }
        const payload = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
          url?: string;
          method?: string;
          headers?: Record<string, string>;
          body?: string;
        };
        if (typeof payload.url !== "string" || !payload.url.trim()) {
          response.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ error: "Missing target url." }));
          return;
        }
        const targetUrl = new URL(payload.url);
        if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
          response.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ error: "Only HTTP and HTTPS target URLs are allowed." }));
          return;
        }
        if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(targetUrl.hostname)) {
          response.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ error: "Local preview proxy only forwards to loopback addresses (localhost / 127.0.0.1)." }));
          return;
        }
        const method = String(payload.method ?? "GET").toUpperCase();
        if (!["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"].includes(method)) {
          response.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
          response.end(JSON.stringify({ error: `Unsupported HTTP method: ${method}` }));
          return;
        }
        const forwardHeaders = new Headers();
        for (const [key, value] of Object.entries(payload.headers ?? {})) {
          if (["host", "origin", "referer", "content-length"].includes(key.toLowerCase())) continue;
          if (typeof value === "string") forwardHeaders.set(key, value);
        }
        const upstream = await fetch(targetUrl.toString(), {
          method,
          headers: forwardHeaders,
          body: !["GET", "HEAD"].includes(method) && typeof payload.body === "string"
            ? payload.body
            : undefined,
          signal: AbortSignal.timeout(15000),
        });
        const upstreamText = await upstream.text();
        response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({
          status: upstream.status,
          statusText: upstream.statusText,
          contentType: upstream.headers.get("content-type") ?? "",
          body: upstreamText,
        }));
      } catch (error) {
        response.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
        response.end(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }));
      }
      return;
    }
    const requestPath = requestUrl.pathname;
    const relative = requestPath === "/" ? "index.html" : decodeURIComponent(requestPath).replace(/^\/+/, "");
    const absolute = path.resolve(root, relative);
    if (absolute !== root && !absolute.startsWith(root + path.sep)) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }
    try {
      const real = await realpath(absolute);
      if (real !== root && !real.startsWith(root + path.sep)) {
        response.writeHead(403);
        response.end("Forbidden");
        return;
      }
      const content = await readFile(real);
      const extension = path.extname(real).toLowerCase();
      const contentType = extension === ".html" ? "text/html"
        : extension === ".js" ? "text/javascript"
          : extension === ".json" ? "application/json"
            : extension === ".yaml" || extension === ".yml" ? "application/yaml"
              : extension === ".md" ? "text/markdown"
                : extension === ".txt" ? "text/plain"
                  : "application/octet-stream";
      response.writeHead(200, { "Content-Type": `${contentType}; charset=utf-8` });
      response.end(content);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });

  const shutdown = () => { server.close(); };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  console.log(`Preview: http://127.0.0.1:${port}`);
  console.log("Press Ctrl+C to stop.");
  return 0;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const command = args[0] && !args[0].startsWith("-") ? (args.shift() ?? "generate") : "generate";
  if (!["scan", "generate", "init", "preview", "validate"].includes(command)) {
    console.error(`Unknown command: ${command}`);
    console.error(`Try "scan", "init", "preview", "validate", or run with no command.`);
    return 1;
  }

  let parsedArgs: ReturnType<typeof parseCliArgs>;
  try {
    parsedArgs = parseCliArgs(args);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`EF100 Invalid command-line arguments: ${message}`);
    return 1;
  }
  const { values } = parsedArgs;

  if (values.help) {
    printHelp();
    return 0;
  }
  if (values.version) {
    await printVersion();
    return 0;
  }

  if (command === "init") {
    const project = await findProject(values.project);
    await initConfig(project.dir);
    console.log(`Created config and override stubs in ${project.dir}`);
    return 0;
  }

  if (command === "preview") {
    const portValue = values.port ? Number(values.port) : 4173;
    if (!Number.isInteger(portValue) || portValue < 1 || portValue > 65535) {
      console.error("EF100 Invalid --port value; expected an integer between 1 and 65535.");
      return 1;
    }
    return await preview(values.out ?? "expressflow-docs", portValue);
  }

  if (command === "validate") {
    const project = await findProject(values.project);
    const outputDir = path.resolve(project.dir, values.out ?? "expressflow-docs");
    try {
      const spec = await readJsonFile<unknown>(path.join(outputDir, "openapi.json"));
      const validation = await validateSpec(spec);
      if (!validation.valid) {
        console.error("EF603 OpenAPI output is invalid.");
        console.error(JSON.stringify(validation.errors, null, 2));
        return 3;
      }
      console.log("OpenAPI output is valid.");
      return 0;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`EF603 OpenAPI output could not be validated: ${message}`);
      return 3;
    }
  }

  const result = await scan(values.project);

  if (values.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    printText(result, await getPackageVersion());
  }

  if (result.parseErrors.length > 0) return 2;
  if (command === "scan") return 0;

  const project = await findProject(values.project);
  const config = await readOptionalJson<ExpressFlowConfig>(path.join(project.dir, "expressflow.config.json"));
  const overrides = await readOptionalJson<ExpressFlowOverrides>(path.join(project.dir, "expressflow.overrides.json"));
  const priorDiagnosticCount = result.routeDiagnostics.length;
  let spec = routesToOpenApi(
    result.routes,
    config?.project?.title || `${result.project} API`,
    config?.project?.version || result.projectVersion || "1.0.0",
    expressMajorVersion(result.expressVersion),
    result.routeDiagnostics,
    result.errorSchema,
  );
  (spec.info as Record<string, unknown>)["x-expressflow-generator"] = `expressflow-docs@${await getPackageVersion()}`;
  for (const diagnostic of result.routeDiagnostics.slice(priorDiagnosticCount)) {
    console.error(`${diagnostic.code} ${diagnostic.file}:${diagnostic.line}:${diagnostic.column} (${diagnostic.severity.toUpperCase()})`);
    console.error(`  ${diagnostic.message}`);
    if (diagnostic.why) console.error(`  WHY: ${diagnostic.why}`);
    if (diagnostic.suggestion) console.error(`  SUGGESTION: ${diagnostic.suggestion}`);
  }
  const blockingErrors = result.routeDiagnostics.filter((diagnostic) => diagnostic.severity === "error");
  if (blockingErrors.length > 0) {
    console.error(`Blocked: ${blockingErrors.length} critical route error(s) must be fixed before generating documentation.`);
    return 2;
  }
  if (config?.project?.description?.trim()) {
    spec.info.description = config.project.description.trim();
  }
  const configuredApiBaseUrl = config?.api?.baseUrl;
  if (configuredApiBaseUrl !== undefined && typeof configuredApiBaseUrl !== "string") {
    throw new Error("expressflow.config.json: api.baseUrl must be a string.");
  }
  const apiBaseUrl = configuredApiBaseUrl?.trim();
  if (apiBaseUrl) spec.servers = [{ url: normalizeApiBaseUrl(apiBaseUrl) }];
  spec = mergeOverrides(spec, overrides);
  if (Object.keys(result.contracts.schemas).length > 0) {
    spec.components.schemas = {
      ...((spec.components.schemas as Record<string, unknown> | undefined) ?? {}),
      ...result.contracts.schemas,
    };
  }

  const validation = await validateSpec(spec);
  if (!validation.valid) {
    console.error("EF603 OpenAPI output is invalid.");
    console.error(JSON.stringify(validation.errors, null, 2));
    return 3;
  }

  const outputDir = path.resolve(project.dir, values.out ?? config?.output?.directory ?? "expressflow-docs");
  const fixList = [
    "# Fix list",
    "",
    ...(result.routes.length === 0
      ? ["No routes were found. Check the entry file and route patterns.", ""]
      : []),
    ...result.routeDiagnostics.map((diagnostic) => [
      `- **${diagnostic.code} ${diagnostic.file}:${diagnostic.line}:${diagnostic.column}** (${diagnostic.severity.toUpperCase()}): ${diagnostic.message}`,
      ...(diagnostic.why ? [`  - **WHY:** ${diagnostic.why}`] : []),
      ...(diagnostic.suggestion ? [`  - **SUGGESTION:** ${diagnostic.suggestion}`] : []),
    ].join("\n")),
    ...(result.routes.length > 0
      ? ["", "Use `expressflow.overrides.json` for missing contract details. AI-written entries must be checked by a person."]
      : []),
    "",
  ].join("\n");
  const exported = await exportGenerated({
    directory: outputDir,
    spec,
    markdown: renderRoutesMarkdown(spec),
    fixList,
    reportJson: JSON.stringify({
      state: result.parseErrors.length
        ? "BLOCKED"
        : result.routeDiagnostics.length
          ? "PARTIAL"
          : "READY WITH REVIEW NOTES",
      routesFound: result.routes.length,
      routes: result.routes,
      routeDiagnostics: result.routeDiagnostics,
      parseErrors: result.parseErrors,
    }, null, 2) + "\n",
  });
  for (const warning of exported.warnings) console.warn(`Warning: ${warning}`);

  if (!values["no-zip"] && config?.output?.zip !== false) {
    await createZip(outputDir, `${outputDir}.zip`, exported.generatedFiles);
  }

  console.log(`Created: ${path.relative(project.dir, outputDir)}/`);
  console.log(`State: ${result.routeDiagnostics.length ? "PARTIAL" : "READY WITH REVIEW NOTES"}`);
  console.log(`Routes: ${result.routes.length} found`);
  console.log("Next: npx expressflow-docs preview");
  return 0;
}

main()
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`EF102 Project error: ${message}`);
    process.exitCode = 1;
  });
