# GitHub and npm publishing guide

This guide is for the package owner. Do not publish until the full release gates pass.

## 1. Create the GitHub repository

In PowerShell:

```powershell
cd C:\Users\anzamuneebkhan\Desktop\react_native_app\expressdoc
git init
git add .
git commit -m "Initial ExpressFlow Docs MVP"
git branch -M main
git remote add origin https://github.com/<github-owner>/expressflow-docs.git
git push -u origin main
```

Replace `<github-owner>` with the actual account or organization name.

Do not commit:

- `node_modules/`
- `dist/`
- generated documentation
- `.env` or credentials
- npm tarballs

Add this repository URL to `package.json` before publishing.

## 2. Configure GitHub

In repository settings:

1. Protect `main`.
2. Require pull requests.
3. Require CI to pass.
4. Disable direct release publishing from non-maintainers.
5. Add an issue security reporting process.

The CI workflow must run tests, typecheck and lint on Node 22, 24 and 26.

## 3. Prepare npm

1. Create or sign in to an npm account.
2. Enable two-factor authentication.
3. Log in locally:

```text
npm login
```

4. Verify:

```text
npm whoami
npm view expressflow-docs
```

An npm error saying the package does not exist is normal. An npm error caused by the
package name being owned by someone else requires a scoped fallback:

```text
@<npm-username>/expressflow-docs
```

## 4. Clean-install test

Before staging:

```powershell
npm ci
npm test
npm run lint
npm run build
npm audit
npm pack --dry-run
npm pack
```

Install the generated tarball in a clean folder and test `npx expressflow-docs --help`.

## 5. Stage a new package

Use the npm staged publishing flow when it is available to the account:

```text
npm stage publish
```

Approve the staged package with npm 2FA. Do not proceed if staged publishing is
unavailable or the name is taken.

Do not use `npm publish` for the first release until staged publication and package
metadata have been checked.

## 6. Configure trusted publishing

After the staged package exists:

1. Open the package settings on npm.
2. Add the GitHub repository as a trusted publisher.
3. Allow the release workflow only.
4. Do not create a long-lived npm token.

GitHub Actions release workflows should use:

```yaml
permissions:
  id-token: write
  contents: read
```

Release tags and workflows must remain pinned and reviewed.

## 7. Release

The owner approves each release:

```text
npm publish --tag beta
npm publish --tag latest
```

After release:

1. Open the npm package page.
2. Confirm the README renders.
3. Confirm the licence and repository links.
4. Install from a clean folder:

```text
npx expressflow-docs@latest --help
npx expressflow-docs@latest scan --project C:\path\to\fixture
```

5. Test the generated offline HTML.
6. Create a GitHub release only after the npm install works.
