import path from "node:path";
import { describe, expect, it } from "vitest";
import { discoverProjectRoutes } from "../src/express/project-routes.js";
import { routesToOpenApi } from "../src/openapi.js";

describe("static Express route graph", () => {
  it("resolves CommonJS mounts, nested routers, repeated mounts, and path arrays", async () => {
    const project = path.resolve("tests/fixtures/router-graph-cjs");
    const result = await discoverProjectRoutes(project);

    expect(result.routes.map((route) => `${route.method} ${route.path}`).sort()).toEqual([
      "GET /api/v1/projects",
      "GET /api/v1/projects/:projectId",
      "GET /api/v1/projects/:projectId/tasks/:taskId",
      "GET /health",
      "GET /internal/projects",
      "GET /internal/projects/:projectId",
      "GET /internal/projects/:projectId/tasks/:taskId",
      "GET /ready",
      "PATCH /api/v1/projects/:projectId",
      "PATCH /internal/projects/:projectId",
    ]);

    expect(result.routes).toHaveLength(10);
    expect(result.routes.some((route) => route.path.includes("Origin"))).toBe(false);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: "EF202",
        severity: "warning",
        file: "projects.cjs",
        message: expect.stringContaining("Cannot resolve the GET route path statically"),
      }),
    ]);

    const openApi = routesToOpenApi(result.routes, "Test API", "1.0.0", 4, result.diagnostics);
    const operations = Object.entries(openApi.paths).flatMap(([routePath, pathItem]) =>
      Object.keys(pathItem).map((method) => `${method.toUpperCase()} ${routePath}`),
    ).sort();
    expect(operations).toEqual([
      "GET /api/v1/projects",
      "GET /api/v1/projects/:projectId",
      "GET /api/v1/projects/:projectId/tasks/:taskId",
      "GET /health",
      "GET /internal/projects",
      "GET /internal/projects/:projectId",
      "GET /internal/projects/:projectId/tasks/:taskId",
      "GET /ready",
      "PATCH /api/v1/projects/:projectId",
      "PATCH /internal/projects/:projectId",
    ].map((operation) => operation.replace(/:([A-Za-z0-9_]+)/g, "{$1}")).sort());
  });

  it("resolves CommonJS app factories and routers imported from nested files", async () => {
    const project = path.resolve("tests/fixtures/router-graph-commonjs-factory");
    const result = await discoverProjectRoutes(project);

    expect(result.routes.map((route) => `${route.method} ${route.path}`).sort()).toEqual([
      "GET /api/v1",
      "GET /api/v1/health/live",
      "GET /api/v1/health/ready",
    ]);
    expect(result.diagnostics).toEqual([]);
  });

  it("resolves ESM default and named router exports", async () => {
    const project = path.resolve("tests/fixtures/router-graph-esm");
    const result = await discoverProjectRoutes(project);

    expect(result.routes.map((route) => `${route.method} ${route.path}`)).toEqual([
      "GET /api/v2/users/:userId",
    ]);
    expect(result.diagnostics).toEqual([]);
  });

  it("resolves extensionless TypeScript imports without loading the app", async () => {
    const project = path.resolve("tests/fixtures/router-graph-typescript");
    const result = await discoverProjectRoutes(project);

    expect(result.routes.map((route) => `${route.method} ${route.path}`)).toEqual([
      "GET /api/v1/accounts/:accountId",
    ]);
    expect(result.diagnostics).toEqual([]);
  });

  it("reports route templates that collapse to the same OpenAPI operation", async () => {
    const project = path.resolve("tests/fixtures/router-graph-conflict");
    const result = await discoverProjectRoutes(project);
    const openApi = routesToOpenApi(result.routes, "Test API", "1.0.0", 4, result.diagnostics);

    expect(result.routes).toHaveLength(2);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        code: "EF204",
        severity: "error",
        message: expect.stringContaining("GET /api/projects/:id"),
      }),
    ]);
    expect(Object.keys(openApi.paths)).toHaveLength(1);
  });

  it("reports unresolved router aliases instead of silently omitting their routes", async () => {
    const project = path.resolve("tests/fixtures/router-graph-unresolved-alias");
    const result = await discoverProjectRoutes(project);

    expect(result.routes).toEqual([]);
    expect(result.diagnostics.map((diagnostic) => diagnostic.code).sort()).toEqual([
      "EF203",
      "EF205",
    ]);
    expect(result.diagnostics.find((diagnostic) => diagnostic.code === "EF205")?.message)
      .toContain('imported from "@/routes/projects"');
  });

  it("extracts contracts from imported controllers, wrappers, validators, and response helpers", async () => {
    const project = path.resolve("tests/fixtures/contracts-imported-handlers");
    const result = await discoverProjectRoutes(project);
    const create = result.routes.find((route) => route.method === "POST");
    const getById = result.routes.find((route) =>
      route.method === "GET" && route.path.endsWith(":recordId"));
    const remove = result.routes.find((route) => route.method === "DELETE");

    expect(create?.requestBody).toMatchObject({
      evidence: "inferred",
      contentType: "application/json",
      required: true,
      schema: {
        type: "object",
        required: ["enabled", "name"],
        properties: {
          enabled: { type: "boolean" },
          name: { type: "string" },
        },
      },
    });
    expect(create?.responses).toEqual([
      expect.objectContaining({
        status: "201",
        schema: expect.objectContaining({
          type: "object",
          properties: expect.objectContaining({
            success: { type: "boolean" },
            data: expect.objectContaining({ type: "object" }),
          }),
        }),
      }),
    ]);
    expect(getById?.responses?.[0]?.schema).toMatchObject({
      properties: {
        success: { type: "boolean" },
        data: {
          properties: {
            id: { type: "integer" },
            name: { type: "string" },
            enabled: { type: "boolean" },
          },
        },
      },
    });
    expect(getById?.responses?.[0]?.example).toEqual({
      success: true,
      data: {
        name: "Literal record",
        enabled: true,
      },
    });
    expect(remove?.responses?.[0]).toMatchObject({ status: "204" });
    expect(remove?.responses?.[0]).not.toHaveProperty("schema");
  });

  it("resolves TypeScript path aliases when tsconfig.json defines paths", async () => {
    const project = path.resolve("tests/fixtures/router-graph-ts-alias");
    const result = await discoverProjectRoutes(project);

    expect(result.routes.map((route) => `${route.method} ${route.path}`).sort()).toEqual([
      "GET /api/v1/projects",
      "POST /api/v1/projects",
    ]);
    expect(result.diagnostics).toEqual([]);
  });

  it("emits EF207 when a child router reads a parent param without mergeParams: true", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "expressflow-ef207-"));
    try {
      await fs.writeFile(path.join(dir, "app.js"), [
        'const express = require("express");',
        'const child = require("./child");',
        "const app = express();",
        'app.use("/projects/:projectId/tasks", child);',
        "module.exports = app;",
      ].join("\n"));
      await fs.writeFile(path.join(dir, "child.js"), [
        'const express = require("express");',
        "const router = express.Router();",
        'router.get("/", (req, res) => {',
        "  const id = Number(req.params.projectId);",
        "  res.json({ id });",
        "});",
        "module.exports = router;",
      ].join("\n"));

      const result = await discoverProjectRoutes(dir);
      expect(result.diagnostics).toEqual([
        expect.objectContaining({
          code: "EF207",
          severity: "warning",
          message: expect.stringContaining("mergeParams: true"),
        }),
      ]);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("detects auth middleware and emits OpenAPI bearerAuth and 401", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "expressflow-auth-"));
    try {
      await fs.writeFile(path.join(dir, "app.js"), [
        'const express = require("express");',
        "const app = express();",
        "function authenticate(_req, _res, next) { next(); }",
        'app.get("/public", (_req, res) => res.json({ ok: true }));',
        'app.get("/private", authenticate, (_req, res) => res.json({ secret: true }));',
        "module.exports = app;",
      ].join("\n"));

      const result = await discoverProjectRoutes(dir);
      const spec = routesToOpenApi(result.routes, "Auth API", "1.0.0", 4, result.diagnostics);
      const pub = spec.paths["/public"]?.get as Record<string, unknown>;
      const priv = spec.paths["/private"]?.get as Record<string, unknown>;

      expect(pub.security).toBeUndefined();
      expect(priv.security).toEqual([{ bearerAuth: [] }]);
      expect(priv.responses).toHaveProperty("401");
      expect((spec.components.securitySchemes as Record<string, unknown>)?.bearerAuth).toBeTruthy();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("scales cleanly to 60+ routes across nested routers", async () => {
    const fs = await import("node:fs/promises");
    const os = await import("node:os");
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "expressflow-scale-"));
    try {
      const resources = ["users", "products", "orders", "carts", "payments", "reviews", "coupons", "categories", "shipping", "invoices", "wishlist", "notifications"];
      const appLines = ['const express = require("express");', "const app = express();", "app.use(express.json());"];
      for (const name of resources) {
        appLines.push(`const ${name}Router = require("./${name}.routes");`);
        appLines.push(`app.use("/api/v1/${name}", ${name}Router);`);
        await fs.writeFile(path.join(dir, `${name}.routes.js`), [
          'const express = require("express");',
          "const router = express.Router();",
          'router.get("/", (_req, res) => res.json([]));',
          'router.post("/", (_req, res) => res.status(201).json({ id: 1 }));',
          'router.get("/:id", (_req, res) => res.json({ id: 1 }));',
          'router.patch("/:id", (_req, res) => res.json({ id: 1 }));',
          'router.delete("/:id", (_req, res) => res.sendStatus(204));',
          "module.exports = router;",
        ].join("\n"));
      }
      appLines.push("module.exports = app;");
      await fs.writeFile(path.join(dir, "app.js"), appLines.join("\n"));

      const result = await discoverProjectRoutes(dir);
      expect(result.routes).toHaveLength(60);
      expect(result.diagnostics).toEqual([]);
      const spec = routesToOpenApi(result.routes, "Ecommerce API", "1.0.0", 4, result.diagnostics);
      const opCount = Object.values(spec.paths).reduce((sum, item) => sum + Object.keys(item).length, 0);
      expect(opCount).toBe(60);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
