# BetPro AI — Standalone Production (Cloudflare-Independent)

Context: Cloudflare billing incident #02331941 (~$27,229 attributed to
"Durable Objects Storage Rows Written"), currently disputed and under
investigation by Cloudflare engineering. **This document does not touch,
delete, or deploy to the Cloudflare account, Worker, KV, or Durable
Objects** — all of that stays exactly as it is while the dispute is open.
What this adds is a second, independent way to run BetPro AI's pick-scan
pipeline that never talks to Cloudflare at all.

## 1. What this is

The same sports-intelligence/pick-generation code already deployed on
Cloudflare Workers (`worker.js`, unmodified) running on plain Node instead,
with Cloudflare KV replaced by local SQLite and a set of hard cost
ceilings that fail closed instead of writing without limit — the actual
root cause of the billing incident.

```
Bet365 / providers → BetPro Core (worker.js, unchanged)
                    → Storage Adapter (SqliteKVNamespace, replaces LIVE_KV)
                    → SQLite (local file)
                    → PENDING_HUMAN_REVIEW
                    → human approval → Telegram / X
```

Cloudflare does not appear anywhere in this path.

## 2. FASE 1 audit — what was actually Cloudflare-specific

A grep-based audit (not a full historical read of the codebase) of every
Cloudflare-shaped dependency in `src/` and `worker.js`, classified:

| Class | Finding | Disposition |
|---|---|---|
| A) Portable sports logic | The scan/candidate/review pipeline itself (`worker-router-base.js`, `handleManualGovernedPickScan`, the orchestration/operations modules) | **Not touched.** Runs identically on Node; it only ever calls `env.LIVE_KV.*` and plain `fetch()`. |
| B) Persistence | 176 files call `env.LIVE_KV.get/put/delete/list(...)` with the standard Workers KV signatures (`get(key, {type:'json'})`, `put(key, value, {expirationTtl})`, `list({prefix, limit})`). No file references the `KVNamespace` type directly. | Replaced by `SqliteKVNamespace` (`src/storage/sqlite-kv-namespace.js`), a drop-in with the same method shapes. |
| C) Scheduling | `wrangler.toml` has **no** `[triggers]` block already (removed as part of the emergency hotfix); 35 files define a `scheduled()` handler but none of them run outside the Cloudflare `scheduled` event, which the standalone server never invokes. | Not used by the standalone path. `POST /api/admin/picks/scan-now` is the only trigger — manual, single execution, per FASE 4. |
| D) HTTP/runtime | `createBetProWorker(...)`'s `fetch(request, env, ctx)` is a plain `(Request, env, ctx) => Response` function — no Cloudflare-specific API. `ctx.waitUntil`/`ctx.passThroughOnException` are used by *other* routes, not by `/api/admin/picks/scan-now` or `/api/operations/pick-status` (confirmed by reading `worker-router-base.js`) — a stub `ctx` is enough. | `src/standalone/server.js` provides a plain Node `http` server translating to/from the Fetch API `Request`/`Response` (built into Node ≥18). |
| E) Observability | 1 file references `CF_VERSION_METADATA`; not on the scan-now/pick-status path. | Not used by the standalone path. |
| Durable Objects | 14 files reference DO-related terms. `wrangler.toml` already has **no** `[[durable_objects]]` binding (hotfix). | Not present in the standalone path at all — nothing to migrate here. |

**No sports-intelligence code was rewritten.** `handleManualGovernedPickScan`
in `worker-router-base.js` — the admin-token-gated, `confirmRemote`-gated,
single-bounded-cycle, `dryRun:true`-forced scan handler — already existed
and already matched the FASE 3/4 spec; the standalone server exposes it
over plain HTTP instead of building a new one.

## 3. Cost-safety guards (FASE 9, hardened in the P0 review below)

