# Cloudflare data rescue → standalone SQLite

Built during the Cloudflare billing incident (case #02331941) while all BetPro
automation on Cloudflare stays paused (see `docs/STANDALONE_PRODUCTION.md` and
`docs/EMERGENCY_RUNBOOK.md`). Goal: get every recoverable byte of BetPro's
existing Cloudflare Workers KV data into the standalone SQLite storage
(`src/storage/sqlite-kv-namespace.js`) so the account can eventually be
closed without losing history — **without** ever writing to, deleting from,
or reactivating anything in the Cloudflare account itself.

Everything in this doc is READ-ONLY against Cloudflare. Nothing here
reactivates Workers, cron triggers, Durable Object alarms, or any
publication/betting path.

## The three tools

| Script | Purpose |
|---|---|
| `scripts/cloudflare-rescue.mjs` | Discovers every KV namespace on the account, classifies which are BetPro's, lists every key (resumable), and (only with `--confirm-full-extraction`) downloads every value into an immutable RAW archive on disk. |
| `scripts/import-cloudflare-rescue.mjs` | Imports the RAW archive into a dedicated rescue SQLite database, preserving full provenance. Never touches the live standalone server's database unless `--project-canonical` is explicitly passed. |
| `scripts/verify-cloudflare-rescue.mjs` | Independently reconciles RAW archive rows against the SQLite rescue database — hashes, statuses, deterministic sampling. Exits non-zero on any unexplained gap. |

Run order: `cloudflare-rescue` (list-only first, to see the cost estimate) →
`cloudflare-rescue --confirm-full-extraction` → `import-cloudflare-rescue` →
`verify-cloudflare-rescue` → (optional, separate decision)
`import-cloudflare-rescue --project-canonical`.

## RAW archive layout (`cloudflare-rescue/`, gitignored)

```
cloudflare-rescue/
  manifest.json                    # namespace inventory + classification + cost estimate
  namespaces/<namespaceId>.keys.jsonl      # every listed key: {name, expiration, metadata}
  namespaces/<namespaceId>.records.jsonl   # one line per key after value download attempt
  raw/<namespaceId>/<sha256>.bin   # raw value bytes, named by their own hash
  checkpoints/<namespaceId>.list.json      # resumable key-listing progress
  reports/<namespaceId>.json       # per-namespace Phase 4 report
  reports/summary.json
  reports/collisions.json          # cross-namespace same-key-different-content (never auto-resolved)
  reports/verification.json        # Phase 8 reconciliation result
```

Each line in a `.records.jsonl` file is exactly:

```json
{
  "account": "...", "namespaceId": "...", "namespaceName": "...",
  "key": "betpro:shadow:picks:...", "valueFile": "raw/<nsId>/<hash>.bin",
  "metadata": null, "expiration": 1234567890,
  "retrievedAt": "2026-...", "contentLength": 512, "contentType": "application/json",
  "sha256": "...", "status": "RECOVERED"
}
```

`status` is always exactly one of `RECOVERED`, `EXPIRED_CONFIRMED`,
`NOT_FOUND_CONFIRMED`, `FAILED_WITH_REASON` — every listed key ends up in
one of these four buckets, never silently dropped.

## Namespace classification

`classifyNamespaceName()` in `scripts/cloudflare-rescue.mjs` returns one of:

- `MUST_MIGRATE` — the six namespaces the CEO identified from the dashboard
  (`betpro-ai-os-dev-live-kv`, `betpro-live-kv`, `BETPRO_MEMORY`,
  `betpro-picks`, `FUNDING_KV`, `smp-history`), plus anything else whose
  title matches a BetPro-shaped name pattern.
- `UNKNOWN_REQUIRES_VERIFICATION` — everything else on the account. The tool
  never assumes the six known names are the only BetPro namespaces; it lists
  the entire account and flags anything unrecognized for a human to
  classify, rather than silently skipping it.

(`EVIDENCE_ONLY`, `CONFIG_ONLY`, `EMPTY`, `EXPIRED/UNRECOVERABLE` are applied
per-key inside a namespace via the `status` field above, not at the
namespace level — a namespace can contain a mix.)

## Cost check (Phase 12)

`cloudflare-rescue.mjs` always lists keys first and prints/writes an
estimated cost (`manifest.json.costEstimate`) based on published Workers KV
read-op pricing before it will download a single value. It refuses to
proceed to mass value extraction unless `--confirm-full-extraction` is
passed. For context: the CEO's real September billing showed KV Read
Operations at ~$28.50 for a large volume of real production reads — a
one-time rescue of ~192k keys is a comparable order of magnitude and not
expected to be a significant repeat of the incident, but the tool computes
and prints the real number rather than assuming that.

## Provenance-safe import (Phase 5/6)

`import-cloudflare-rescue.mjs` writes to its own database
(`data/betpro-cloudflare-rescue.sqlite` by default), table
`cloudflare_rescue_kv`, keyed by `(source_namespace_id, original_key)` —
never merging two namespaces' rows into one. Every row keeps
`source_namespace_id`, `source_namespace_name`, `original_key`,
`original_expiration`, `retrieved_at`, `value_hash`. A key that exists with
different content under two different namespaces is written as two separate
rows and reported in `cloudflare-rescue/reports/collisions.json` — the
import never picks a winner.

`--project-canonical` is a second, explicit, separate step: it mirrors only
rows from the namespace named `betpro-ai-os-dev-live-kv` (the one bound as
production `LIVE_KV`) into the **real** standalone server database
(`data/betpro-standalone.sqlite` by default) through
`SqliteKVNamespace.put()` — the exact same function the running server
already calls, so nothing about the storage layer's own contract changes.
Binary values (rare — see below) are skipped during projection, since the
KV interface every `src/` caller already uses is string-only; they remain
fully preserved in the rescue archive for manual handling if one ever turns
up.

## Durable Objects (Phase 7)

BetPro has exactly one Durable Object class,
`Bet365LiveStreamDurableObject` (`src/runtime/bet365-live-stream-durable-object.js`,
now `EMERGENCY_DURABLE_OBJECT_QUARANTINE = true`). Read directly from source
(no live access needed for this conclusion):

- The **only** key it ever wrote to its own internal Durable Object storage
  (`this.state.storage`, which is architecturally separate from Workers KV
  and has no generic read API — Cloudflare's REST API does not expose a way
  to read a Durable Object's internal storage from outside a Worker) was a
  single small operational-status blob: connection state, message counters,
  last sequence number, last error. No bet/pick/odds business data was ever
  written there.
- That same status blob was **also** mirrored into regular Workers KV
  (`env.LIVE_KV.put(STATUS_KEY, ...)`, 24h TTL) every time it was written to
  DO storage — so even this non-critical data has (or had, before its TTL
  expired) a KV copy that the rescue extractor already captures.
- The actual valuable data — live Bet365 odds messages received over the
  websocket — was never written to DO storage at all. `wireSocket()`'s
  message handler calls `persistMessage()` (`persistStreamMessage` from
  `src/operations/bet365-websocket-proxy.js`), which writes to
  **`env.LIVE_KV`** via `persistBet365FootballRawPayload()` — a normal,
  listable Workers KV write, fully covered by `cloudflare-rescue.mjs`.

**Conclusion: nothing business-critical is uniquely trapped in Durable
Object storage.** There is no need to reactivate the Worker to attempt an
improvised DO export, and the rules explicitly forbid doing so anyway.

## Configuration template (Phase 10, no secret values)

See the "Cloudflare rescue extractor" section added to `.env.example`:
`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
`BETPRO_CLOUDFLARE_RESCUE_DIR`, `BETPRO_CLOUDFLARE_RESCUE_DB_PATH` — names
only, values must never be committed.

## Security (Phase 11)

- `scripts/check-secrets.mjs`'s existing `cloudflareTokenPattern` already
  catches a literal `CLOUDFLARE_*TOKEN/KEY/SECRET` assignment in any tracked
  file — locked in by a new test in `tests/check-secrets-scanner.test.js`.
- `.gitignore` now excludes `cloudflare-rescue/`, `data/`, `backups/`, and
  all `*.sqlite*` files.
- `cloudflare-rescue.mjs` refuses to run (exit code 2, `DangerousConfigError`)
  if: (a) its output directory is not covered by `.gitignore`, or (b) a
  credential is passed via a CLI argument instead of an environment
  variable. Both are covered by `tests/storage/cloudflare-rescue.test.js`.
- Credentials are read exclusively from `CLOUDFLARE_API_TOKEN` /
  `CLOUDFLARE_ACCOUNT_ID` environment variables and are never logged, never
  written into any checkpoint/manifest/report file.

## What "done" means for this tool

Per the rescue directive, only two end states are valid:

**A) MIGRATION VERIFIED** — every namespace inventoried, every recoverable
key downloaded, RAW preserved with hashes, SQLite import complete, zero
unexplained differences (`verify-cloudflare-rescue.mjs` exits 0), and a
restored backup independently checked (`npm run verify:backup`,
`npm run disaster-recovery:test` — see `docs/STANDALONE_PRODUCTION.md`).

**B) BLOCKED_BY_CREDENTIAL** — all software/tests/docs finished, and the
only remaining gap is real Cloudflare access.

### Current status: BLOCKED — two separate gaps, not one

1. **No `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`** are present in
   this environment (checked by name only, per the rules — never printed).
2. **This sandbox's outbound network egress to `api.cloudflare.com` is
   blocked at the environment/organization policy level**, independent of
   credentials — confirmed with a direct read-only request that the proxy
   itself rejected with a policy denial (not a Cloudflare-side error). A
   token alone would not unblock this tool from *this* environment; the
   extractor needs to run somewhere with actual network access to
   `api.cloudflare.com` as well.

**The one human action that unblocks both at once:** run
`scripts/cloudflare-rescue.mjs` from a machine/environment that (a) can
reach `api.cloudflare.com` and (b) has `CLOUDFLARE_API_TOKEN` (scoped to
"Workers KV Storage: Read" only — no write/delete scopes needed) and
`CLOUDFLARE_ACCOUNT_ID` set as environment variables. Never paste the token
into chat or commit it anywhere. Everything else — extraction, import,
verification, and this documentation — is already built and tested end to
end against synthetic fixtures (`tests/storage/*cloudflare-rescue*`).
