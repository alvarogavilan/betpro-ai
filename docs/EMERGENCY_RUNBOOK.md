# BetPro AI Standalone — Emergency Runbook

Nine failure scenarios, each with DETECT / STOP / RECOVER / VERIFY steps.
Nothing here depends on Cloudflare. Every command referenced is a real
script built and tested in this repository — none of this is aspirational.

---

## 1. Servidor muerto (process/host down)

**DETECT**: `npm run watchdog:standalone` exits 1 with `FAIL: process (TCP connect)`; or `/health` unreachable.

**STOP**: Nothing to stop — the process is already down. Do not attempt automated restart loops without checking why it died first (`journalctl -u betpro-standalone` under systemd, or the process's own stdout/stderr log file).

**RECOVER**:
```bash
npm run db:status          # confirm the existing database is still intact
npm run start:standalone   # or restart the systemd/launchd unit
```
If the host itself is gone (disk lost, VM destroyed): see the disaster-recovery
procedure — `npm run disaster-recovery:test` is the exact rehearsed sequence
(restore the latest backup onto a fresh machine, see docs/STANDALONE_PRODUCTION.md
"Backup & Restore").

**VERIFY**: `npm run watchdog:standalone` exits 0. `curl localhost:8787/health` → 200.

---

## 2. DB corrupta (database corruption)

**DETECT**: `npm run db:status` reports `integrity.ok: false`, or `npm run watchdog:standalone` reports `FAIL: DB integrity`.

**STOP**: Stop the server immediately (`kill -TERM <pid>` / stop the service) — do not let it keep writing to a corrupted file.

**RECOVER**:
```bash
npm run verify:backup            # find and validate the most recent good backup
mv data/betpro-standalone.sqlite data/betpro-standalone.sqlite.corrupt-$(date +%s)  # never delete - move aside
cp backups/<latest-verified-backup>.sqlite data/betpro-standalone.sqlite
npm run db:status                # confirm the restored file is healthy
npm run start:standalone
```

**VERIFY**: `npm run db:status` → `integrity.ok: true`. `/ready` → 200. Compare row counts before/after via `GET /api/admin/system/status` if you captured them earlier.

---

## 3. Proveedor deportivo caído (a sports-data/odds provider is down)

**DETECT**: `GET /api/admin/system/status` shows `providers[].providerHealthy: false` for the affected provider, or a `scan-now` response reports `PROVIDER_UNAVAILABLE`/`REMOTE_NOT_CONFIRMED`.

**STOP**: Nothing to stop. BetPro already fails closed — it does **not** invent data when a provider is unreachable (this is enforced by the real, unmodified pipeline, not a workaround here).

**RECOVER**: There is no automated recovery for a third-party outage — BetPro correctly waits. If a second provider is configured (`BETPRO_THE_ODDS_API_KEY` and `ODDS_API_KEY`/`ODDS_API_IO_KEY` both set), the pipeline's existing fallback logic (`BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS`) may already route around it. Otherwise: wait for the provider, or add a second one via `.env`.

**VERIFY**: `GET /api/admin/system/status` shows `providerHealthy: true` again once the provider recovers; a subsequent `scan-now` no longer reports `PROVIDER_UNAVAILABLE`.

---

## 4. API key revocada (a provider key was revoked/expired)

**DETECT**: `scan-now` responses show repeated auth-shaped provider errors; `GET /api/admin/system/status` shows `providerConfigured: true` but `providerHealthy: false` persistently (not just transient).

**STOP**: Nothing to stop — the write/provider-call budgets already prevent runaway retries against a dead key.

**RECOVER**:
```bash
npm run config:check   # confirms the key is CONFIGURED (present) - it doesn't validate the key is still valid, only that a value exists
```
Rotate the key with the provider, update `.env`'s value, restart the server (`npm run start:standalone`) so the new value is picked up.

**VERIFY**: `npm run config:check` still shows `CONFIGURED`; a real `scan-now` no longer reports the auth failure.

---

## 5. Telegram caído (notification channel down)

**DETECT**: `GET /api/admin/system/status` → `publicationReady: false`, or a pick's `notificationStatus` is `NOTIFICATION_FAILED`.

**STOP**: Nothing to stop. By design (FASE N), Telegram failures never affect the Shadow Ledger — the pick is already durably stored before delivery is even attempted (verified in `test/core/publication-decoupling-audit.test.js`).

**RECOVER**: Fix the Telegram bot token/chat ID in `.env`, restart. No backfill needed — the record's `notificationStatus` updates in place once delivery is retried through the normal review flow; nothing was lost.

**VERIFY**: `GET /api/admin/system/status` → `publicationReady: true`. `scanReady` is unaffected throughout — this must never have been false because of Telegram.

---

## 6. Disco lleno (disk full / low free space)

**DETECT**: `npm run watchdog:standalone` reports `FAIL: free disk space`; `scan-now` returns `503 disk_space_limit_exceeded`.

**STOP**: New scans are already blocked automatically (FASE L, fail-closed) — nothing to manually stop.

**RECOVER**:
```bash
npm run rotate:backups            # prunes old backups under the retention policy - the most common disk hog
df -h $(dirname "$BETPRO_SQLITE_PATH")   # confirm space freed
```
**Never** delete `data/betpro-standalone.sqlite` or any backup file automatically or to "fix" space — only prune via `rotate:backups`'s policy, or move old backups to USB/NAS/another server (see docs/STANDALONE_PRODUCTION.md "Moving backups off this machine") and delete them locally only after confirming the copy.

**VERIFY**: `npm run watchdog:standalone` → `PASS: free disk space`. A `scan-now` call no longer returns `disk_space_limit_exceeded`.

---

## 7. Scan bloqueado (a scan is stuck / lock held)

**DETECT**: `scan-now` returns `409 scan_lock_held`; `GET /api/admin/system/status` → `scanLock.held: true` with an `expiresAt` in the past or far future.

**STOP**: Do not manually delete the lock row while a scan might genuinely still be running (real network-level cancellation via a timeout is already automatic — see FASE 1's abort mechanism).

**RECOVER**: Wait for `BETPRO_SCAN_LOCK_TTL_SECONDS` (default 300s) to elapse — the lock self-expires (proven under a real SIGKILL crash in `test/standalone/crash-restart.test.js`). If the process is confirmed dead (case 1) and you need it sooner, restarting the process does **not** clear a persisted lock by itself; only TTL expiry or the original holder's own release does. If truly stuck past TTL, that indicates a bug — do not manually edit the database; capture `GET /api/admin/system/status` output and investigate before intervening.

**VERIFY**: `GET /api/admin/system/status` → `scanLock.held: false`. A new `scan-now` call succeeds or reports a real (non-lock) status.

---

## 8. Backup antiguo (stale/missing backups)

**DETECT**: `npm run watchdog:standalone` reports `FAIL: last backup age`; `GET /api/admin/system/status` → `lastBackup.ageSeconds` unexpectedly large or `lastBackup.exists: false`.

**STOP**: Nothing to stop.

**RECOVER**:
```bash
npm run backup:standalone     # take one immediately
npm run verify:backup         # confirm it's actually restorable
```
If backups have been stale for a long time, also check whatever scheduler
(cron/systemd timer/launchd) is supposed to be calling `rotate:backups` —
this runbook's scripts never register a scheduler themselves (FASE I), so
a missing schedule is an operator setup gap, not a code bug.

**VERIFY**: `npm run watchdog:standalone` → `PASS: last backup age`.

---

## 9. Internet caído (no outbound network)

**DETECT**: Every provider call fails; `GET /health`/`GET /ready` still work locally (they never require network).

**STOP**: Nothing to stop — provider-call and write budgets already prevent a retry storm while offline.

**RECOVER**: There is nothing to "recover" locally — BetPro's own health/readiness/status endpoints, and read access to already-stored historical data, all keep working with zero outbound network (proven in FASE R's sovereignty test — see `test/standalone/sovereignty.test.js`). Wait for connectivity to return; no data is lost or corrupted by an outage, since every write is local-first (SQLite) and no operation depends on a remote session being held open.

**VERIFY**: Once connectivity returns, `GET /api/admin/system/status` shows provider health recovering; a real `scan-now` succeeds again.

---

## General principles behind every recovery above

- **Never delete data to "solve" a problem** — move it aside, or prune only via the documented, tested retention policy (`rotate:backups`).
- **Fail closed, not silent** — every one of these scenarios is detected by an explicit check (watchdog, `/ready`, `system/status`, or a scan's own error code), never inferred after the fact from missing picks.
- **Nothing here requires Cloudflare** at any step, per `docs/INDEPENDENCE_AUDIT.md`.
