import { readdir, stat } from "node:fs/promises";
import path from "node:path";

export interface SourceFile {
  absolutePath: string;
  relativePath: string;
}

const SKIPPED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  "test",
  "tests",
  "__tests__",
]);

export async function collectSourceFiles(projectDir: string): Promise<SourceFile[]> {
  const root = path.resolve(projectDir);
  const files: SourceFile[] = [];

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;

      const absolutePath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) await walk(absolutePath);
        continue;
      }

      if (!/\.(?:mjs|cjs|js|mts|cts|ts)$/.test(entry.name)) continue;
      const info = await stat(absolutePath);
      if (info.size > 2 * 1024 * 1024) continue;

      files.push({
        absolutePath,
        relativePath: path.relative(root, absolutePath).split(path.sep).join("/"),
      });
    }
  }

  await walk(root);
  return files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}
