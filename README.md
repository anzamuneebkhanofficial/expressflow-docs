# ExpressFlow Docs

[![npm version](https://img.shields.io/npm/v/expressflow-docs)](https://www.npmjs.com/package/expressflow-docs)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.18%2B%20%7C%2024.11%2B%20%7C%2026%2B-339933)](https://nodejs.org/)

Generate a browsable API reference, OpenAPI files, Markdown, and a review report
from an Express project's JavaScript or TypeScript route source—without starting
the application.

[![Desktop API reference overview](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/01-api-reference.png)](https://github.com/anzamuneebkhanofficial/expressflow-docs)

ExpressFlow Docs is an **early preview**. It discovers supported route declarations
and infers some handler details; it is not a complete contract extractor. Always
review the generated report and compare every route and contract with your real API
before relying on or sharing the result. It scans Express/Node.js projects, not
Ruby on Rails applications.

[Install from npm](https://www.npmjs.com/package/expressflow-docs) ·
[Source and issue tracker](https://github.com/anzamuneebkhanofficial/expressflow-docs)

> **Finding ExpressFlow Docs useful?** Please star the
> [GitHub project](https://github.com/anzamuneebkhanofficial/expressflow-docs),
> share it with another Express developer, or help improve it with a contribution.
> You can also [follow the maintainer on GitHub](https://github.com/anzamuneebkhanofficial)
> or [connect on LinkedIn](https://www.linkedin.com/in/anzamuneebkhanofficial/).

## Table of contents

- [What it does](#what-it-does)
- [Requirements](#requirements)
- [Quick Start](#quick-start)
- [Try it with a route](#try-it-with-a-route)
- [Generated files](#generated-files)
- [Additional commands](#additional-commands)
- [Configuration](#configuration)
- [Add or correct API details](#add-or-correct-api-details)
- [Review, edit, and share the reference](#review-edit-and-share-the-reference)
- [How scanning works and its limits](#how-scanning-works-and-its-limits)
- [Troubleshooting](#troubleshooting)
- [Screenshots](#screenshots)
- [Contributing](#contributing)
- [License](#license)
- [Security](#security)
- [Support](#support)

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

This package scans Express projects; it does not scan Ruby on Rails applications.
ExpressFlow configuration is optional for the first scan.

## Quick Start

Run these five commands, in order, from the Express API project. Replace the
example directory with the path to the project containing your `package.json`.
Use your platform's path syntax in the first command.

```powershell
cd "C:\path\to\your-express-api"
npm install --save-dev expressflow-docs
npx expressflow-docs scan
npx expressflow-docs
npx expressflow-docs preview
```

`scan` lists routes the static scanner recognizes. The next command generates and
validates the documentation into `expressflow-docs/` and creates
`expressflow-docs.zip` by default. `preview` prints a local URL; keep it running
while viewing the docs and press **Ctrl+C** to stop it. Generation does not start
your API server.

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

## Additional commands

After the Quick Start, use these commands when needed:

```powershell
npx expressflow-docs scan --project "C:\work\my-api" --json
npx expressflow-docs init
npx expressflow-docs validate --project "C:\work\my-api" --out "C:\temp\my-api-docs"
npx expressflow-docs preview --out "C:\temp\my-api-docs"
npx expressflow-docs --help
npx expressflow-docs --version
```

Both `expressflow-docs` and the shorter `expressflow` command are installed.
Available options:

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
    "version": "1.0.0",
    "description": "A task management API"
  },
  "api": {
    "baseUrl": "http://localhost:3000"
  },
  "output": {
    "directory": "expressflow-docs",
    "zip": true
  }
}
```

- `project.title`, `project.version`, and `project.description` set the OpenAPI
  document's API information.
- `api.baseUrl` sets the API server URL in the generated OpenAPI document and
  pre-fills the browser's Try request form and request examples. Use an absolute
  HTTP or HTTPS URL without credentials, query strings, or fragments. Put
  authentication in request headers, not in this URL.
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
  "info": {
    "title": "Todo API",
    "version": "1.0.0",
    "description": "A task management API."
  },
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

Use `info` to set the API title, version, or description. Use the **OpenAPI path**
with `{parameter}` braces in an operation key. For example, Express
`/todos/:id` becomes OpenAPI `/todos/{id}`. An operation override only applies
when the matching method and path were generated. Regenerate the docs to apply the
file, then review the resulting `openapi.json`.

## Review, edit, and share the reference

The generated reference can show detected methods and paths, inferred request and
response details, status codes, and example requests. It also provides:

- Search across documented endpoints.
- cURL, JavaScript Fetch, and Node.js request examples.
- **Try request** controls for sending an HTTP request to your API from the browser.
- Browser editing for API information, endpoint descriptions, and examples.
- **Restore original generated version** resets the page to the generated baseline
  and removes edits saved in the current browser.
- Downloads for offline HTML, OpenAPI JSON, full Markdown, and a JSON overrides
  file for supported edits.
- **Share offline HTML file** uses browser file sharing where available; otherwise
  it downloads the HTML file so you can attach or host it yourself.

Try request sends traffic from your browser to the configured API URL. The API
must be reachable and allow the documentation's origin through CORS. Browser edits
are saved in that browser only; they do not change your source files. OpenAPI JSON,
Markdown, and offline HTML downloads use the current on-screen edits. Export edits
to JSON, review them, and place supported fields in `expressflow.overrides.json`
to keep those changes in the project when regenerating.

Offline HTML is a portable copy of the current reference that can be opened locally.
OpenAPI JSON can be imported into API tools such as Swagger UI or Postman.
Markdown can be opened in any text or Markdown editor and previewed offline. The
share action does not host docs or create a public link. Review generated content
for secrets or internal information before sharing.

## How scanning works and its limits

The scanner recursively reads `.js`, `.cjs`, `.mjs`, `.ts`, `.cts`, and `.mts`
files up to 2 MB, while skipping common dependency, build, coverage, and test
folders. It recognizes supported literal route declarations such as
`app.get("/users/:id", handler)` and `router.route("/users").get(handler)`. It
resolves common relative CommonJS, ESM, and TypeScript router imports, joins
nested and repeated `app.use()` / `router.use()` mount prefixes, expands literal
arrays of paths, and follows exported app factories that return an Express app.
It reports unresolved dynamic route paths and router mounts with source
locations.

It does not execute the app, middleware, config, scripts, or tests. Dynamic route
strings, runtime-selected routers, TypeScript path aliases, and package-based
router imports are not resolved. Such router imports and routes without a
statically reachable app mount are reported as review diagnostics. Comprehensive
authentication and middleware behavior, and exhaustive request/response contract
extraction are not supported. The scanner can still miss routes or infer
incomplete details in complex applications. Check `report.json`, `fix-list.md`,
and every generated endpoint against your implementation and live API before
using the docs as a contract.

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

![Desktop endpoint details and response information](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/02-endpoint-details.png)

![Desktop Try Request form](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/03-try-request.png)

![Editing API details on desktop](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/04-editing.png)

![Desktop endpoint search results](https://raw.githubusercontent.com/anzamuneebkhanofficial/expressflow-docs/main/Screens/05-search-filter.png)

## Contributing

Contributions, documentation fixes, and reproducible bug reports are welcome.
Start with the
[contribution guide](https://github.com/anzamuneebkhanofficial/expressflow-docs/blob/main/CONTRIBUTING.md)
for local setup, checks, and the pull request process. Please follow the
[Code of Conduct](https://github.com/anzamuneebkhanofficial/expressflow-docs/blob/main/CODE_OF_CONDUCT.md).

## License

MIT. See [LICENSE](LICENSE).

## Security

Please report vulnerabilities privately. See the
[security policy](https://github.com/anzamuneebkhanofficial/expressflow-docs/blob/main/SECURITY.md);
do not post vulnerability details in a public issue.

## Support

For usage questions and product issues, see
[SUPPORT.md](https://github.com/anzamuneebkhanofficial/expressflow-docs/blob/main/SUPPORT.md)
and use the appropriate
[GitHub issue form](https://github.com/anzamuneebkhanofficial/expressflow-docs/issues/new/choose).
