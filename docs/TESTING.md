# Local testing guide

## 1. Install and build

Run these commands in the ExpressFlow Docs repository:

```powershell
npm install
npm test
npm run lint
npm run build
npm pack --dry-run
```

`npm test` verifies the fixture tests. `npm run lint` verifies strict TypeScript types.
`npm run build` creates the executable JavaScript in `dist/`.

## 2. Test the CLI directly

Test the repository build before installing it globally:

```powershell
node dist\cli.js --help
node dist\cli.js scan --project C:\path\to\express-app
node dist\cli.js scan --project C:\path\to\express-app --json
node dist\cli.js init --project C:\path\to\express-app
node dist\cli.js generate --project C:\path\to\express-app --out expressflow-docs
node dist\cli.js validate --project C:\path\to\express-app --out expressflow-docs
node dist\cli.js preview --project C:\path\to\express-app --out expressflow-docs
```

Stop the preview server with Ctrl+C.

## 3. Test a local npm package

Create the package tarball:

```powershell
npm pack
```

Create an empty consumer folder outside the repository:

```powershell
$consumer = Join-Path $env:TEMP "expressflow-consumer"
New-Item -ItemType Directory -Force $consumer
Set-Location $consumer
npm init -y
npm install C:\Users\anzamuneebkhan\Desktop\react_native_app\expressdoc\expressflow-docs-0.1.0.tgz
npx expressflow-docs --help
```

Remove the tarball and generated test output only after the test passes.

## 4. Test scenarios

Test each scenario with a separate Express fixture.

### No Express project

Expected result:

- A clear project-not-found message.
- Next steps for choosing a project or entry file.
- Non-zero usage or project exit code.

### Literal routes

Create `src/routes.js`:

```javascript
const express = require("express");
const app = express();

app.get("/users/:id", getUser);
app.post("/users", createUser);
```

Expected result:

- `GET /users/:id`.
- `POST /users`.
- File and line locations.
- No project code executes.

### Blocked parse error

Create a reachable file with invalid JavaScript or TypeScript.

Expected result:

- Diagnostic EF1xx.
- File, line and column.
- No final documentation replacement.

### Init without overwriting

Run `init` once, edit both JSON files, then run `init` again.

Expected result:

- Existing files remain unchanged.

### Offline HTML

Open `expressflow-docs/index.html` directly using `file://`.

Expected result:

- Routes render.
- Search works.
- No network request is made.
- No remote fonts or CDN files are loaded.

### Preview

Run:

```powershell
npx expressflow-docs preview --out expressflow-docs
```

Open `http://127.0.0.1:4173`. Test traversal strings and an unknown host header.

Expected result:

- Valid files serve.
- Traversal is blocked.
- Preview does not bind to an external interface.

## 5. Exit codes

| Code | Meaning |
|---:|---|
| 0 | Success |
| 1 | Usage, project or internal error |
| 2 | Blocked by readiness |
| 3 | Output validation failed |