| Guard | Env var | Default | Enforced by |
|---|---|---|---|
| Write ceiling per cycle | `BETPRO_MAX_WRITES_PER_CYCLE` | **50** (lowered from 200 — P0-3, no measured need yet for more) | `src/storage/write-budget-guard.js` — `put`/`delete` past the ceiling throw `WriteBudgetExceededError` (`WRITE_BUDGET_EXCEEDED`) **before** touching storage. |
| Outbound provider calls per cycle | `BETPRO_MAX_PROVIDER_CALLS_PER_CYCLE` | **10** (lowered from 40 — P0-4) | `src/standalone/provider-call-budget.js` — a per-cycle fetch wrapper, exclusive by construction (throws `PROVIDER_CYCLE_ALREADY_ACTIVE` if a second cycle is attempted while one is open) and real-abort capable (see P0-1/P0-2 below). |
| Candidates per cycle | `BETPRO_MAX_CANDIDATES_PER_CYCLE` | **3** (lowered from 5 — P0-5, quality over volume) | Mapped onto the pipeline's own existing limits (`BETPRO_LIVE_SCAN_LIMIT`, `BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE`) rather than reinventing candidate-selection logic. |
| Scan lock TTL | `BETPRO_SCAN_LOCK_TTL_SECONDS` | 300 | `src/standalone/scan-lock.js` — two layers: an in-process flag (closed against a real same-tick race — see P0-1 fix history below) plus a persisted, TTL'd row so a crashed process can never wedge scanning shut forever (proven under a real SIGKILL in `test/standalone/crash-restart.test.js`). |
| Request timeout, real abort | `BETPRO_REQUEST_TIMEOUT_MS` | 45000 | `src/standalone/abortable-cycle.js` — see P0-1 below. Not a bare `Promise.race`: cancels the in-flight call at the network level and never releases the lock until the aborted work has actually settled. |
| HTTP body size ceiling | `BETPRO_MAX_BODY_BYTES` | 262144 (256 KiB) | `src/standalone/server.js` — rejects with `413 payload_too_large` while still streaming, before buffering the whole body (P0-13). |
| Global kill switch | `BETPRO_GLOBAL_KILL_SWITCH` | `false` | Checked first, before auth, before the lock — `scan-now` refuses immediately with `503 global_kill_switch_engaged`. |

All of the above **fail closed**: hitting any ceiling stops the cycle with
an explicit error, never a silent continue-and-log.

### Write budget accounting (P0-3 audit)

A grep audit of every persistence mechanism reachable from the standalone
server (D1, R2, `caches.default`, `fs.write*`) found **none** — `LIVE_KV`
(aliased 1:1 to `BETPRO_MEMORY`, the same object) is the only write path in
the entire reachable graph. The one exception, a Durable Object's
`state.storage.put()` in `src/runtime/bet365-live-stream-durable-object.js`
(the actual historical source of the Cloudflare billing incident), is
**not reachable at all** from the standalone server: root `worker.js` never
imports that file (verified in `test/standalone/independence.test.js`); it
is only pulled into the Cloudflare-only entrypoint chain
(`live-prematch-entrypoint-v81.js`), which the standalone path never
touches.

The scan lock's own writes are deliberately **not** counted against the
write budget (it would be perverse for candidate writes to starve the very
lock meant to protect the cycle):

| Writer | Writes per scan attempt | Counted against `BETPRO_MAX_WRITES_PER_CYCLE`? |
|---|---|---|
| `ScanLock.acquire()` | 1 (`put` the lock row) | No — independent, exactly 1 |
| `ScanLock.release()` | 0 or 1 (`delete`, only if still the current holder) | No — independent, exactly 0–1 |
| Pipeline (`env.LIVE_KV`/`env.BETPRO_MEMORY`, same budgeted instance) | 0 to `BETPRO_MAX_WRITES_PER_CYCLE` | **Yes — hard ceiling, fails closed at 50 by default** |

**Absolute maximum writes possible in one scan-now call, by default
configuration: 2 (lock put + delete) + 50 (pipeline ceiling) = 52.**

## 3a. P0-1 / P0-2: real timeout cancellation and provider-call isolation

**The problem this fixes:** the original implementation used a bare
`Promise.race([workPromise, timeoutPromise])`. That only stops *waiting*
on the slower promise — it does not stop the slower promise from actually
running. A "504 timeout" could return to the client while the abandoned
cycle kept making real outbound HTTP calls and real KV writes in the
background, and worse, the scan lock was released immediately on timeout,
so a second scan could start and overlap with the first's leftover work.

**The fix**, in `src/standalone/abortable-cycle.js` +
`src/standalone/provider-call-budget.js`:

1. Every scan cycle gets a real `AbortController`. On timeout, `abort()`
   is called — any in-flight `fetch()` made through the cycle's wrapper
   receives that signal and is **genuinely cancelled at the socket level**
   (proven in `test/standalone/timeout-abort.test.js` against a real slow
   local HTTP server: the client's timeout fires in ~200ms while the fake
   provider's artificial 3-second delay is still pending, and the server
   observes the connection actually closing, not merely the client giving
   up).
2. On timeout, the client gets an immediate `504 request_timeout` — but
   the scan lock and the provider-call cycle are **not released yet**. The
   original (now-aborted) work is drained in the background; only once it
   truly settles are `cycle.end()` and `release()` called. A second
   `/api/admin/picks/scan-now` call arriving while that drain is still in
   flight gets `409 scan_lock_held` — proven directly against `ScanLock`
   in the same test file.
3. Once a cycle is aborted, any further call attempted through its fetch
   wrapper — even one already scheduled — is refused immediately
   (`ProviderCycleAbortedError`) before it ever reaches the network.

**On the "no global fetch mutation" preference (P0-2):** true per-request
isolation (an injected HTTP client, or an `AsyncLocalStorage`-scoped
fetch) would require modifying the reused sports-intelligence code in
`worker.js`, which calls the global `fetch()` directly — out of scope
under the standing "no reescribas la inteligencia deportiva" constraint.
Given that constraint, `beginProviderCallCycle()` is deliberately built to
make cross-cycle contamination structurally impossible rather than merely
unlikely: it throws `PROVIDER_CYCLE_ALREADY_ACTIVE` if a second cycle is
started while one is still open (tested), and a fresh cycle always starts
with a zeroed counter regardless of the previous cycle's state (tested).
In production this is backed by `ScanLock`, the real mutual-exclusion
primitive — only one `scan-now` call is ever "inside" a cycle at a time.

## 4. Starting it

```bash
cp .env.example .env   # fill in BETPRO_ADMIN_TOKEN and provider/Telegram secrets
npm run start:standalone
# or: ./scripts/start-standalone.sh
# or: docker build -t betpro-standalone . && docker run -p 8787:8787 --env-file .env -v $(pwd)/data:/app/data betpro-standalone
```

No `wrangler`, no Cloudflare account, no Durable Objects, no Cloudflare
cron are required. Requires plain Node ≥22 (uses the built-in `node:sqlite`
module — no native compilation, no external database dependency).

## 5. Endpoints

- `GET /health` — liveness, always 200 once the process is up.
- `GET /ready` — 200 once admin token + SQLite are confirmed working, else 503.
- `GET /` — service info.
- `POST /api/admin/picks/scan-now` — the one manual trigger. Requires
  `x-admin-token` (401 otherwise), requires `confirmRemote:true` in the
  body (409 otherwise), refuses a second concurrent call (409
  `scan_lock_held`), forces `dryRun:true` — never auto-publishes, never
  auto-bets, always requires human review. Delegates to the exact same
  `worker.fetch()` used on Cloudflare.
- `GET /api/admin/picks/status` — requires `x-admin-token`; delegates to
  the existing `/api/operations/pick-status` route.

## 5a. P0-6: hard, unconditional automation override

`src/standalone/server.js#buildStandaloneEnv()` forces
`BETPRO_CRON_ENABLED`, `BETPRO_LEGACY_CRON_ENABLED`,
`BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED`,
`BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED`,
`BETPRO_AUTO_SETTLEMENT_ENABLED`, `BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED`,
and `BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED` to `'false'` via **direct
assignment** (`env[key] = 'false'`), not `env[key] = env[key] || 'false'`.
The difference matters: the `||` pattern lets an operator's own
`process.env` value of `'true'` win; a direct assignment always wins, even
over an explicit `'true'` set anywhere else. This lane's only possible
scan outcome is `PENDING_HUMAN_REVIEW` — never automated publication or
settlement, regardless of configuration.

## 6. Bookmaker policy (FASE 5 / P0-7 — audited on the real execution path)

Bet365 remains the sole, mandatory bookmaker for this lane. This was
re-verified by tracing the **actual code executed by
`/api/admin/picks/scan-now`**, not just `.env.example`:

```
worker-router-base.js:298  handleManualGovernedPickScan(..., cycleRunner = runFeedCronWithPrivateReview)
worker-router-base.js:29   import * as governedPickReviewCycle from '../orchestration/governed-pick-review-cycle.js'
governed-pick-review-cycle.js:17
                            import { evaluateLiveBookmakerPolicy, LIVE_MINIMUM_DECIMAL_ODDS,
                                      LIVE_MINIMUM_BOOKMAKERS_REQUIRED, LIVE_PEER_DEPTH_OPTIONAL }
                                      from '../policy/live-policy.js'
```

`src/policy/live-policy.js` is confirmed live (not aspirational doc-only)
and declares exactly:

```js
pricingPolicy: 'BET365_ONLY'
requiredBookmaker: 'Bet365'
minimumBookmakersRequired: 1     // LIVE_MINIMUM_BOOKMAKERS_REQUIRED
peerDepthOptional: false          // LIVE_PEER_DEPTH_OPTIONAL
```

`evaluateLiveBookmakerPolicy()` blocks with `BET365_VERIFICATION_REQUIRED`
(uppercase, LIVE) whenever no exact Bet365 quote is present — it never
falls back to accepting on peer-bookmaker presence. On the PREMATCH side,
`src/ingestion/feed-pipeline.js` independently declares
`const MIN_VALID_BOOKMAKERS = 1` (with an explicit code comment: "Never
relaxes MIN_VALID_BOOKMAKERS, Bet365...") and blocks with
`bet365_verification_required` (lowercase, PREMATCH) when the Bet365 quote
for an exact fixture/market/selection/line/period is missing.

`THREE_BOOKMAKER_CONSENSUS_REQUIRED` does not exist anywhere in `src/` or
`worker.js` (zero matches, checked in
`test/standalone/bet365-only-policy.test.js`) — it appears only in
`docs/LIVE_POLICY_AUTHORITY.md` ("must not be used as a promotion blocker
anywhere") and in regression tests that assert its *absence*
(`tests/live-three-bookmaker-governance-regression.test.js`). No Unibet
requirement exists in the live/prematch policy modules. All nine of these
claims are covered by automated tests, not just this document.

No value is ever invented for a Bet365 line the standalone path did not
receive verbatim from the pipeline's own fixture/market matching.

## 7. Hosting options (FASE 8 — none of these are activated; this is
reference documentation only, no paid service is turned on)

- **Any Linux VPS with Node ≥22** — `git clone`, `npm run start:standalone`
  behind a reverse proxy (nginx/Caddy) for TLS, or run the Docker image
  directly.
- **Oracle Cloud Free / Always Free tier** — if still available on the
  account, an Always Free VM is enough (this server is single-process,
  low-memory, no GPU/heavy compute needed).
- **Render** — the Docker image builds directly; treat as a temporary
  alternative, not a mandatory dependency.
- **Local machine / Mac** — `npm run start:standalone` works unmodified
  for manual, human-supervised scans without any hosting at all.

No option here is required — the whole point of the standalone path is
that it is portable across all of them, and across none of them (a laptop
is enough to run one manual `scan-now` cycle).

## 7a. P0-8: the Docker image never installs Wrangler

`wrangler` and `esbuild` moved from `package.json`'s `dependencies` to
`devDependencies` — they are only needed for the separate Cloudflare
`deploy`/`dev`/`ci` scripts, never for the standalone server, which has
**zero runtime npm dependencies** (`node:sqlite`, `node:http`, `node:crypto`
are all Node built-ins — confirmed by grepping the entire standalone import
graph for any non-relative, non-`node:` import specifier: zero found). The
Dockerfile therefore runs **no `npm install` step at all**. A full local
`npm install` (no flags) still installs `devDependencies`, so
`npm run deploy`/`npm run dev`/`npm run ci` keep working exactly as before
for the Cloudflare path — only `npm install --omit=dev` (what a from-scratch
Docker build would use, though this image doesn't even need it) would skip
wrangler. Proven end-to-end in
`test/standalone/independence.test.js`: the server starts and serves
`/health` with `node_modules` entirely absent.

## 7b. P0-9: SQLite durability, backup, and restore

The database runs in WAL mode with `PRAGMA busy_timeout = 5000` (retries
briefly on a lock conflict instead of failing a request outright — e.g.
while a backup is running).

**Backup** (safe to run against a live server — does not stop it):

```bash
npm run backup:standalone
# writes backups/betpro-standalone-backup-<timestamp>.sqlite
```

`scripts/backup-standalone.mjs` runs SQLite's own `VACUUM INTO` (via
`SqliteKVNamespace#backupTo()`) to produce a consistent, point-in-time
snapshot, checks `PRAGMA integrity_check` on both the source *and* the
resulting backup file before declaring success, and refuses to proceed if
either check fails. Proven in `test/standalone/backup-export.test.js`
against a database receiving concurrent writes during the backup.

**Restore** (on this machine or a fresh one — "if the server disappears
tomorrow, stand BetPro back up from GitHub + a DB backup"):

```bash
git clone <this repo> && cd betpro-ai
cp .env.example .env   # fill in BETPRO_ADMIN_TOKEN and provider/Telegram secrets
mkdir -p data
cp /path/to/betpro-standalone-backup-<timestamp>.sqlite data/betpro-standalone.sqlite
npm run start:standalone
```

The restored file is a complete, self-contained SQLite database — no
separate schema migration step is needed. Verify after restoring:

```bash
curl http://127.0.0.1:8787/ready   # checks.sqliteReadable should be true
curl -H "x-admin-token: $BETPRO_ADMIN_TOKEN" http://127.0.0.1:8787/api/admin/picks/status
```

**Crash recovery** (P0-12, proven with a real `SIGKILL` in
`test/standalone/crash-restart.test.js`): if the process is killed while
holding the scan lock, restarting against the same database file correctly
(a) still blocks a new scan until the crashed lock's TTL
(`BETPRO_SCAN_LOCK_TTL_SECONDS`) expires, (b) allows a new scan once it
has, and (c) preserves every row written before the crash.

## 7c. P0-10: portable data export (no secrets)

```bash
npm run export:standalone
# writes betpro-standalone-export-<timestamp>.json
```

`scripts/export-standalone.mjs` reads the candidates/Shadow Ledger
(`betpro:shadow:picks:*`), live audit (`betpro:live-audit:v1:*`), CEO
live-feedback candidates, and scheduler status prefixes — the same key
prefixes the pipeline's own code already uses (see
`src/operations/duplicate-pending-pick-cleanup.js`,
`live-direct-publication-policy.js`,
`qualified-prematch-auto-publication.js`,
`settlement-operational-status.js`). It explicitly excludes the scan
lock's own housekeeping row (operational, not user data) and, as
defense-in-depth on top of the structural fact that secrets never live in
KV (they live only in `process.env`), redacts any field whose *name* looks
secret-shaped (`token`/`secret`/`api_key`/`password`/`authorization`) and
any *value* that looks like an opaque credential. It also self-checks its
own output for a Telegram-bot-token shape or a `Bearer ...` header value
before declaring success, and deletes the file rather than ship it if
either is found. Proven in `test/standalone/backup-export.test.js` with a
deliberately planted fake secret that the export correctly redacts.

## 7d. P0-11: independence test

`test/standalone/independence.test.js` fails the build if the
standalone-specific code (`src/standalone/**`, `src/storage/**`) ever
starts referencing `wrangler`, `cloudflare:`, `DurableObject`,
`CF_VERSION_METADATA`, or `.scheduled(`, and separately confirms `worker.js`
itself — the one shared file the standalone path imports — never pulls in
the Durable Object class file or `wrangler`. **Honest scope note:**
`worker.js` is reused unmodified from the Cloudflare deployment (explicit
migration constraint), so it still *contains* a
`Bet365LiveStreamDurableObject` class definition and a `scheduled()`
handler as dead code when run under Node — they are simply never imported,
instantiated, or invoked by the standalone path, which this test proves
structurally rather than papering over. Run entirely locally with
`node --test`, no GitHub Actions.

## 7e. P0-13: HTTP-layer hardening

- **Body size ceiling**: `BETPRO_MAX_BODY_BYTES` (default 256 KiB) —
  rejected with `413 payload_too_large` while streaming, before the whole
  body is buffered.
- **Read/header timeouts**: `server.headersTimeout` /
  `server.requestTimeout` (Node's own `http.Server` options), configurable
  via `BETPRO_HEADERS_TIMEOUT_MS` / `BETPRO_SOCKET_TIMEOUT_MS`.
- **Security headers** on every response: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`,
  `Cache-Control: no-store`.
- **No stack traces or raw error objects to the client**, ever — every
  catch path logs `err.message` server-side only and returns a short,
  generic coded error (`scan_failed`, `internal_error`, etc.) to the caller.
- **No secrets in logs** — the admin token is never logged, including on a
  failed auth attempt (the attempted value is not logged either).
- **Graceful shutdown** on `SIGTERM`/`SIGINT`: stops accepting new
  connections, lets in-flight ones finish, then closes the SQLite handle
  cleanly before exiting 0 (with a 10s hard-exit fallback if something
  hangs).
- **`/ready` is read-only** — it no longer writes a probe row on every
  call (it did originally; fixed to use a plain `SELECT 1`
  (`SqliteKVNamespace#ping()`), proven by a dedicated test that hits
  `/ready` repeatedly and asserts the row count never changes).

All of the above proven in `test/standalone/security.test.js`.

## 9. Operational sovereignty (FASE A–R)

A second hardening pass took the standalone server from "runs without
Cloudflare" to "the code, config, and data can move to any machine without
changing BetPro's Core logic." Everything below is real, tested code and
scripts — not aspirational.

### Core / infrastructure boundary (FASE A)

`src/core/adapters/` defines the contracts BetPro Core is allowed to
depend on — `StorageAdapter`, a `SportsDataProvider`/`OddsProvider` status
registry, `NotificationAdapter`, `ClockAdapter`, `RuntimeAdapter` — each
with a runtime conformance check. `SqliteKVNamespace` is proven to satisfy
`StorageAdapter` unmodified (`test/core/adapter-contracts.test.js`). None
of this changes pricing/odds logic — `src/policy/live-policy.js`'s
`BET365_ONLY` policy is untouched and remains the mandatory pricing
reference (FASE B).

### Commands added this pass

| Command | What it proves |
|---|---|
| `npm run config:check` | Classifies every relevant env var REQUIRED/OPTIONAL/DISABLED, CONFIGURED/MISSING — never prints a value. Exits nonzero if required config is missing. |
| `npm run db:status` | Schema version, migration status, integrity, row count, file size — read-only. |
| `npm run verify:backup` | A backup actually exists, passes `integrity_check`, opens, has the expected schema, restores to a temp file, and its data matches. |
| `npm run disaster-recovery:test` | The full SERVER A DIES → BACKUP → SERVER B sequence, for real: spawn, seed, backup, SIGKILL, delete the original DB, restore on a new path, spawn a new server, verify `/health`/`/ready`/data survival, clean shutdown. |
| `npm run test:independence` | Runs the independence suite and writes `docs/INDEPENDENCE_AUDIT.md` declaring "Cloudflare production dependency: ZERO" **only if every check passes**. |
| `npm run package:standalone` | `git archive` → strip tests/wrangler.toml/`.github`/the stale lockfile/`ops/` → verify no secrets, no missing files → `.tar.gz`. Proven to boot for real outside this repository (no `.git` present). |
| `npm run rotate:backups` | Takes a backup, prunes under hourly=24/daily=14/weekly=8 retention. Proven at scale against a simulated 90-day hourly history (2160 files). Registers no scheduler itself. |
| `npm run watchdog:standalone` | Six read-only checks (process/health/ready/DB integrity/disk/backup age); FAIL CLOSED (exit 1) on any failure, never triggers a scan. |

### Readiness split (FASE E)

`/ready` reports `serviceReady`, `scanReady`, and `publicationReady`
separately — the HTTP status code reflects `serviceReady` only, so a
watchdog is never misled by an optional missing credential.
`publicationReady:false` (no Telegram) never implies BetPro is broken.

### Observability (FASE K)

`GET /api/admin/system/status` (admin-token gated, secret-free): uptime,
db size/schema/integrity, free disk, last backup age, cost-safety config,
kill switch, scan lock state, provider configured/healthy, readiness
levels.

### Resource circuit breakers (FASE L)

`BETPRO_MAX_DB_SIZE_MB` / `BETPRO_MIN_FREE_DISK_MB` fail scan-now closed
(503) before any work — measured against the main SQLite file **plus** its
`-wal`/`-shm` sidecars (a bug found and fixed while building this: WAL-mode
writes live there until checkpointed, so measuring only the main file
undercounts real disk usage).

### Idempotency and publication decoupling (FASE M/N) — verified, not rebuilt

Both requirements were already satisfied by the existing, unmodified
pipeline. `test/core/idempotency-audit.test.js` and
`test/core/publication-decoupling-audit.test.js` prove it against the real
functions (`feed-pipeline.js`'s `dedupKey`, `pick-review-handoff.js`'s
persist-before-notify ordering) rather than reimplementing either.

### Schema versioning (FASE O)

`src/storage/schema-migrations.js`: `CURRENT_SCHEMA_VERSION` + an ordered
migration list, each in its own transaction (rollback on failure, proven
by test). `npm run db:status` reports the version; a real v1→v2 migration
(synthetic, since no production migration is needed yet) was proven to
preserve existing rows across a schema change.

### Docker + bare Node (FASE H)

Two ways to run BetPro, neither mandatory:
```bash
npm run start:standalone                          # bare Node — proven dozens of times over in this test suite
docker build -t betpro-standalone . && docker run -p 8787:8787 --env-file .env -v $(pwd)/data:/app/data betpro-standalone
```
**Honest limitation**: the sandboxed environment this work was done in has
the Docker CLI but no reachable daemon (`docker info` fails to connect to
`/var/run/docker.sock`) — the `docker build`/`docker run` path could not be
executed here. What *is* proven: the Dockerfile runs no `npm install`
step, references only files present in the package
(`test/standalone/independence.test.js`), and the image's `CMD` is the
exact same `node src/standalone/server.js` that has been proven to boot
correctly hundreds of times in this suite. Run the two commands above on
any machine with a working Docker daemon to confirm the build directly.

### Moving backups off this machine (FASE I)

`rotate:backups` never uploads anywhere. To move backups elsewhere, copy
them like any other file — none of these is required, pick whichever is
available:
```bash
# USB
cp backups/*.sqlite /Volumes/MY_USB/betpro-backups/
# NAS (rsync over SSH)
rsync -av backups/ user@nas.local:/volume1/betpro-backups/
# another server
scp backups/*.sqlite user@other-host:/path/to/betpro-ai/backups/
```

### Portable data export (FASE C/G)

`npm run export:standalone` covers candidates/Shadow Ledger, live audit,
CEO live-feedback candidates, and scheduler status — redacts any
secret-shaped field as defense-in-depth, excludes operational housekeeping
rows (the scan lock). `npm run package:standalone` produces a
GitHub-independent deployment artifact.

### Emergency runbook (FASE Q)

See `docs/EMERGENCY_RUNBOOK.md` — nine failure scenarios (dead server,
corrupt DB, provider down, revoked key, Telegram down, full disk, stuck
scan, stale backups, no internet), each with DETECT/STOP/RECOVER/VERIFY
steps referencing the real commands above.

### Sovereignty proof (FASE R)

`test/standalone/sovereignty.test.js` covers all 15 requested scenarios —
either directly (no-internet boot via a fetch-blocking preload, bare-Node
boot, Telegram/X-independence, provider-down fail-closed) or by naming the
exact existing test file that already proves it (crash/restart,
disaster-recovery, timeout/lock/budget enforcement, secret-free
logs/export/package). Its final rollup test reports
`INFRASTRUCTURE_READY`/`SCAN_READY`/`PROVIDER_READY`/`DATA_READY`/
`PUBLICATION_READY` from real endpoint responses in a single run.

## 10. Known next blocker

The standalone server has been verified locally end-to-end (see FASE 10
evidence in the migration report): health, readiness, auth gates,
concurrency lock, write-budget fail-closed, and the kill switch all work
with **zero Cloudflare dependency**. The pipeline's own scan cycle,
however, correctly reports `providerError: "REMOTE_NOT_CONFIRMED"` in this
environment because no real `BETPRO_THE_ODDS_API_KEY` / Bet365 provider
credentials are configured here — by design, no sports data, odds, or
picks are ever invented. **The next real blocker to producing the first
`PENDING_HUMAN_REVIEW` candidate is supplying real, authorized provider
credentials** (`BETPRO_THE_ODDS_API_KEY` at minimum) to a deployment of
this server — nothing in the code path is blocking it otherwise.
