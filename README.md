# ExpressFlow Docs

[![npm version](https://img.shields.io/npm/v/expressflow-docs)](https://www.npmjs.com/package/expressflow-docs)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.18%2B%20%7C%2024.11%2B%20%7C%2026%2B-339933)](https://nodejs.org/)

Generate a browsable API reference, OpenAPI files, Markdown, and a review report
from an Express project's JavaScript or TypeScript route source—without starting
the application.

ExpressFlow Docs is an **early preview**. It discovers supported route declarations
and infers some handler details; it is not a complete contract extractor. Always
review the generated report and compare every route and contract with your real API
before relying on or sharing the result. It scans Express/Node.js projects, not
Ruby on Rails applications.

[Install from npm](https://www.npmjs.com/package/expressflow-docs) ·
[Source and issue tracker](https://github.com/anzamuneebkhanofficial/expressflow-docs)

## Table of contents

- [What it does](#what-it-does)
- [Requirements](#requirements)
- [Install and generate](#install-and-generate)
- [Try it with a route](#try-it-with-a-route)
- [Generated files](#generated-files)
- [Commands](#commands)
- [Configuration](#configuration)
- [Add or correct API details](#add-or-correct-api-details)
- [Review, edit, and share the reference](#review-edit-and-share-the-reference)
- [How scanning works and its limits](#how-scanning-works-and-its-limits)
- [Troubleshooting](#troubleshooting)
- [Screenshots](#screenshots)
- [Development and contributing](#development-and-contributing)
- [License](#license)

## What it does

- Finds supported literal Express route declarations in JavaScript and TypeScript.
- Builds an OpenAPI 3.1 document and validates it before writing output.
- Creates a searchable, responsive API reference that works offline.
- Exports OpenAPI JSON and YAML, Markdown, a JSON review report, and an optional ZIP.
- Lets you add verified descriptions and schemas with an overrides file.
- Lets you inspect and try requests in the browser, then edit and download documentation.

The scanner reads source files as text and parses their syntax. It does **not** start
your server, execute project code, or upload source files to a service.

## Requirements

- Node.js `^22.18.0`, `^24.11.0`, or `>=26.0.0`.
- An Express project containing JavaScript or TypeScript source.
- Run commands from the project root (the directory with your `package.json`), or
  pass that directory with `--project`.

No ExpressFlow configuration is required for a first scan.

## Install and generate

Install the CLI as a development dependency in the Express project you want to scan:

```sh
npm install --save-dev expressflow-docs
```

From that project's root, generate the documentation:

```sh
npx expressflow-docs
```

The command scans supported source files, validates the generated OpenAPI document,
and writes `expressflow-docs/` plus `expressflow-docs.zip`. It does not start your
API server. To browse the output locally, run:

```sh
npx expressflow-docs preview
```

Open the localhost URL printed in the terminal. Keep the command running while
using the preview; press **Ctrl+C** to stop it.

You can also run the scanner without adding it to a project's dependencies:

```sh
npx --yes expressflow-docs@latest --project "C:\work\my-api"
```

## Try it with a route

For example, a project may contain:

```js
app.get("/todos", (_req, res) => {
  res.status(200).json([{ id: 1, title: "Write API docs", completed: false }]);
});

app.get("/todos/:id", (req, res) => {
  res.status(200).json({ id: Number(req.params.id), title: "Example", completed: false });
});
```

Scan first to see the literal routes the tool recognizes:

```sh
npx expressflow-docs scan
```

Then generate the reference:

```sh
npx expressflow-docs
```

The OpenAPI paths use `{id}` (for example, `/todos/{id}`), even though Express
source uses `:id`. The scanner may infer response statuses, shapes, or request-body
fields from supported handler code; treat those as review clues, not guaranteed
contracts.

## Generated files

By default, the output is:

```text
expressflow-docs/
  index.html                    # searchable, offline API reference
  assets/spec.js
  openapi.json
  openapi.yaml
  routes.md
  fix-list.md                   # reminders for details needing human review
  report.json
  README.txt
  .expressflow-manifest.json    # tracks files created by the generator
expressflow-docs.zip
```

The HTML reference is self-contained; it does not depend on a CDN or remote fonts.
The ZIP is created unless `--no-zip` or `"zip": false` is set. ExpressFlow refuses
to overwrite a non-empty output folder that it does not recognize. If a generated
file was edited, it saves a backup before regenerating that file.

## Commands

| Command | Purpose |
| --- | --- |
| `npx expressflow-docs` | Generate documentation from the current project. |
| `npx expressflow-docs scan` | List routes recognized by the scanner. |
| `npx expressflow-docs scan --json` | Print scan results as JSON. |
| `npx expressflow-docs init` | Create starter config and override files; existing files are left untouched. |
| `npx expressflow-docs validate` | Validate the generated `openapi.json`. Generate first. |
| `npx expressflow-docs preview` | Serve the output folder on `127.0.0.1:4173`. |
| `npx expressflow-docs --help` | Show CLI help. |
| `npx expressflow-docs --version` | Print the installed version. |

Both `expressflow-docs` and the shorter `expressflow` command are installed. For
example:

```sh
npx expressflow-docs scan --project "C:\work\my-api" --json
npx expressflow-docs --project "C:\work\my-api" --out "C:\temp\my-api-docs" --no-zip
npx expressflow-docs validate --project "C:\work\my-api" --out "C:\temp\my-api-docs"
npx expressflow-docs preview --out "C:\temp\my-api-docs"
```

Options:

- `--project <folder>` selects the project to scan. It is also used by `init` and
  `validate`.
- `--out <folder>` selects the generated output folder or the folder served by
  `preview`.
- `--no-zip` skips ZIP creation during generation.
- `--json` prints structured results when used with `scan`.

Use `--help` for the installed CLI's command summary. Replace sample paths with
paths on your machine.

## Configuration

Run `npx expressflow-docs init` to create `expressflow.config.json` and
`expressflow.overrides.json` in the project root. The command does not overwrite
either file if it already exists.

The currently supported `expressflow.config.json` settings are:

```json
{
  "project": {
    "title": "Todo API",
    "version": "1.0.0"
  },
  "output": {
    "directory": "expressflow-docs",
    "zip": true
  }
}
```

- `project.title` and `project.version` set the OpenAPI document's API information.
- `output.directory` sets the output folder; a relative path is resolved from the
  project root.
- `output.zip` controls whether generation also creates a ZIP archive. The
  `--no-zip` CLI option also skips it.
- The `--out` command-line option takes precedence over `output.directory`.

## Add or correct API details

Static analysis cannot know your business meaning. Use
`expressflow.overrides.json` to add reviewed operation descriptions or schemas:

```json
{
  "operations": {
    "GET /todos/{id}": {
      "summary": "Get a todo",
      "description": "Returns the todo with the requested ID."
    }
  },
  "components": {
    "schemas": {}
  }
}
```

Use the **OpenAPI path** with `{parameter}` braces in the operation key. For
example, Express `/todos/:id` becomes OpenAPI `/todos/{id}`. An override only applies
when the matching method and path were generated. Regenerate the docs to apply the
file, then review the resulting `openapi.json`.

## Review, edit, and share the reference

The generated reference can show detected methods and paths, inferred request and
response details, status codes, and example requests. It also provides:

- Search across documented endpoints.
- cURL, JavaScript Fetch, and Node.js request examples.
- **Try request** controls for sending a request to an API you choose.
- Browser editing for API information, endpoint descriptions, and examples.
- Downloads for offline HTML, OpenAPI JSON, Markdown, and the overrides JSON.
- Browser-native sharing where supported; otherwise, download a file and share it
  yourself.

Try request sends traffic from your browser to the API URL you enter. The API must
be reachable, and its CORS policy must allow the browser request. Browser edits are
saved in that browser only; they do not change your source files. Download the
updated files or copy reviewed changes into `expressflow.overrides.json` to keep
them with your project.

This package does not host your documentation or create public share links. Review
all generated and edited content for secrets or internal information before
sharing it.

## How scanning works and its limits

The scanner recursively reads `.js`, `.cjs`, `.mjs`, `.ts`, `.cts`, and `.mts`
files up to 2 MB, while skipping common dependency, build, coverage, and test
folders. It recognizes supported literal route declarations such as
`app.get("/users/:id", handler)` and `router.route("/users").get(handler)`.

It does not execute the app, middleware, config, scripts, or tests. Dynamic route
strings, complete multi-file router mounting and prefix resolution, comprehensive
authentication and middleware behavior, and exhaustive request/response contract
extraction are not supported. The scanner can miss routes or infer incomplete or
incorrect details, especially in complex applications. Check `report.json`,
`fix-list.md`, and every generated endpoint against your implementation and live
API before using the docs as a contract.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No routes found | Run `npx expressflow-docs scan`; make sure you are in the project root or pass `--project`, and use literal supported route paths. |
| A route is missing | Check whether it is built dynamically, declared in an unsupported pattern, or mounted through a multi-file router structure. |
| Parse error | Read the file and line printed by the scanner; fix the syntax or review whether that source file is needed in the scanned project. |
| OpenAPI validation fails | Read the reported validation details, correct the source or overrides, then generate and validate again. |
| Output folder is rejected | Choose a new folder with `--out`, or inspect the existing files before deciding what to keep. The tool will not silently overwrite an unrecognized non-empty folder. |
| Try request fails in the browser | Check the API URL, server availability, required headers/body, and the API's CORS settings. |
| Command is not found | Run it with `npx expressflow-docs` from the project root, or install the package with `npm install --save-dev expressflow-docs`. |

## Screenshots

These screenshots use the included Todo API fixture and were captured at a 1024x768
desktop viewport. They show the generated interface; they do not imply that every
Express pattern or API contract is supported.

![Desktop API reference overview](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/01-api-reference.png)

![Desktop endpoint details and response information](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/02-endpoint-details.png)

![Desktop Try Request form](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/03-try-request.png)

![Editing API details on desktop](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/04-editing.png)

![Desktop endpoint search results](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/05-search-filter.png)

## Development and contributing

```sh
git clone https://github.com/anzamuneebkhanofficial/expressflow-docs.git
cd expressflow-docs
npm ci
npm test
npm run lint
npm run build
```

Contributions and bug reports are welcome through the
[GitHub repository](https://github.com/anzamuneebkhanofficial/expressflow-docs).
Include a focused test for behavior changes. Do not add credentials, private API
data, or real customer information to fixtures.

## License

MIT. See [LICENSE](LICENSE).
