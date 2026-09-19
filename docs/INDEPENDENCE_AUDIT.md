# BetPro AI — Independence Audit

Generated automatically by `npm run test:independence` at 2026-09-19T21:40:18.215Z.
This file is regenerated on every run - it is evidence, not a hand-written
claim. Its content reflects exactly what test/standalone/independence.test.js verified on this run.

## Result

**Cloudflare production dependency: ZERO**

All 8 tests in `test/standalone/independence.test.js` passed (0 failed). Specifically verified:

- `src/standalone/**`, `src/storage/**`, and `src/core/**` (the standalone
  server's own code) contain zero real dependencies on `wrangler`,
  `cloudflare:`, `DurableObject`/`DurableObjectState`, `KVNamespace`,
  `CF_VERSION_METADATA`, `caches.default`, or a Cloudflare `scheduled()`
  entrypoint. Comments and the one runtime-detector file's own
  string-literal name lookups (which check for these globals' *absence*,
  not a dependency on them) are excluded - see the test file for the exact
  rationale and the check that this exclusion isn't itself abused.
- `worker.js` - the one shared file the standalone server imports - does
  not itself import the Durable Object class or wrangler.
- `src/standalone/server.js` calls `worker.fetch()` only, never
  `worker.scheduled()`.
- The entire standalone import graph has zero npm package dependencies
  (only Node built-ins and relative imports).
- `package.json` keeps `wrangler`/`esbuild` out of `"dependencies"` -
  `npm install --omit=dev` never installs them.
- The `Dockerfile` runs no `npm install` step at all.
- The server actually starts and serves `/health` with `node_modules`
  entirely absent and a blank environment (no `CF_*`/`WRANGLER_*` vars).

## Honest scope note

`worker.js` is reused **unmodified** from the Cloudflare deployment (an
explicit constraint of this migration: the sports-intelligence code is not
rewritten). It therefore still *contains* a `Bet365LiveStreamDurableObject`
class definition and a `scheduled()` handler as dead code - they are
never imported by `worker.js`'s own module graph (verified above), only
pulled in by the separate, Cloudflare-only entrypoint chain
(`src/runtime/live-prematch-entrypoint-v81.js`) that the standalone server
never touches. "Zero dependency" describes the standalone server's actual
productive startup and request-handling graph, not the historical
presence of Cloudflare-era code elsewhere in the repository (which remains,
deliberately, while the Cloudflare billing dispute #02331941 is open).

## Reproduce this

```bash
npm run test:independence
```
