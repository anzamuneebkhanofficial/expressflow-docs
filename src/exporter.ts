import { createHash, randomUUID } from "node:crypto";
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { renderOfflineHtml } from "./renderer.js";

export interface ExportOptions {
  directory: string;
  spec: unknown;
  markdown: string;
  fixList: string;
  reportJson: string;
}

export interface ExportResult {
  warnings: string[];
  generatedFiles: string[];
}

interface OutputManifest {
  version: 1;
  files: Record<string, string>;
  operations: string[];
}

const MANIFEST_NAME = ".expressflow-manifest.json";

export async function exportGenerated(options: ExportOptions): Promise<ExportResult> {
  const directory = path.resolve(options.directory);
  const files = new Map<string, string>([
    ["index.html", renderOfflineHtml(options.spec)],
    ["assets/spec.js", `window.EXPRESSFLOW_SPEC = ${JSON.stringify(options.spec, null, 2)};\n`],
    ["openapi.json", `${JSON.stringify(options.spec, null, 2)}\n`],
    ["openapi.yaml", YAML.stringify(options.spec)],
    ["routes.md", options.markdown],
    ["fix-list.md", options.fixList],
    ["report.json", options.reportJson],
    ["README.txt", "Open index.html to use this offline API reference. Review all routes before sharing.\n"],
  ]);
  const warnings: string[] = [];
  const previous = await readExistingManifest(directory);
  const oldGeneratedPaths = new Set(Object.keys(previous?.files ?? {}));

  await mkdir(directory, { recursive: true });

  for (const [relativePath, contents] of files) {
    const target = safeOutputPath(directory, relativePath);
    await mkdir(path.dirname(target), { recursive: true });
    const existing = await existingRegularFile(target);
    if (existing) {
      if (!oldGeneratedPaths.has(relativePath)) {
        throw new Error(`Refusing to overwrite untracked output file "${relativePath}".`);
      }
      const currentHash = hash(await readFile(target));
      if (currentHash !== previous?.files[relativePath]) {
        const backupPath = await backupEditedFile(directory, relativePath, target);
        warnings.push(`Edited generated file backed up to ${path.relative(directory, backupPath).split(path.sep).join("/")}.`);
      }
    }
    await atomicWrite(target, contents);
  }

  const manifest: OutputManifest = {
    version: 1,
    files: Object.fromEntries([...files].map(([relativePath, contents]) => [
      relativePath,
      hash(Buffer.from(contents, "utf8")),
    ])),
    operations: operationKeys(options.spec),
  };
  await atomicWrite(
    path.join(directory, MANIFEST_NAME),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  return {
    warnings,
    generatedFiles: [...files.keys(), MANIFEST_NAME],
  };
}

async function readExistingManifest(directory: string): Promise<OutputManifest | null> {
  let directoryInfo;
  try {
    directoryInfo = await lstat(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  if (directoryInfo.isSymbolicLink() || !directoryInfo.isDirectory()) {
    throw new Error("Output path must be a real directory, not a file or symbolic link.");
  }

  const entries = await readdir(directory);
  if (entries.length === 0) return null;

  const manifestPath = path.join(directory, MANIFEST_NAME);
  let raw: string;
  try {
    raw = await readFile(manifestPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error("Output folder is not empty and has no ExpressFlow manifest; refusing to overwrite it.");
    }
    throw error;
  }

  const manifest = JSON.parse(raw) as Partial<OutputManifest>;
  if (
    manifest.version !== 1 ||
    !manifest.files ||
    typeof manifest.files !== "object" ||
    Array.isArray(manifest.files) ||
    !Array.isArray(manifest.operations)
  ) {
    throw new Error("Output folder has an invalid ExpressFlow manifest.");
  }
  for (const relativePath of Object.keys(manifest.files)) safeOutputPath(directory, relativePath);
  return manifest as OutputManifest;
}

function safeOutputPath(directory: string, relativePath: string): string {
  if (
    path.isAbsolute(relativePath) ||
    relativePath.split(/[\\/]/).some((part) => part === ".." || part === "") ||
    relativePath.includes(":")
  ) {
    throw new Error(`Unsafe path in output manifest: "${relativePath}".`);
  }
  const target = path.resolve(directory, relativePath);
  if (target !== directory && !target.startsWith(`${directory}${path.sep}`)) {
    throw new Error(`Output path escapes its folder: "${relativePath}".`);
  }
  return target;
}

async function existingRegularFile(file: string): Promise<boolean> {
  try {
    const info = await lstat(file);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new Error(`Refusing to replace non-file output "${file}".`);
    }
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function backupEditedFile(directory: string, relativePath: string, source: string): Promise<string> {
  const base = safeOutputPath(directory, path.posix.join(".expressflow-backup", relativePath));
  await mkdir(path.dirname(base), { recursive: true });
  let backup = base;
  let suffix = 1;
  while (true) {
    try {
      await lstat(backup);
      backup = `${base}.${suffix++}`;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      break;
    }
  }
  await copyFile(source, backup);
  return backup;
}

async function atomicWrite(file: string, contents: string): Promise<void> {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, contents, "utf8");
    await rename(temporary, file);
  } finally {
    try {
      await import("node:fs/promises").then((fs) => fs.rm(temporary, { force: true }));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

function hash(value: Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function operationKeys(spec: unknown): string[] {
  const document = spec as { paths?: Record<string, Record<string, unknown>> };
  return Object.entries(document.paths ?? {})
    .flatMap(([routePath, pathItem]) =>
      Object.keys(pathItem)
        .filter((method) => ["get", "post", "put", "patch", "delete", "options", "head"].includes(method))
        .map((method) => `${method.toUpperCase()} ${routePath}`),
    )
    .sort();
}

export function renderRoutesMarkdown(spec: unknown): string {
  const document = spec as {
    info?: { title?: string };
    paths?: Record<string, Record<string, unknown>>;
  };
  const lines = [`# ${document.info?.title ?? "API"}\n`];
  for (const [routePath, pathItem] of Object.entries(document.paths ?? {})) {
    lines.push(`## ${routePath}\n`);
    for (const [method, operation] of Object.entries(pathItem)) {
      if (!["get", "post", "put", "patch", "delete", "options", "head"].includes(method)) continue;
      const typed = operation as { summary?: string; description?: string };
      lines.push(`### ${method.toUpperCase()} ${typed.summary ?? routePath}\n`);
      if (typed.description) lines.push(`${typed.description}\n`);
    }
  }
  return lines.join("\n");
}
