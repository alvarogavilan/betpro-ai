// BetPro AI - standalone, Cloudflare-independent production server.
//
// Runs the SAME sports-intelligence/pick-generation code already deployed
// on Cloudflare Workers (root worker.js, untouched) on plain Node, with:
//   - env.LIVE_KV replaced by a local SQLite-backed store instead of a
//     Cloudflare KV binding (src/storage/sqlite-kv-namespace.js),
//   - a hard write budget on that store (src/storage/write-budget-guard.js),
//   - a hard outbound-provider-call budget for the scan cycle, with real
//     network-level cancellation on timeout
//     (src/standalone/provider-call-budget.js, src/standalone/abortable-cycle.js),
//   - a scan lock so two /api/admin/picks/scan-now calls can never run
//     concurrently, and a timed-out cycle is never left to overlap with a
//     new one (src/standalone/scan-lock.js),
//   - a request timeout and a global kill switch,
//   - a hard, unconditional override of every automation/auto-publish flag
//     for this lane - PENDING_HUMAN_REVIEW is the only possible outcome.
//
// No Wrangler, no Cloudflare account, no Durable Objects, no Cloudflare
// cron are required to run this. See docs/STANDALONE_PRODUCTION.md.
//
// Start with: npm run start:standalone
'use strict';

import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import worker from '../../worker.js';
import { SqliteKVNamespace } from '../storage/sqlite-kv-namespace.js';
import { withWriteBudget, WriteBudgetExceededError } from '../storage/write-budget-guard.js';
import { beginProviderCallCycle, ProviderCallBudgetExceededError, ProviderCycleAbortedError } from './provider-call-budget.js';
import { runAbortableCycle } from './abortable-cycle.js';
import { ScanLock, ScanLockHeldError } from './scan-lock.js';
import { readinessLevels } from './config-check.js';
import { buildProviderRegistryFromEnv } from '../core/adapters/index.js';

const PROCESS_START_MS = Date.now();

const PORT = Number(process.env.BETPRO_STANDALONE_PORT || 8787);
const HOST = process.env.BETPRO_STANDALONE_HOST || '0.0.0.0';
const DB_PATH = process.env.BETPRO_SQLITE_PATH || path.resolve(process.cwd(), 'data/betpro-standalone.sqlite');

// P0-3/4/5 (hardening review): lowered from the original 200/40/5 defaults.
// Raise only after real measurement of a real cycle's needs - not before.
const MAX_WRITES_PER_CYCLE = positiveInt(process.env.BETPRO_MAX_WRITES_PER_CYCLE, 50);
const MAX_PROVIDER_CALLS_PER_CYCLE = positiveInt(process.env.BETPRO_MAX_PROVIDER_CALLS_PER_CYCLE, 10);
const MAX_CANDIDATES_PER_CYCLE = positiveInt(process.env.BETPRO_MAX_CANDIDATES_PER_CYCLE, 3);
const SCAN_LOCK_TTL_SECONDS = positiveInt(process.env.BETPRO_SCAN_LOCK_TTL_SECONDS, 300);
const REQUEST_TIMEOUT_MS = positiveInt(process.env.BETPRO_REQUEST_TIMEOUT_MS, 45000);

// P0-13: hard ceilings on the HTTP layer itself.
const MAX_BODY_BYTES = positiveInt(process.env.BETPRO_MAX_BODY_BYTES, 262144); // 256 KiB - this API never needs more.
const HEADERS_TIMEOUT_MS = positiveInt(process.env.BETPRO_HEADERS_TIMEOUT_MS, 10000);
const REQUEST_READ_TIMEOUT_MS = positiveInt(process.env.BETPRO_SOCKET_TIMEOUT_MS, 60000);

