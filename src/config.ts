import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export interface ExpressFlowConfig {
  project?: { title?: string; version?: string; description?: string };
  api?: { baseUrl?: string };
  output?: { directory?: string; zip?: boolean };
}

export interface ExpressFlowOverrides {
  info?: Partial<{ title: string; version: string; description: string }>;
  operations?: Record<string, Record<string, unknown>>;
  components?: { schemas?: Record<string, unknown> };
}

export function normalizeApiBaseUrl(value: string): string {
  if (typeof value !== "string") {
    throw new Error("api.baseUrl must be a string.");
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("api.baseUrl must be an absolute HTTP or HTTPS URL, such as http://localhost:3000/api.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("api.baseUrl must use HTTP or HTTPS.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("api.baseUrl must not include credentials, a query string, or a fragment; use request headers for authentication.");
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

export async function readJsonFile<T>(file: string): Promise<T> {
  const text = await readFile(file, "utf8");
  return JSON.parse(text) as T;
}

export async function initConfig(projectDir: string): Promise<void> {
  const configPath = path.join(projectDir, "expressflow.config.json");
  const overridesPath = path.join(projectDir, "expressflow.overrides.json");

  await writeIfMissing(configPath, JSON.stringify({
    project: { title: "", version: "1.0.0", description: "" },
    api: { baseUrl: "" },
    output: { directory: "expressflow-docs", zip: true },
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
