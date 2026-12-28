import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { exportGenerated, renderRoutesMarkdown } from "../src/exporter.js";
import { renderApiMarkdown } from "../src/markdown.js";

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

describe("Markdown reference export", () => {
  it("includes server, parameters, request and response contracts, and examples", () => {
    const markdown = renderApiMarkdown({
      info: {
        title: "Todo API",
        version: "2.0.0",
        description: "Manage tasks.",
      },
      servers: [{ url: "https://api.example.test/v1" }],
      paths: {
        "/todos/{id}": {
          get: {
            summary: "Find a todo",
            parameters: [{
              in: "query",
              name: "includeDone",
              required: false,
              description: "Include completed tasks.",
              schema: { type: "boolean" },
            }],
            responses: {
              "200": {
                description: "Todo returned.",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: { title: { type: "string" } },
                    },
                    examples: {
                      found: { summary: "A matching todo", value: { title: "Write tests" } },
                    },
                  },
                },
              },
            },
          },
          patch: {
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: { type: "object" },
                  examples: { update: { value: { title: "Review PR" } } },
                },
              },
            },
            responses: { "204": { description: "Todo updated." } },
          },
        },
      },
    });

    expect(renderRoutesMarkdown({
      info: { title: "Todo API", version: "2.0.0" },
      paths: {},
    })).toContain("# Todo API");
    expect(markdown).toContain("# Todo API");
    expect(markdown).toContain("https://api.example.test/v1");
    expect(markdown).toContain("GET /todos/{id}");
    expect(markdown).toContain("includeDone");
    expect(markdown).toContain("Include completed tasks.");
    expect(markdown).toContain("Request body:** required");
    expect(markdown).toContain("Write tests");
    expect(markdown).toContain("Todo updated.");
  });
});
