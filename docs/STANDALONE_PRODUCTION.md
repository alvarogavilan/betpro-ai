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

## 3. Cost-safety guards (FASE 9)

| Guard | Env var | Default | Enforced by |
|---|---|---|---|
| Write ceiling per cycle | `BETPRO_MAX_WRITES_PER_CYCLE` | 200 | `src/storage/write-budget-guard.js` — `put`/`delete` past the ceiling throw `WriteBudgetExceededError` (`WRITE_BUDGET_EXCEEDED`) **before** touching storage. |
| Outbound provider calls per cycle | `BETPRO_MAX_PROVIDER_CALLS_PER_CYCLE` | 40 | `src/standalone/provider-call-budget.js` — wraps `globalThis.fetch` for the duration of one scan cycle only. |
| Candidates per cycle | `BETPRO_MAX_CANDIDATES_PER_CYCLE` | 5 | Mapped onto the pipeline's own existing limits (`BETPRO_LIVE_SCAN_LIMIT`, `BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE`) rather than reinventing candidate-selection logic. |
| Scan lock TTL | `BETPRO_SCAN_LOCK_TTL_SECONDS` | 300 | `src/standalone/scan-lock.js` — two layers: an in-process flag (closes the same-tick race — see below) plus a persisted, TTL'd row so a crashed process can never wedge scanning shut forever. |
| Request timeout | `BETPRO_REQUEST_TIMEOUT_MS` | 45000 | `Promise.race` in `src/standalone/server.js`. |
| Global kill switch | `BETPRO_GLOBAL_KILL_SWITCH` | `false` | Checked first, before auth, before the lock — `scan-now` refuses immediately with `503 global_kill_switch_engaged`. |

All of the above **fail closed**: hitting any ceiling stops the cycle with
an explicit error, never a silent continue-and-log.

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

## 6. Bookmaker policy (FASE 5)

Bet365 remains the sole, mandatory bookmaker for this lane
(`BETPRO_THE_ODDS_API_BOOKMAKERS=bet365`,
`BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS=Bet365`,
`BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS=Bet365`, minimum odds 1.40 —
all already set in `wrangler.toml` and mirrored in `.env.example`). No
value is ever invented for a Bet365 line the standalone path did not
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

## 8. Known next blocker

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
