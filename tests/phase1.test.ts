import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { collectSourceFiles } from "../src/project/walker.js";
import { parseSource } from "../src/parser.js";
import { parse } from "@babel/parser";
import { extractLiteralRoutes } from "../src/express/routes.js";
import { convertExpressPath, joinPaths } from "../src/express/paths.js";
import { routesToOpenApi } from "../src/openapi.js";
import { renderOfflineHtml } from "../src/renderer.js";
import { initConfig, normalizeApiBaseUrl } from "../src/config.js";

const temporaryDirs: string[] = [];

afterEach(async () => {
  while (temporaryDirs.length > 0) {
    const dir = temporaryDirs.pop();
    if (dir) await import("node:fs/promises").then((fs) => fs.rm(dir, { recursive: true, force: true }));
  }
});

describe("Phase 1 scan", () => {
  it("finds literal Express routes without executing source", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "expressflow-fixture-"));
    temporaryDirs.push(dir);
    await mkdir(path.join(dir, "src"));
    await writeFile(path.join(dir, "src", "routes.js"), [
      "const express = require('express');",
      "const app = express();",
      "app.get('/users/:id', handler);",
      "app.post('/users', handler);",
      "app.route('/teams').get(handler).post(handler);",
      "require('./hostile');",
    ].join("\n"));
    await writeFile(path.join(dir, "src", "hostile.js"), "throw new Error('must never execute');");

    const files = await collectSourceFiles(dir);
    const parsed = await Promise.all(files.map((file) => parseSource(file.absolutePath, file.relativePath)));
    const routes = parsed.flatMap(extractLiteralRoutes);

    expect(routes.map((route) => `${route.method} ${route.path}`)).toEqual([
      "GET /users/:id",
      "POST /users",
      "GET /teams",
      "POST /teams",
    ]);
  });

  it("reports parse errors with file and line", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "expressflow-fixture-"));
    temporaryDirs.push(dir);
    await writeFile(path.join(dir, "broken.ts"), "const broken = ");

    const files = await collectSourceFiles(dir);
    const parsed = await parseSource(files[0]!.absolutePath, files[0]!.relativePath);

    expect(parsed.error).not.toBeNull();
    expect(parsed.error?.line).toBe(1);
  });

  it("does not scan node_modules or files over 2 MB", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "expressflow-fixture-"));
    temporaryDirs.push(dir);
    await mkdir(path.join(dir, "node_modules", "pkg"), { recursive: true });
    await writeFile(path.join(dir, "node_modules", "pkg", "index.js"), "app.get('/hidden', handler);");
    await writeFile(path.join(dir, "large.js"), " ".repeat(2 * 1024 * 1024 + 1));

    const files = await collectSourceFiles(dir);
    expect(files).toEqual([]);
  });
});

describe("Express route declaration recognition", () => {
  it("does not mistake request.get() for an Express route", () => {
    const parsed = {
      file: "src/routes.js",
      ast: parse(`
        function readOrigin(req) {
          req.get("Origin");
        }
        app.get("/health", readOrigin);
      `),
      error: null,
    };

    expect(extractLiteralRoutes(parsed).map((route) => `${route.method} ${route.path}`))
      .toEqual(["GET /health"]);
  });

  it("expands literal path arrays into individual route declarations", () => {
    const parsed = {
      file: "src/routes.js",
      ast: parse(`app.get(["/health", "/ready"], handler);`),
      error: null,
    };

    expect(extractLiteralRoutes(parsed).map((route) => `${route.method} ${route.path}`))
      .toEqual(["GET /health", "GET /ready"]);
  });
});

describe("Project configuration", () => {
  it("creates only supported settings and preserves existing files", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "expressflow-config-"));
    temporaryDirs.push(dir);

    await initConfig(dir);

    const configPath = path.join(dir, "expressflow.config.json");
    const overridesPath = path.join(dir, "expressflow.overrides.json");
    expect(JSON.parse(await readFile(configPath, "utf8"))).toEqual({
      project: { title: "", version: "1.0.0", description: "" },
      api: { baseUrl: "" },
      output: { directory: "expressflow-docs", zip: true },
    });
    expect(JSON.parse(await readFile(overridesPath, "utf8"))).toEqual({
      operations: {},
      components: { schemas: {} },
    });

    await writeFile(configPath, JSON.stringify({ project: { title: "Keep me" } }));
    await initConfig(dir);
    expect(JSON.parse(await readFile(configPath, "utf8"))).toEqual({
      project: { title: "Keep me" },
    });
  });

  it("normalizes safe HTTP API base URLs and rejects embedded credentials", () => {
    expect(normalizeApiBaseUrl(" https://api.example.test/v1/ "))
      .toBe("https://api.example.test/v1");
    expect(() => normalizeApiBaseUrl("ftp://api.example.test")).toThrow("HTTP or HTTPS");
    expect(() => normalizeApiBaseUrl("https://user:pass@api.example.test")).toThrow("credentials");
    expect(() => normalizeApiBaseUrl("https://api.example.test?token=secret")).toThrow("query string");
  });
});