// FASE L: additional cost/resource circuit breakers. BETPRO_MAX_SCAN_DURATION_MS
// is an explicit alias for REQUEST_TIMEOUT_MS (same enforcement mechanism,
// see runAbortableCycle below) - kept as a distinct env var name because
// the hardening spec names it separately, but there is only one timeout
// clock, not two independent ones.
const MAX_DB_SIZE_MB = positiveInt(process.env.BETPRO_MAX_DB_SIZE_MB, 500);
const MIN_FREE_DISK_MB = positiveInt(process.env.BETPRO_MIN_FREE_DISK_MB, 200);
const MAX_SCAN_DURATION_MS = positiveInt(process.env.BETPRO_MAX_SCAN_DURATION_MS, REQUEST_TIMEOUT_MS);

function positiveInt(raw, fallback) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** Read-only. Returns {ok, dbSizeMb, freeDiskMb, reason} - never deletes anything, ever. */
function checkResourceLimits() {
  // In WAL mode, recent writes live in the -wal sidecar file until a
  // checkpoint folds them into the main file - measuring only DB_PATH
  // itself undercounts real disk usage, sometimes drastically right after
  // a burst of writes. Sum the main file and its WAL/SHM sidecars for an
  // accurate total footprint.
  let dbSizeMb = 0;
  try {
    for (const candidate of [DB_PATH, `${DB_PATH}-wal`, `${DB_PATH}-shm`]) {
      if (fs.existsSync(candidate)) dbSizeMb += fs.statSync(candidate).size / (1024 * 1024);
    }
  } catch {
    dbSizeMb = 0;
  }
  if (dbSizeMb > MAX_DB_SIZE_MB) {
    return { ok: false, reason: 'db_size_limit_exceeded', dbSizeMb, maxDbSizeMb: MAX_DB_SIZE_MB, freeDiskMb: null };
  }

  let freeDiskMb = null;
  try {
    const stats = fs.statfsSync(path.dirname(DB_PATH));
    freeDiskMb = (stats.bavail * stats.bsize) / (1024 * 1024);
  } catch {
    freeDiskMb = null; // statfsSync unsupported on this platform - do not fail closed on an unknown, only on a known-bad value
  }
  if (freeDiskMb !== null && freeDiskMb < MIN_FREE_DISK_MB) {
    return { ok: false, reason: 'disk_space_limit_exceeded', dbSizeMb, freeDiskMb, minFreeDiskMb: MIN_FREE_DISK_MB };
  }

  return { ok: true, dbSizeMb, freeDiskMb, maxDbSizeMb: MAX_DB_SIZE_MB, minFreeDiskMb: MIN_FREE_DISK_MB };
}

function globalKillSwitchEngaged() {
  const raw = String(process.env.BETPRO_GLOBAL_KILL_SWITCH || '').trim().toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'on';
}

// --- storage: one SQLite file backs both the KV replacement and the scan lock. ---
const rawKv = new SqliteKVNamespace(DB_PATH);
// The scan lock deliberately bypasses the write budget (see scan-lock.js) -
// it is exactly one row per acquire/release and must never itself be
// starved by candidate writes spending the budget first.
const scanLock = new ScanLock(rawKv, { lockTtlSeconds: SCAN_LOCK_TTL_SECONDS });
const budgetedKv = withWriteBudget(rawKv, { maxWritesPerCycle: MAX_WRITES_PER_CYCLE });

// P0-6: hard, unconditional overrides for this lane. Deliberately NOT
// `env.X = env.X || 'false'` - that pattern lets an operator's own
// process.env value of 'true' win. These assignments always win, even
// over an explicit 'true' set elsewhere, because this lane's one and only
// allowed outcome is PENDING_HUMAN_REVIEW - never automated publication,
// settlement, or scheduled execution.
const HARD_DISABLED_AUTOMATION_FLAGS = Object.freeze({
  BETPRO_CRON_ENABLED: 'false',
  BETPRO_LEGACY_CRON_ENABLED: 'false',
  BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'false',
  BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED: 'false',
  BETPRO_AUTO_SETTLEMENT_ENABLED: 'false',
  BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'false',
  BETPRO_LIVE_DIRECT_PUBLICATION_ENABLED: 'false',
});

