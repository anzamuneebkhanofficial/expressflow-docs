# GitHub and npm release guide

This is the maintainer checklist for releasing ExpressFlow Docs. The public npm
package is the installable CLI; GitHub is the source and contributor home.

## Check the current release

The registry is the source of truth for the public version. Check it rather than
relying on a possibly cached package-page view:

```powershell
npm view expressflow-docs version
npm view expressflow-docs repository.url
```

An npm staged release can temporarily show a `0.0.0-stage` holding page. That is
not the operational package version. The staged package becomes public only after
the maintainer approves it.

## Prepare a patch release

1. Update the README, changelog, and implementation together. Document only behavior
   that is present and tested.
2. Bump the patch version and package lock from the repository root:

   ```powershell
   npm version patch --no-git-tag-version
   ```

3. Run release checks:

   ```powershell
   npm ci
   npm test
   npm run lint
   npm run build
   npm pack --dry-run
   ```

4. Inspect the dry-run listing. It should include `README.md`, `LICENSE`,
   `CHANGELOG.md`, the `dist` CLI, and screenshots; it should not include source
   tests, local credentials, or `node_modules`.
5. Commit and push the source before publishing:

   ```powershell
   git status
   git add README.md package.json package-lock.json CHANGELOG.md docs\PUBLISHING.md src\config.ts src\cli.ts tests\phase1.test.ts
   git commit -m "docs: improve npm package guide"
   git push origin main
   ```

   Adjust the `git add` list if the release changes different files.

## Stage and approve the npm release

Staging lets you inspect the exact package before an interactive 2FA approval:

```powershell
npm whoami
npm stage publish
npm stage list expressflow-docs
```

Use the stage ID shown by npm to inspect the staged version, then approve it:

```powershell
npm stage view <stage-id>
npm stage approve <stage-id>
```

`npm stage publish` does not make the version available to the public. Approval
requires the account's 2FA verification and publishes the staged version. Do not
approve until the version, README, files, and package metadata are correct.

For an interactive direct release instead, `npm publish` requires the account's
publishing 2FA challenge. Do not create a long-lived token with 2FA bypass just to
avoid that challenge.

## Verify the published version

After approval or a successful direct publish:

```powershell
npm view expressflow-docs version
npm view expressflow-docs repository.url
npm view expressflow-docs dist.tarball
```

The version command should show the version just released. Then install it in a
fresh temporary consumer project and test its CLI:

```powershell
mkdir C:\temp\expressflow-consumer
cd C:\temp\expressflow-consumer
npm init -y
npm install --save-dev expressflow-docs@latest
npx expressflow-docs --version
npx expressflow-docs --help
```

Finally, open the npm package page and confirm the README, screenshots, repository
link, version, and installation command are rendered correctly. Create a GitHub
release for the same version after the registry install check succeeds.
