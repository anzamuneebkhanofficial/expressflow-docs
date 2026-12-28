import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { exportGenerated } from "../src/exporter.js";

const temporaryDirs: string[] = [];

async function newOutputDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "expressflow-export-"));
  temporaryDirs.push(dir);
  return path.join(dir, "docs");
}

afterEach(async () => {
  while (temporaryDirs.length > 0) {
    const dir = temporaryDirs.pop();
    if (dir) await import("node:fs/promises").then((fs) => fs.rm(dir, { recursive: true, force: true }));
  }
});

describe("generated output safety", () => {
  it("refuses a non-empty output folder without an ExpressFlow manifest", async () => {
    const directory = await newOutputDir();
    await mkdir(directory);
    await writeFile(path.join(directory, "keep.txt"), "user data");

    await expect(exportGenerated({
      directory,
      spec: { openapi: "3.1.2", info: { title: "Test", version: "1.0.0" }, paths: {} },
      markdown: "# Test",
      fixList: "# Fixes",
      reportJson: "{}",
    })).rejects.toThrow("no ExpressFlow manifest");

    await expect(readFile(path.join(directory, "keep.txt"), "utf8")).resolves.toBe("user data");
  });

  it("preserves unknown files and backs up edited generated files on rerun", async () => {
    const directory = await newOutputDir();
    const options = {
      directory,
      spec: { openapi: "3.1.2", info: { title: "Test", version: "1.0.0" }, paths: {} },
      markdown: "# Test",
      fixList: "# Fixes",
      reportJson: "{}",
    };
    await exportGenerated(options);
    await writeFile(path.join(directory, "notes.txt"), "user note");
    await writeFile(path.join(directory, "index.html"), "hand-edited page");

    const result = await exportGenerated(options);

    expect(result.warnings).toHaveLength(1);
    await expect(readFile(path.join(directory, "notes.txt"), "utf8")).resolves.toBe("user note");
    await expect(readFile(path.join(directory, ".expressflow-backup", "index.html"), "utf8"))
      .resolves.toBe("hand-edited page");
    await expect(readFile(path.join(directory, "index.html"), "utf8")).resolves.toContain("<!doctype html>");
  });
});
