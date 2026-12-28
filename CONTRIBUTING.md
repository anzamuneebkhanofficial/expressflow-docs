# Contributing to ExpressFlow Docs

Thanks for helping improve ExpressFlow Docs. Bug reports, documentation fixes,
tests, and focused code changes are welcome.

## Before you start

- Search existing [issues](https://github.com/anzamuneebkhanofficial/expressflow-docs/issues)
  and pull requests so work is not duplicated.
- For a larger change, open an issue first to discuss the problem and proposed
  approach.
- Use the issue forms for bug reports and feature requests. For security
  concerns, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
- Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up the project

Fork the repository on GitHub, then clone your fork and install the locked
dependencies:

```sh
git clone https://github.com/YOUR-GITHUB-USERNAME/expressflow-docs.git
cd expressflow-docs
npm ci
```

Create a branch for your change:

```sh
git checkout -b fix/short-description
```

Before opening a pull request, run the checks used by CI:

```sh
npm test
npm run lint
npm run build
```

`npm run lint` runs the TypeScript no-emit check. The CI workflow also runs a
package dry run on supported Node.js versions.

## Make a focused change

- Explain the user-visible problem and keep the change limited to that problem.
- Add or update tests when behavior changes; update documentation when commands,
  configuration, output, or limitations change.
- Do not add project fixtures containing credentials, `.env` values, private API
  data, or real customer information.
- Do not run or import code from a project being scanned. ExpressFlow Docs is
  designed to inspect source statically.
- Do not change the package version or publish a release as part of a pull
  request. Releases are handled by the maintainer.

## Open a pull request

Push your branch to your fork and open a pull request against `main` in this
repository. Fill in the pull request template with the motivation, changes, and
checks you ran. Link a related issue when there is one.

The maintainer reviews contributions, may request changes, and decides when a
pull request is ready to merge. Please do not include secrets or private source
code in issues, pull requests, or test fixtures.