describe("Phase 2 and 3 foundations", () => {
  it("converts Express parameters and joins mount prefixes", () => {
    expect(convertExpressPath("/users/:id", 4).openApiPaths).toEqual(["/users/{id}"]);
    expect(convertExpressPath("/users/:id?", 4).openApiPaths).toEqual(["/users", "/users/{id}"]);
    expect(joinPaths("/admin", "/users")).toBe("/admin/users");
  });

  it("creates stable OpenAPI 3.1 operations", () => {
    const spec = routesToOpenApi([{
      method: "GET",
      path: "/users/:id",
      file: "src/routes.js",
      line: 4,
      column: 1,
    }]);
    expect(spec.openapi).toBe("3.1.2");
    expect(spec.paths["/users/{id}"]?.get).toBeTruthy();
  });
});

describe("Todo API request and response documentation", () => {
  it("extracts route-specific body clues and explicit response statuses", async () => {
    const fixture = path.resolve("tests/fixtures/todo-api/server.js");
    const parsed = await parseSource(fixture, "server.js");
    const routes = extractLiteralRoutes(parsed);
    const byOperation = new Map(routes.map((route) => [`${route.method} ${route.path}`, route]));

    expect(routes).toHaveLength(5);
    expect(byOperation.get("POST /todos")?.requestBody).toMatchObject({
      evidence: "clue",
      contentType: "application/json",
      schema: {
        type: "object",
        properties: { title: {} },
      },
    });
    expect(byOperation.get("POST /todos")?.responses?.map((response) => response.status)).toEqual(["201"]);
    expect(byOperation.get("GET /todos/:id")?.responses?.map((response) => response.status)).toEqual(["404", "200"]);
    expect(byOperation.get("DELETE /todos/:id")?.responses?.map((response) => response.status)).toEqual(["404", "204"]);
  });

  it("writes usable operation summaries and route-specific responses to OpenAPI", async () => {
    const fixture = path.resolve("tests/fixtures/todo-api/server.js");
    const parsed = await parseSource(fixture, "server.js");
    const spec = routesToOpenApi(extractLiteralRoutes(parsed), "todo-api API");
    const post = spec.paths["/todos"]?.post as Record<string, unknown>;
    const deleteOperation = spec.paths["/todos/{id}"]?.delete as Record<string, unknown>;
    const getById = spec.paths["/todos/{id}"]?.get as Record<string, unknown>;
    const pathParameters = getById.parameters as Array<{ name: string; schema: { type: string } }>;

    expect(post.summary).toBe("Create todo");
    expect(post.requestBody).toBeTruthy();
    expect(post.responses).toHaveProperty("201");
    expect(post.responses).not.toHaveProperty("404");
    expect(deleteOperation.responses).toHaveProperty("204");
    expect(pathParameters.find((parameter) => parameter.name === "id")?.schema.type).toBe("integer");
    expect(JSON.stringify(spec)).not.toContain("server.js");
    expect((post.requestBody as { content: Record<string, { schema: { properties: Record<string, unknown> } }> })
      .content["application/json"]?.schema.properties).toHaveProperty("title");
    expect(((post.responses as Record<string, { content?: Record<string, { schema?: { properties?: Record<string, unknown> } }> }>)[
      "201"
    ]?.content?.["application/json"]?.schema?.properties)).toHaveProperty("id");
    const notFound = (getById.responses as Record<string, {
      content?: Record<string, { examples?: Record<string, { value?: unknown }> }>;
    }>)["404"];
    expect(notFound.content?.["application/json"]?.examples?.handler?.value).toEqual({
      error: "Todo nahi mila",
    });
  });

  it("renders readable sections instead of raw operation JSON", async () => {
    const fixture = path.resolve("tests/fixtures/todo-api/server.js");
    const parsed = await parseSource(fixture, "server.js");
    const spec = routesToOpenApi(extractLiteralRoutes(parsed), "todo-api API");
    spec.paths["/search"] = {
      get: {
        summary: "Search todos",
        parameters: [{
          name: "q",
          in: "query",
          required: true,
          schema: { type: "string" },
        }],
        responses: {},
      },
    };
    const html = renderOfflineHtml(spec);

    expect(html).toContain("Request body");
    expect(html).toContain("Path parameters");
    expect(html).toContain("Query parameters");
    expect(html).toContain("Responses");
    expect(html).toContain("Response shape preview");
    expect(html).toContain("curl -X");
    expect(html).toContain("JavaScript Fetch");
    expect(html).toContain("Axios");
    expect(html).toContain("Node.js (fetch)");
    expect(html).toContain("Python Requests");
    expect(html).toContain("Models / Schemas");
    expect(html).toContain("Edit documentation");
    expect(html).toContain("Download offline HTML");
    expect(html).toContain("Download OpenAPI JSON");
    expect(html).toContain("Download full Markdown");
    expect(html).toContain("Restore original generated version");
    expect(html).toContain("Export edits for regeneration");
    expect(html).toContain("Share offline HTML file");
    expect(html).toContain("Try request");
    expect(html).toContain("localStorage");
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    expect(scripts).toHaveLength(1);
    expect(() => parse(scripts[0]![1]!, { sourceType: "script" })).not.toThrow();
    expect(html).not.toContain('"x-expressflow-source"');
    expect(html).not.toContain("server.js");
  });
});