function buildStandaloneEnv() {
  // Pass every BETPRO_/TELEGRAM_ configuration value straight through from
  // process.env (this is where operator secrets - admin token, provider
  // API keys, Telegram bot token - live for the standalone deployment; see
  // .env.example). LIVE_KV is the only binding actually replaced.
  const env = { ...process.env, LIVE_KV: budgetedKv, BETPRO_MEMORY: budgetedKv };
  if (MAX_CANDIDATES_PER_CYCLE) {
    env.BETPRO_LIVE_SCAN_LIMIT = env.BETPRO_LIVE_SCAN_LIMIT || String(MAX_CANDIDATES_PER_CYCLE);
    env.BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE = env.BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE || String(MAX_CANDIDATES_PER_CYCLE);
  }
  for (const [key, value] of Object.entries(HARD_DISABLED_AUTOMATION_FLAGS)) {
    env[key] = value;
  }
  return env;
}

const SECURITY_HEADERS = Object.freeze({
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
});

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY_HEADERS },
  });
}

function adminTokenFromRequest(request) {
  const bearer = String(request.headers.get('authorization') || '').trim();
  if (bearer.toLowerCase().startsWith('bearer ')) return bearer.slice(7).trim();
  return String(request.headers.get('x-admin-token') || '').trim();
}

function sameText(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (!left || !right || left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i += 1) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

function adminAuthorized(request, env) {
  return sameText(adminTokenFromRequest(request), env.BETPRO_ADMIN_TOKEN);
}

// A stub ExecutionContext. The two routes this server exposes
// (/api/admin/picks/scan-now, /api/operations/pick-status) never call
// ctx.waitUntil/ctx.passThroughOnException - confirmed by reading
// worker-router-base.js - so this only exists so a future route on the
// shared worker.fetch() dispatcher does not crash for lack of one.
function buildExecutionContext() {
  return {
    waitUntil(promise) {
      Promise.resolve(promise).catch((err) => {
        console.error('[betpro-standalone] unhandled ctx.waitUntil rejection:', err?.message || err);
      });
    },
    passThroughOnException() {},
  };
}

async function handleScanNow(request, env) {
  if (globalKillSwitchEngaged()) {
    return jsonResponse({ ok: false, error: 'global_kill_switch_engaged', safety: { dryRun: true, humanReviewRequired: true } }, 503);
  }
  if (!adminAuthorized(request, env)) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }

  // FASE L: fail closed BEFORE acquiring the lock or doing any work if the
  // database is over its size ceiling or free disk is too low. Never
  // deletes data to "fix" this automatically - an operator must act.
  const resources = checkResourceLimits();
  if (!resources.ok) {
    return jsonResponse({ ok: false, error: resources.reason, ...resources }, 503);
  }

  let release;
  try {
    release = await scanLock.acquire(`standalone-${process.pid}-${Date.now()}`);
  } catch (err) {
    if (err instanceof ScanLockHeldError) {
      return jsonResponse({ ok: false, error: 'scan_lock_held', code: err.code, heldBy: err.heldBy, expiresAt: err.expiresAt }, 409);
    }
    throw err;
  }

  budgetedKv.resetWriteBudget();
  const ctx = buildExecutionContext();
  const controller = new AbortController();
  const cycle = beginProviderCallCycle({ maxProviderCallsPerCycle: MAX_PROVIDER_CALLS_PER_CYCLE, signal: controller.signal });

  const raced = await runAbortableCycle(() => worker.fetch(request, env, ctx), {
    timeoutMs: MAX_SCAN_DURATION_MS,
    controller,
    // P0-1: on timeout, abort in-flight/future outbound calls for this
    // cycle immediately - real network-level cancellation via the
    // AbortSignal merged into every fetch() the cycle makes, plus an
    // explicit refusal of any further call even if it doesn't check the
    // signal itself.
    onTimeout: () => cycle.abort(),
  });

  if (raced.timedOut) {
    // Do NOT release the lock or end the provider-call cycle yet - the
    // original worker.fetch() call may still be running (JS cannot force-
    // kill a promise). We have stopped it from completing further outbound
    // network calls (onTimeout above); we now drain it in the background
    // and release the lock only once it truly settles, so a new scan can
    // never overlap with this one's leftover work.
    raced.drain.then(
      () => {
        cycle.end();
        console.log(`[betpro-standalone] background drain of timed-out scan cycle finished (ok) - releasing scan lock now`);
      },
      (err) => {
        cycle.end();
        console.error(`[betpro-standalone] background drain of timed-out scan cycle finished (error) - releasing scan lock now:`, err?.code || err?.message || 'unknown_error');
      }
    ).finally(() => release());
    return jsonResponse(
      {
        ok: false,
        error: 'request_timeout',
        message: `REQUEST_TIMEOUT: scan-now exceeded ${MAX_SCAN_DURATION_MS}ms. The underlying cycle was aborted and is draining in the background - a new scan is blocked (scan_lock_held) until it fully settles.`,
      },
      504
    );
  }

  try {
    if (!raced.ok) throw raced.error;
    const response = raced.value;
    let body = null;
    try {
      body = await response.clone().json();
    } catch {
      return response;
    }
    return jsonResponse(
      {
        ...body,
        costSafety: { writeBudget: budgetedKv.writeBudgetStatus(), ...cycle.stats() },
      },
      response.status
    );
  } catch (err) {
    if (err instanceof WriteBudgetExceededError) {
      return jsonResponse({ ok: false, error: 'write_budget_exceeded', code: err.code, writesAttempted: err.writesAttempted, maxWritesPerCycle: err.maxWritesPerCycle }, 503);
    }
    if (err instanceof ProviderCallBudgetExceededError) {
      return jsonResponse({ ok: false, error: 'provider_call_budget_exceeded', code: err.code, callsAttempted: err.callsAttempted, maxProviderCallsPerCycle: err.maxProviderCallsPerCycle }, 503);
    }
    if (err instanceof ProviderCycleAbortedError) {
      return jsonResponse({ ok: false, error: 'provider_cycle_aborted', code: err.code }, 503);
    }
    // No stack trace, no raw error object to the client - log the detail
    // server-side only, return a generic coded error to the caller.
    console.error('[betpro-standalone] scan-now failed:', err?.message || err);
    return jsonResponse({ ok: false, error: 'scan_failed' }, 500);
  } finally {
    cycle.end();
    await release();
  }
}

