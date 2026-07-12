# BetPro AI CI

BetPro AI validates pull requests with a GitHub Actions workflow in `.github/workflows/ci.yml`. The workflow runs for pull requests targeting `main`, pushes to `feature/**` branches, and manual `workflow_dispatch` runs.

## What the workflow validates

The CI job runs on `ubuntu-latest` with Node.js 22 and validates:

1. Repository checkout.
2. Node.js 22 setup with npm cache enabled. Cloudflare Workers Builds also read the committed `.node-version`/`.nvmrc` files so their build image uses the same Node.js major required by Wrangler.
3. Dependency installation with `npm ci` when `package-lock.json` is present. If the lockfile is missing, the workflow falls back to `npm install` and prints a warning because that path is less reproducible.
4. `npm test`.
5. `node --check worker.js`.
6. Syntax checks for versioned JavaScript files under `src/`, `test/`, and `tests/`.
7. `node scripts/check-secrets.mjs` to detect obvious committed secrets without printing secret values.
8. `git diff --check` to catch whitespace errors.
9. An esbuild bundle validation: `npx esbuild worker.js --bundle --format=esm --outfile=/tmp/betpro-worker-ci.js`.
10. Cloudflare Worker packaging validation with `npx wrangler deploy --dry-run`.

## Why Node.js 22

Node.js 22 is the current CI baseline for the project. Using one explicit major version keeps pull-request validation consistent and avoids differences between contributor machines, local Node versions, GitHub Actions, and Cloudflare Workers Builds. Wrangler 4 requires Node.js 22+, so `.node-version` and `.nvmrc` must stay committed with an exact Node.js 22 version.

## Run CI checks locally

Run these commands from the repository root:

```bash
npm ci
npm test
node --check worker.js
git ls-files 'src/**/*.js' 'test/**/*.js' 'tests/**/*.js' | xargs -r -n 1 node --check
node scripts/check-secrets.mjs
git diff --check
npx esbuild worker.js --bundle --format=esm --outfile=/tmp/betpro-worker-ci.js
npx wrangler deploy --dry-run
```

If your local machine uses Node.js 20, do not change project versions or install global tooling just for the check. GitHub Actions runs the authoritative validation with Node.js 22.

## What failures mean

- `npm ci`: dependencies and `package-lock.json` are out of sync, or installation failed.
- `npm test`: the automated test suite failed.
- `node --check`: JavaScript syntax is invalid.
- `check-secrets`: a versioned file looks like it contains a real secret, private credential, Telegram token, API key, or `.env` file. The script reports only file names and line numbers, not secret values.
- `git diff --check`: whitespace errors are present.
- `esbuild`: the Worker cannot be bundled as an ES module.
- `wrangler deploy --dry-run`: Cloudflare Worker packaging validation failed.

## Deployment safety

The workflow never deploys BetPro AI. The Wrangler step uses `deploy --dry-run` only to validate packaging. It does not use real secrets, does not publish a Worker, does not send Telegram messages, does not trigger payments, and does not activate real betting or publication flows.

## Updating dependencies safely

Use npm to update dependencies and commit the resulting `package-lock.json` together with `package.json`:

```bash
npm install <package>@<version>
npm test
npm run check
```

Do not hand-edit dependency versions without refreshing the lockfile. Pull requests should keep `package.json` and `package-lock.json` synchronized so CI can continue using `npm ci` reproducibly.
