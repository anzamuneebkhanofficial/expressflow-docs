import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import ignore from "ignore";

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
  "expressflow-docs",
]);

async function loadGitignore(root: string): Promise<ReturnType<typeof ignore> | null> {
  try {
    const content = await readFile(path.join(root, ".gitignore"), "utf8");
    const matcher = ignore();
    matcher.add(content);
    return matcher;
  } catch {
    return null;
  }
}

export async function collectSourceFiles(
  projectDir: string,
  extraIgnoredDirs: string[] = [],
): Promise<SourceFile[]> {
  const root = path.resolve(projectDir);
  const files: SourceFile[] = [];
  const ignoredDirs = new Set([...SKIPPED_DIRS, ...extraIgnoredDirs.map((dir) => path.basename(dir))]);
  const gitignore = await loadGitignore(root);

  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;

      const absolutePath = path.join(dir, entry.name);
      const relativePath = path.relative(root, absolutePath).split(path.sep).join("/");
      if (gitignore && gitignore.ignores(entry.isDirectory() ? `${relativePath}/` : relativePath)) {
        continue;
      }
      if (entry.isDirectory()) {
        if (!ignoredDirs.has(entry.name)) await walk(absolutePath);
        continue;
      }

      if (!/\.(?:mjs|cjs|js|mts|cts|ts)$/.test(entry.name)) continue;
      const info = await stat(absolutePath);
      if (info.size > 2 * 1024 * 1024) continue;

      files.push({
        absolutePath,
        relativePath,
      });
    }
  }

  await walk(root);
  return files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}
