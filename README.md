# ExpressFlow Docs

ExpressFlow Docs scans an Express project and creates a browsable API reference,
OpenAPI files, Markdown, a review report, and an optional ZIP archive. It reads
JavaScript and TypeScript source statically; it does not start your server or send
your source code to a service.

[NPM package](https://www.npmjs.com/package/expressflow-docs) · [GitHub
repository](https://github.com/anzamuneebkhanofficial/expressflow-docs) ·
[Report an issue](https://github.com/anzamuneebkhanofficial/expressflow-docs/issues)

> **Early MVP, not production-complete.** ExpressFlow Docs currently recognizes
> supported literal route declarations and only some handler details. Generated
> contracts can be incomplete or wrong for complex applications. Review the report
> and every route before using or sharing the output.

## Requirements

- Node.js `^22.18.0`, `^24.11.0`, or `>=26.0.0`.
- An Express project with JavaScript or TypeScript source files.
- Run the command from your project root (the folder containing `package.json`),
  or pass that folder with `--project`.

ExpressFlow Docs is for Express/Node.js projects. It does not scan Ruby on Rails
applications.

## Install and generate

Install the package in your Express project:

```sh
npm install --save-dev expressflow-docs
```

Then run this one command from the project root:

```sh
npx expressflow-docs
```

It scans supported source files, validates the generated OpenAPI document, and
writes the documentation to `expressflow-docs/`. The command does not run your
application. Open `expressflow-docs/index.html` in a browser, or start the optional
local preview:

```sh
npx expressflow-docs preview
```

The preview address is printed in the terminal. Keep that terminal open while using
the preview; press Ctrl+C to stop it.

You can also run the package without adding it to your project:

```sh
npx expressflow-docs
```

## What you can do in the generated reference

- Browse and search detected routes and view the method, path, request clues,
  response statuses, and response shapes the scanner could identify.
- Use cURL, Node.js, and Fetch request examples. Templates are labeled; replace
  placeholders and verify that each request matches your real API.
- Open **Try request** to send a request yourself. Enter your API base URL and
  any required body or headers. The browser may block requests unless your API
  allows CORS.
- Edit the API title, version, description, endpoint titles, descriptions, and
  request/response examples in the browser. Changes are saved in that browser.
- Download offline HTML, OpenAPI JSON, Markdown, or an overrides JSON file.
- Share using your browser's native share option when available. Otherwise,
  download an export and share it yourself. This package does not host public
  documentation links.

Browser edits are local to that browser. They do not update files in your project
automatically; download an export or update `expressflow.overrides.json` when you
want to keep the changes with your project.

## Commands

| Command | What it does |
|---|---|
| `npx expressflow-docs` | Scans the current project and generates the docs. |
| `npx expressflow-docs scan` | Lists routes the scanner recognizes without generating docs. |
| `npx expressflow-docs init` | Creates config and override starter files if missing. |
| `npx expressflow-docs validate` | Validates the generated `openapi.json`. |
| `npx expressflow-docs preview` | Serves the output folder locally at `127.0.0.1:4173`. |

Supported options:

- `--project <folder>` selects the project folder for `scan`, generation, `init`,
  and `validate`.
- `--out <folder>` selects the generated output folder or the folder served by
  `preview`.
- `--no-zip` skips the generated ZIP archive.
- `--json` prints `scan` results as JSON.
- `--help` or `-h` prints command help.
- `--version` prints the installed package version.

For example:

```sh
npx expressflow-docs scan --project "C:\work\my-api" --json
npx expressflow-docs --project "C:\work\my-api" --out "C:\temp\my-api-docs" --no-zip
npx expressflow-docs validate --project "C:\work\my-api" --out "C:\temp\my-api-docs"
npx expressflow-docs preview --out "C:\temp\my-api-docs"
```

Replace the example paths with folders on your computer.

## Generated files

By default, the output contains:

```text
expressflow-docs/
  index.html
  assets/spec.js
  openapi.json
  openapi.yaml
  routes.md
  fix-list.md
  report.json
  README.txt
  .expressflow-manifest.json
expressflow-docs.zip
```

The HTML reference is self-contained and does not rely on a CDN or remote fonts.
The ZIP is created unless `--no-zip` is supplied or ZIP output is disabled in the
config. The manifest tracks files created by the generator. An existing non-empty
output folder without this manifest is rejected rather than overwritten.

## Add verified descriptions and contracts

Static analysis may not know what a route does. Add confirmed information in
`expressflow.overrides.json`:

```json
{
  "operations": {
    "GET /users/{id}": {
      "summary": "Get a user",
      "description": "Returns the public profile for one user."
    }
  },
  "components": {
    "schemas": {}
  }
}
```

Use the method and path shown by `scan` as the operation key. Generate the docs
again to apply the override. Overrides are information supplied by you; the scanner
does not independently verify them.

## What the scanner does and does not know

The scanner recognizes supported literal Express route declarations such as
`app.get("/users/:id", handler)` and reports their source locations. For handlers
it can analyze, it may infer request fields, literal response status codes,
response shapes, and literal response examples. Inferred details are labeled for
review. If it cannot identify a response, the reference says **Not documented**
rather than inventing one.

Current limitations include dynamic route paths, full multi-file router mounting
and prefix resolution, complete middleware/authentication analysis, exhaustive
query/header/parameter extraction, and complete request validation and error
contract linkage. It does not guarantee discovery of every route or an accurate
contract for complex applications. Test the output against your source and actual
API behavior before relying on it.

The scanner does not execute the app, its scripts, configuration, middleware, or
tests. Review generated files before sharing them.

## Screenshots

These are real screenshots of the generated reference using the included Todo API
fixture. The fixture demonstrates the interface; it is not evidence that every
Express pattern or API contract is supported.

![Generated API reference](Screens/01-api-reference.png)

![Endpoint details and response information](Screens/02-endpoint-details.png)

![Try request form](Screens/03-try-request.png)

![Browser editing](Screens/04-editing.png)

![Responsive API reference](Screens/05-mobile.png)

## Local development

For repository tests and package checks:

```sh
npm ci
npm test
npm run lint
npm run build
npm pack --dry-run
```

These are maintainer commands. Users installing from npm do not need to run them.

## Contributing and license

Contributions are welcome through issues and pull requests in the source repository.
Please include a focused test for behavior changes and never add secrets or private
API data to fixtures.

Licensed under the MIT License. See `LICENSE`.
