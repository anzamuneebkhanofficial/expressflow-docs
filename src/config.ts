import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export interface ExpressFlowConfig {
  project?: { title?: string; version?: string; entry?: string[] };
  readiness?: { profile?: "standard" | "strict" | "partial" };
  output?: { directory?: string; zip?: boolean };
  servers?: string[];
  mounts?: Array<{ file: string; export: string; path: string }>;
  wrappers?: string[];
  validators?: unknown[];
  responseHelpers?: unknown[];
  security?: { schemes?: Record<string, unknown>; middleware?: Record<string, string[]> };
  suppress?: Array<{ code: string; reason: string }>;
}

export interface ExpressFlowOverrides {
  operations?: Record<string, Record<string, unknown>>;
  components?: { schemas?: Record<string, unknown> };
  manualRoutes?: Array<{ method: string; path: string; operation: Record<string, unknown> }>;
}

export async function readJsonFile<T>(file: string): Promise<T> {
  const text = await readFile(file, "utf8");
  return JSON.parse(text) as T;
}

export async function initConfig(projectDir: string): Promise<void> {
  const configPath = path.join(projectDir, "expressflow.config.json");
  const overridesPath = path.join(projectDir, "expressflow.overrides.json");

  await writeIfMissing(configPath, JSON.stringify({
    project: { title: "", version: "1.0.0", entry: [] },
    readiness: { profile: "standard" },
    output: { directory: "expressflow-docs", zip: true },
    servers: [],
    mounts: [],
    wrappers: [],
    validators: [],
    responseHelpers: [],
    security: { schemes: {}, middleware: {} },
    suppress: [],
  }, null, 2) + "\n");

  await writeIfMissing(overridesPath, JSON.stringify({
    operations: {},
    components: { schemas: {} },
  }, null, 2) + "\n");
}

async function writeIfMissing(file: string, content: string): Promise<void> {
  try {
    await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      await writeFile(file, content, "utf8");
    } else {
      throw error;
    }
  }
}
