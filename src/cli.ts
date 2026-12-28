#!/usr/bin/env node

import { parseArgs } from "node:util";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { collectSourceFiles } from "./project/walker.js";
import { parseSource } from "./parser.js";
import { extractLiteralRoutes, type FoundRoute } from "./express/routes.js";
import { extractMountPrefixes } from "./express/routes.js";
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
import { stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Validator } from "@seriousme/openapi-schema-validator";
import yazl from "yazl";

interface ScanResult {
  project: string;
  expressVersion: string;
  filesScanned: number;
  routes: FoundRoute[];
  parseErrors: Array<{ file: string; line: number; column: number; message: string }>;
  mountPrefixes: string[];
  contracts: ContractHints;
}

async function findProject(projectArg?: string): Promise<{ dir: string; expressVersion: string }> {
  const dir = path.resolve(projectArg ?? process.cwd());
  let expressVersion = "unknown";

  try {
    const packageText = await readFile(path.join(dir, "package.json"), "utf8");
    const packageJson = JSON.parse(packageText) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expressVersion =
      packageJson.dependencies?.express ??
      packageJson.devDependencies?.express ??
      "unknown";
  } catch {
    // The project may not have package.json yet; scan results remain valid.
  }

  return { dir, expressVersion };
}

async function scan(projectArg?: string): Promise<ScanResult> {
  const project = await findProject(projectArg);
  const files = await collectSourceFiles(project.dir);
  const routes: FoundRoute[] = [];
  const parseErrors: ScanResult["parseErrors"] = [];
  const mountPrefixes = new Set<string>();
  const contracts: ContractHints = { schemas: {}, responseStatuses: {}, warnings: [], authLikeNames: [] };

  for (const sourceFile of files) {
    const parsed = await parseSource(sourceFile.absolutePath, sourceFile.relativePath);
    if (parsed.error) {
      parseErrors.push({ file: parsed.file, ...parsed.error });
    } else {
      const fileRoutes = extractLiteralRoutes(parsed);
      routes.push(...fileRoutes);
      for (const prefix of extractMountPrefixes(parsed)) mountPrefixes.add(prefix);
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

  return {
    project: path.basename(project.dir),
    expressVersion: project.expressVersion,
    filesScanned: files.length,
    routes,
    parseErrors,
    mountPrefixes: [...mountPrefixes].sort(),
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
  if (overrides.info) {
    spec.info = { ...spec.info, ...overrides.info };
  }
  if (overrides.components?.schemas) {
    spec.components ??= {};
    spec.components.schemas = overrides.components.schemas;
  }
  for (const [key, operationOverride] of Object.entries(overrides.operations ?? {})) {
    const separator = key.indexOf(" ");
    if (separator < 1) continue;
    const method = key.slice(0, separator).toLowerCase();
    const routePath = key.slice(separator + 1);
    if (!spec.paths[routePath]?.[method]) continue;
    spec.paths[routePath]![method] = {
      ...spec.paths[routePath]![method],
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
    zip.outputStream.pipe(createWriteStream(zipFile));
    zip.outputStream.on("end", resolve);
    zip.outputStream.on("error", reject);
    zip.end();
  });
}

async function validateSpec(spec: unknown): Promise<{ valid: boolean; errors?: unknown }> {
  const validator = new Validator();
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    return { valid: false, errors: "OpenAPI document must be a JSON object." };
  }
  return await validator.validate(spec as Record<string, unknown>);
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
      "no-zip": { type: "boolean" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean" },
    },
    allowPositionals: false,
  });
}

async function preview(outputDir: string): Promise<number> {
  const root = path.resolve(outputDir);
  const info = await stat(root);
  if (!info.isDirectory()) throw new Error("The output folder does not exist.");

  const server = createServer(async (request, response) => {
    if (!["localhost", "127.0.0.1"].includes((request.headers.host ?? "").split(":")[0] ?? "")) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }
    const requestPath = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const relative = requestPath === "/" ? "index.html" : decodeURIComponent(requestPath).replace(/^\/+/, "");
    const absolute = path.resolve(root, relative);
    if (absolute !== root && !absolute.startsWith(root + path.sep)) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }
    try {
      const content = await readFile(absolute);
      const extension = path.extname(absolute).toLowerCase();
      const contentType = extension === ".html" ? "text/html"
        : extension === ".js" ? "text/javascript"
          : extension === ".json" ? "application/json"
            : "application/octet-stream";
      response.writeHead(200, { "Content-Type": `${contentType}; charset=utf-8` });
      response.end(content);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });

  await new Promise<void>((resolve) => server.listen(4173, "127.0.0.1", resolve));
  console.log("Preview: http://127.0.0.1:4173");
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
    return await preview(values.out ?? "expressflow-docs");
  }

  const result = await scan(values.project);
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
  let spec = routesToOpenApi(
    result.routes,
    config?.project?.title || `${result.project} API`,
    config?.project?.version || "1.0.0",
  );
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
  const fixList = result.routes.length === 0
    ? "# Fix list\n\nNo routes were found. Check the entry file and route patterns.\n"
    : "# Fix list\n\nUse `expressflow.overrides.json` to document missing contracts. AI-written entries must be checked by a person.\n";
  const exported = await exportGenerated({
    directory: outputDir,
    spec,
    markdown: renderRoutesMarkdown(spec),
    fixList,
    reportJson: JSON.stringify({
      state: result.parseErrors.length ? "BLOCKED" : "READY WITH REVIEW NOTES",
      routesFound: result.routes.length,
      routes: result.routes,
      parseErrors: result.parseErrors,
    }, null, 2) + "\n",
  });
  for (const warning of exported.warnings) console.warn(`Warning: ${warning}`);

  if (!values["no-zip"] && config?.output?.zip !== false) {
    await createZip(outputDir, `${outputDir}.zip`, exported.generatedFiles);
  }

  console.log(`Created: ${path.relative(project.dir, outputDir)}/`);
  console.log(`State: READY WITH REVIEW NOTES`);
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