async function handlePickStatus(request, env) {
  if (!adminAuthorized(request, env)) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }
  const target = new URL(request.url);
  target.pathname = '/api/operations/pick-status';
  target.search = '';
  const ctx = buildExecutionContext();
  const upstream = new Request(target.toString(), { method: 'GET', headers: request.headers });
  const response = await worker.fetch(upstream, env, ctx);
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

async function handleHealth() {
  return jsonResponse({ ok: true, status: 'healthy', service: 'betpro-ai-standalone', cloudflareRequired: false, timestamp: new Date().toISOString() });
}

async function handleReady(env) {
  // P0-13: read-only - must never write a row on every health probe.
  // FASE E: serviceReady/scanReady/publicationReady are reported
  // separately and NEVER collapsed into one boolean - a missing OPTIONAL
  // credential (a provider key, Telegram) must never be indistinguishable
  // from the service itself being broken. The HTTP status code reflects
  // serviceReady only (the signal a watchdog/load balancer needs); callers
  // that care whether a real scan can run must check scanReady explicitly.
  const checks = {
    adminTokenConfigured: Boolean(env.BETPRO_ADMIN_TOKEN),
    sqliteReadable: false,
  };
  try {
    checks.sqliteReadable = rawKv.ping() === true;
  } catch {
    checks.sqliteReadable = false;
  }
  const serviceReady = checks.sqliteReadable === true;
  const levels = readinessLevels(env);

  return jsonResponse(
    {
      ok: serviceReady,
      status: serviceReady ? 'ready' : 'not_ready',
      checks,
      serviceReady,
      scanReady: levels.scanReady,
      publicationReady: levels.publicationReady,
      scanReadyReasons: levels.reasons.scanReady,
      publicationReadyReasons: levels.reasons.publicationReady,
      cloudflareRequired: false,
    },
    serviceReady ? 200 : 503
  );
}

