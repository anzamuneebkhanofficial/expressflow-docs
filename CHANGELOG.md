# Changelog

## 0.2.3 - 2026-12-29

- Added middleware `req.*` field typing (for example, `req.id = randomUUID()` → `string` with `format: "uuid"`) and global 4-argument Express error-handler extraction (`components.schemas.ErrorResponse` attached to `4xx`/`5xx` responses).
- Preserved partial literal response examples when sibling properties are dynamic, and fixed `success` sample values (`true` on `2xx`, `false` on `4xx`/`5xx`).
- Added request content-type detection for `express.urlencoded()` (`application/x-www-form-urlencoded`), `multer` (`multipart/form-data`), and `application/xml`.
- Upgraded Editable Mode with global Base URL, `+ Add endpoint`, `Delete endpoint`, tag/parameters/content-type/schema editing, `+ Add status code`, visible `Saved in this browser` / `Unsaved changes` badge, and full `servers`/`components` override export & merge.
- Added Swagger-inspired Content-Type selector dropdown, `Schema` / `Example` toggle, lock badge (`🔒 Auth`) on protected endpoints, and collapsible `Models / Schemas` panel.
- Upgraded code examples to 5 languages (`cURL`, `JavaScript Fetch`, `Axios`, `Node.js (fetch)`, `Python Requests`) with `Copy` buttons, live `Will call:` URL preview in `Try request`, top auto-generation notice, `<thead>` on Parameters table, and 10-step plain-English **How to use this documentation** guide.

## 0.2.2 - 2026-12-29

- Removed unused `tinyglobby` dependency (`0` audit vulnerabilities).
- Wired `oxc-resolver` and `get-tsconfig` into static route resolution to support TypeScript `paths` aliases (for example, `@/routes/...`) when configured in `tsconfig.json`.
- Resolved methods on `module.exports = serviceObject` default exports and traced multi-hop service/repository error throws (for example, `404` on item endpoints).
- Emitted `EF207` warnings when a mounted child router reads a parent `:param` without `{ mergeParams: true }`.
- Detected common authentication middleware (`authenticate`, `requireAuth`, `verifyToken`, `protect`, `requireRole`, etc.) and emitted OpenAPI `components.securitySchemes.bearerAuth`, `security`, and inferred `401` responses.
- Live-synced the global **API base URL** and **Authorize header** inputs to all rendered `cURL`, `JavaScript fetch`, and `Node.js` snippets.
- Eliminated repeated project-wide AST scans for `express.json()` and `O(n²)` array copies/conflict checks; added a 60-route nested-router scale test.

## 0.2.1 - 2026-12-29

- Added a loopback-only `POST /__expressflow-proxy` endpoint inside `preview` so local `Try request` calls avoid CORS errors without adding extra middleware to the API server.
- Read the documented API version from the target project's `package.json` when `expressflow.config.json` omits it, and display the `expressflow-docs` generator version separately.
- Replaced technical status labels with plain English (`Verified`, `Auto-detected`, `Partial details`, `Missing response`) and added a collapsible **How to use this documentation** guide.
- Added field-aware sample values for request and response previews (`email`, `password`, `token`, `id`, `name`, `title`, `url`, `phone`, `date-time`, `enum`, etc.).
- Added a global **API base URL** input synced live to all `Try request` forms.
- Added unique `id`, `name`, and `htmlFor` attributes to generated form fields for accessibility.
- Added 1-level service error tracing for `throw new *Error(statusCode, ...)` inside called helpers.

## Unreleased

- Resolved common static cross-file Express router mounts, including nested and
  repeated mounts, exported app factories, and extensionless imports with dotted
  filenames; expanded literal route path arrays.
- Added source-located diagnostics for unresolved dynamic paths, unreachable
  routers, router import aliases, and duplicate operations.
- Avoided treating request-level methods such as `req.get("Origin")` as routes.
- Passed the detected Express major version into route-path conversion and
  prevented conflicting parameterized routes from being silently collapsed.

## 0.1.4 - 2026-12-29

- Added contributor onboarding, a Code of Conduct, and GitHub issue and pull
  request templates.
- Replaced outdated security and support guidance and added links between the
  README, npm package, and project resources.
- Added a project preview and a brief invitation to star, share, and contribute.

## 0.1.3 - 2026-12-28

- Added the five-command Quick Start and documented the package's output, browser
  editing, exports, sharing, API server configuration, and CORS requirements.
- Added `api.baseUrl` configuration for OpenAPI servers, Try request forms, and
  generated request examples.
- Made browser and CLI Markdown exports include API information, parameters,
  request bodies, response details, and examples.
- Added request validation and clearer failure messages to Try request, and
  confirmation before discarding edits or restoring the generated version.

## 0.1.2

- Replaced the mobile-oriented README screenshots with five desktop captures and
  updated their labels and references for GitHub and npm documentation.

## 0.1.1

- Reworked the package README with a complete install, quick-start, CLI, configuration,
  output, troubleshooting, and contribution guide.
- Made generated starter configuration list only settings currently implemented.
- Clarified override paths and documented the current scanner limits.
- Made the scan banner report the installed package version instead of a fixed value.

## 0.1.0

- Added the Phase 1 static scan foundation.
- Added safe file walking and JavaScript/TypeScript parsing.
- Added literal route extraction and JSON CLI output.