describe("Contract inference, OpenAPI quality, and Express 5 paths", () => {
  it("extracts queryParams, infers text/plain for res.send strings, fixes typeof, and ignores non-res receivers", () => {
    const parsed = {
      file: "src/routes.js",
      ast: parse(`
        app.get("/items", (req, res) => {
          const page = Number(req.query.page);
          const { search } = req.query;
          socket.send("ignored");
          res.status(200).send("ok");
        });
        app.get("/type", (req, res) => {
          res.status(200).json({ kind: typeof req.query.x });
        });
      `),
      error: null,
    };
    const routes = extractLiteralRoutes(parsed);
    const items = routes.find((r) => r.path === "/items");
    const typeRoute = routes.find((r) => r.path === "/type");

    expect(items?.queryParams?.map((q) => [q.name, q.schema.type])).toEqual([
      ["page", "integer"],
      ["search", "string"],
    ]);
    expect(items?.responses).toHaveLength(1);
    expect(items?.responses?.[0]).toMatchObject({
      status: "200",
      contentType: "text/plain",
      example: "ok",
    });
    expect(typeRoute?.responses?.[0]?.schema).toMatchObject({
      type: "object",
      properties: { kind: { type: "string" } },
    });
  });

  it("generates version-aware tags, accurate collection/item summaries, singularization, and unique camelCase operationIds", () => {
    const spec = routesToOpenApi([
      { method: "GET", path: "/api/v1/projects/:projectId/tasks", file: "a.js", line: 1, column: 1 },
      { method: "GET", path: "/api/v1/projects/:projectId/tasks/:taskId", file: "a.js", line: 2, column: 1 },
      { method: "GET", path: "/api/v1/status", file: "a.js", line: 3, column: 1 },
      { method: "POST", path: "/api/v1/status", file: "a.js", line: 4, column: 1 },
    ]);
    const listTasks = spec.paths["/api/v1/projects/{projectId}/tasks"]?.get as Record<string, unknown>;
    const getTask = spec.paths["/api/v1/projects/{projectId}/tasks/{taskId}"]?.get as Record<string, unknown>;
    const createStatus = spec.paths["/api/v1/status"]?.post as Record<string, unknown>;

    expect(listTasks.tags).toEqual(["Projects"]);
    expect(listTasks.summary).toBe("List tasks");
    expect(getTask.summary).toBe("Get task by ID");
    expect(createStatus.summary).toBe("Create status");
    expect(listTasks.operationId).not.toBe(getTask.operationId);
    expect(listTasks.operationId).toBe("getProjectsProjectidTasks");
  });

  it("preserves inferred requestBody evidence and emits actionable unresolved response hints", () => {
    const spec = routesToOpenApi([
      {
        method: "POST",
        path: "/api/v1/records",
        file: "a.js",
        line: 1,
        column: 1,
        requestBody: {
          evidence: "inferred",
          contentType: "application/json",
          fields: ["name"],
          required: true,
          schema: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
        },
        responses: [],
      },
    ]);
    const op = spec.paths["/api/v1/records"]?.post as {
      requestBody: Record<string, unknown>;
      responses: { default: Record<string, unknown> };
    };
    expect(op.requestBody["x-expressflow-evidence"]).toBe("inferred");
    expect(op.responses.default["x-expressflow-reason"]).toBeTruthy();
    expect(op.responses.default["x-expressflow-suggestion"]).toBeTruthy();

    const html = renderOfflineHtml(spec);
    expect(html).toContain("Missing response");
    expect(html).toContain("Auto-detected");
    expect(html).toContain("ef-field-");
    expect(html).toContain("/__expressflow-proxy");
  });

  it("converts multiple Express 5 optional path segments and Express 4 mid-path optionals", () => {
    expect(convertExpressPath("/articles{/:year}{/:month}", 5).openApiPaths).toEqual([
      "/articles",
      "/articles/{month}",
      "/articles/{year}",
      "/articles/{year}/{month}",
    ]);
    expect(convertExpressPath("/teams/:teamId?/members", 4).openApiPaths).toEqual([
      "/teams/members",
      "/teams/{teamId}/members",
    ]);
  });
});