async function handleRoot() {
  return jsonResponse({
    ok: true,
    service: 'betpro-ai-standalone',
    cloudflareRequired: false,
    endpoints: ['GET /health', 'GET /ready', 'POST /api/admin/picks/scan-now', 'GET /api/admin/picks/status', 'GET /api/admin/system/status'],
    safety: { autoBetting: false, autoPublication: false, humanReviewRequired: true, bookmaker: 'bet365-only', minimumOdds: 1.4 },
  });
}

function latestBackupInfo() {
  const backupDir = process.env.BETPRO_BACKUP_DIR || path.resolve(process.cwd(), 'backups');
  try {
    const files = fs.readdirSync(backupDir).filter((name) => name.endsWith('.sqlite'));
    if (!files.length) return { exists: false, ageSeconds: null, path: null };
    let newest = null;
    for (const name of files) {
      const stat = fs.statSync(path.join(backupDir, name));
      if (!newest || stat.mtimeMs > newest.mtimeMs) newest = { name, mtimeMs: stat.mtimeMs };
    }
    return { exists: true, ageSeconds: Math.floor((Date.now() - newest.mtimeMs) / 1000), path: path.join(backupDir, newest.name) };
  } catch {
    return { exists: false, ageSeconds: null, path: null };
  }
}

/**
 * FASE K: GET /api/admin/system/status - local observability, admin-token
 * gated, SECRET-FREE. Never returns a token, API key, or any value that
 * could be replayed as a credential - only booleans/counts/timestamps.
 */
async function handleSystemStatus(request, env) {
  if (!adminAuthorized(request, env)) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }

  const schema = rawKv.schemaStatus();
  const integrity = rawKv.integrityCheck();
  const resources = checkResourceLimits();
  const levels = readinessLevels(env);
  const lockStatus = await scanLock.status();
  const registry = buildProviderRegistryFromEnv(env);

  return jsonResponse({
    ok: true,
    uptimeSeconds: Math.floor((Date.now() - PROCESS_START_MS) / 1000),
    version: { node: process.version, betproStandalone: '1.0.0' },
    cloudflareRequired: false,
    db: {
      sizeMb: Math.round(resources.dbSizeMb * 100) / 100,
      rowCount: rawKv.size(),
      schemaVersion: schema.schemaVersion,
      migrationStatus: schema.migrationStatus,
      integrityOk: integrity.ok,
    },
    disk: { freeMb: resources.freeDiskMb === null ? null : Math.round(resources.freeDiskMb) },
    lastBackup: latestBackupInfo(),
    costSafety: {
      maxWritesPerCycle: MAX_WRITES_PER_CYCLE,
      maxProviderCallsPerCycle: MAX_PROVIDER_CALLS_PER_CYCLE,
      maxCandidatesPerCycle: MAX_CANDIDATES_PER_CYCLE,
      maxDbSizeMb: MAX_DB_SIZE_MB,
      minFreeDiskMb: MIN_FREE_DISK_MB,
      maxScanDurationMs: MAX_SCAN_DURATION_MS,
      scanLockTtlSeconds: SCAN_LOCK_TTL_SECONDS,
    },
    globalKillSwitchEngaged: globalKillSwitchEngaged(),
    scanLock: { held: lockStatus.held === true, expiresAt: lockStatus.expiresAt || null },
    providers: registry.list().map((p) => ({ name: p.name, providerConfigured: p.providerConfigured, providerHealthy: p.providerHealthy, capabilities: p.capabilities })),
    serviceReady: true,
    scanReady: levels.scanReady,
    publicationReady: levels.publicationReady,
  });
}

class BodyTooLargeError extends Error {
  constructor(limit) {
    super(`request body exceeded ${limit} bytes`);
    this.name = 'BodyTooLargeError';
  }
}

async function nodeRequestToFetchRequest(req) {
  const url = `http://${req.headers.host || `${HOST}:${PORT}`}${req.url}`;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) headers.set(key, value.join(', '));
    else if (value !== undefined) headers.set(key, value);
  }
  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        throw new BodyTooLargeError(MAX_BODY_BYTES);
      }
      chunks.push(chunk);
    }
    body = chunks.length ? Buffer.concat(chunks) : undefined;
  }
  return new Request(url, { method: req.method, headers, body });
}

async function sendFetchResponse(res, response) {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  if (!res.hasHeader('x-content-type-options')) res.setHeader('x-content-type-options', 'nosniff');
  const buf = Buffer.from(await response.arrayBuffer());
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  try {
    let request;
    try {
      request = await nodeRequestToFetchRequest(req);
    } catch (err) {
      if (err instanceof BodyTooLargeError) {
        await sendFetchResponse(res, jsonResponse({ ok: false, error: 'payload_too_large' }, 413));
        return;
      }
      throw err;
    }
    const url = new URL(request.url);
    const env = buildStandaloneEnv();

    let response;
    if (url.pathname === '/health' && request.method === 'GET') response = await handleHealth();
    else if (url.pathname === '/ready' && request.method === 'GET') response = await handleReady(env);
    else if (url.pathname === '/' && request.method === 'GET') response = await handleRoot();
    else if (url.pathname === '/api/admin/picks/scan-now' && request.method === 'POST') response = await handleScanNow(request, env);
    else if (url.pathname === '/api/admin/picks/status' && request.method === 'GET') response = await handlePickStatus(request, env);
    else if (url.pathname === '/api/admin/system/status' && request.method === 'GET') response = await handleSystemStatus(request, env);
    else response = jsonResponse({ ok: false, error: 'not_found' }, 404);

    await sendFetchResponse(res, response);
  } catch (err) {
    // P0-13: no stack trace, no error detail to the client - ever.
    console.error('[betpro-standalone] request handler crashed:', err?.message || err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
    }
    res.end(JSON.stringify({ ok: false, error: 'internal_error' }));
  }
});

// P0-13: bound how long we wait for headers and for the whole request.
server.headersTimeout = HEADERS_TIMEOUT_MS;
server.requestTimeout = REQUEST_READ_TIMEOUT_MS;

server.listen(PORT, HOST, () => {
  console.log(`[betpro-standalone] listening on http://${HOST}:${PORT}`);
  console.log(`[betpro-standalone] sqlite store: ${DB_PATH}`);
  console.log('[betpro-standalone] Cloudflare NOT required for this process.');
  console.log(`[betpro-standalone] cost safety: MAX_WRITES_PER_CYCLE=${MAX_WRITES_PER_CYCLE} MAX_PROVIDER_CALLS_PER_CYCLE=${MAX_PROVIDER_CALLS_PER_CYCLE} MAX_CANDIDATES_PER_CYCLE=${MAX_CANDIDATES_PER_CYCLE} SCAN_LOCK_TTL_SECONDS=${SCAN_LOCK_TTL_SECONDS} REQUEST_TIMEOUT_MS=${REQUEST_TIMEOUT_MS} MAX_BODY_BYTES=${MAX_BODY_BYTES}`);
  if (globalKillSwitchEngaged()) console.warn('[betpro-standalone] GLOBAL_KILL_SWITCH is ENGAGED - scan-now will refuse all requests until BETPRO_GLOBAL_KILL_SWITCH is unset.');
});

// P0-13: graceful shutdown - stop accepting new connections, let in-flight
// ones finish, then close the SQLite handle cleanly before exiting.
let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[betpro-standalone] received ${signal}, shutting down gracefully...`);
  server.close(() => {
    try {
      rawKv.close();
    } catch (err) {
      console.error('[betpro-standalone] error closing sqlite on shutdown:', err?.message || err);
    }
    process.exit(0);
  });
  // Do not hang forever waiting for stubborn connections.
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export default server;
