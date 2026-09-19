// BetPro AI - standalone, Cloudflare-independent production server.
//
// Runs the SAME sports-intelligence/pick-generation code already deployed
// on Cloudflare Workers (root worker.js, untouched) on plain Node, with:
//   - env.LIVE_KV replaced by a local SQLite-backed store instead of a
//     Cloudflare KV binding (src/storage/sqlite-kv-namespace.js),
//   - a hard write budget on that store (src/storage/write-budget-guard.js),
//   - a hard outbound-provider-call budget for the scan cycle
//     (src/standalone/provider-call-budget.js),
//   - a scan lock so two /api/admin/picks/scan-now calls can never run
//     concurrently (src/standalone/scan-lock.js),
//   - a request timeout and a global kill switch.
//
// No Wrangler, no Cloudflare account, no Durable Objects, no Cloudflare
// cron are required to run this. See docs/STANDALONE_PRODUCTION.md.
//
// Start with: npm run start:standalone
'use strict';

import http from 'node:http';
import path from 'node:path';
import worker from '../../worker.js';
import { SqliteKVNamespace } from '../storage/sqlite-kv-namespace.js';
import { withWriteBudget, WriteBudgetExceededError } from '../storage/write-budget-guard.js';
import { withProviderCallBudget, ProviderCallBudgetExceededError } from './provider-call-budget.js';
import { ScanLock, ScanLockHeldError } from './scan-lock.js';

const PORT = Number(process.env.BETPRO_STANDALONE_PORT || 8787);
const HOST = process.env.BETPRO_STANDALONE_HOST || '0.0.0.0';
const DB_PATH = process.env.BETPRO_SQLITE_PATH || path.resolve(process.cwd(), 'data/betpro-standalone.sqlite');

const MAX_WRITES_PER_CYCLE = positiveInt(process.env.BETPRO_MAX_WRITES_PER_CYCLE, 200);
const MAX_PROVIDER_CALLS_PER_CYCLE = positiveInt(process.env.BETPRO_MAX_PROVIDER_CALLS_PER_CYCLE, 40);
const MAX_CANDIDATES_PER_CYCLE = positiveInt(process.env.BETPRO_MAX_CANDIDATES_PER_CYCLE, 5);
const SCAN_LOCK_TTL_SECONDS = positiveInt(process.env.BETPRO_SCAN_LOCK_TTL_SECONDS, 300);
const REQUEST_TIMEOUT_MS = positiveInt(process.env.BETPRO_REQUEST_TIMEOUT_MS, 45000);

function positiveInt(raw, fallback) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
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

function buildEnv() {
  // Pass every BETPRO_/TELEGRAM_ configuration value straight through from
  // process.env (this is where operator secrets - admin token, provider
  // API keys, Telegram bot token - live for the standalone deployment; see
  // .env.example). LIVE_KV is the only binding actually replaced.
  const env = { ...process.env, LIVE_KV: budgetedKv, BETPRO_MEMORY: budgetedKv };
  if (MAX_CANDIDATES_PER_CYCLE) {
    env.BETPRO_LIVE_SCAN_LIMIT = env.BETPRO_LIVE_SCAN_LIMIT || String(MAX_CANDIDATES_PER_CYCLE);
    env.BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE = env.BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE || String(MAX_CANDIDATES_PER_CYCLE);
  }
  return env;
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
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
        console.error('[betpro-standalone] unhandled ctx.waitUntil rejection:', err);
      });
    },
    passThroughOnException() {},
  };
}

async function withTimeout(promise, ms, onTimeoutMessage) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(onTimeoutMessage)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function handleScanNow(request, env) {
  if (globalKillSwitchEngaged()) {
    return jsonResponse({ ok: false, error: 'global_kill_switch_engaged', safety: { dryRun: true, humanReviewRequired: true } }, 503);
  }
  if (!adminAuthorized(request, env)) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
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

  try {
    const { result: response, providerCallsUsed } = await withProviderCallBudget(
      () => withTimeout(worker.fetch(request, env, ctx), REQUEST_TIMEOUT_MS, `REQUEST_TIMEOUT: scan-now exceeded ${REQUEST_TIMEOUT_MS}ms`),
      { maxProviderCallsPerCycle: MAX_PROVIDER_CALLS_PER_CYCLE }
    );
    let body = null;
    try {
      body = await response.clone().json();
    } catch {
      return response;
    }
    return jsonResponse(
      { ...body, costSafety: { writeBudget: budgetedKv.writeBudgetStatus(), providerCallsUsed, maxProviderCallsPerCycle: MAX_PROVIDER_CALLS_PER_CYCLE } },
      response.status
    );
  } catch (err) {
    if (err instanceof WriteBudgetExceededError) {
      return jsonResponse({ ok: false, error: 'write_budget_exceeded', code: err.code, writesAttempted: err.writesAttempted, maxWritesPerCycle: err.maxWritesPerCycle }, 503);
    }
    if (err instanceof ProviderCallBudgetExceededError) {
      return jsonResponse({ ok: false, error: 'provider_call_budget_exceeded', code: err.code, callsAttempted: err.callsAttempted, maxProviderCallsPerCycle: err.maxProviderCallsPerCycle }, 503);
    }
    if (String(err?.message || '').startsWith('REQUEST_TIMEOUT')) {
      return jsonResponse({ ok: false, error: 'request_timeout', message: err.message }, 504);
    }
    console.error('[betpro-standalone] scan-now failed:', err);
    return jsonResponse({ ok: false, error: 'scan_failed', message: String(err?.message || err) }, 500);
  } finally {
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
  return worker.fetch(upstream, env, ctx);
}

async function handleHealth() {
  return jsonResponse({ ok: true, status: 'healthy', service: 'betpro-ai-standalone', cloudflareRequired: false, timestamp: new Date().toISOString() });
}

async function handleReady(env) {
  const checks = {
    adminTokenConfigured: Boolean(env.BETPRO_ADMIN_TOKEN),
    sqliteWritable: false,
    scanLockReadable: false,
  };
  try {
    await rawKv.put('betpro:standalone:readiness-probe:v1', String(Date.now()), { expirationTtl: 60 });
    checks.sqliteWritable = true;
  } catch {
    checks.sqliteWritable = false;
  }
  try {
    await scanLock.status();
    checks.scanLockReadable = true;
  } catch {
    checks.scanLockReadable = false;
  }
  const ready = Object.values(checks).every(Boolean);
  return jsonResponse({ ok: ready, status: ready ? 'ready' : 'not_ready', checks, cloudflareRequired: false }, ready ? 200 : 503);
}

async function handleRoot() {
  return jsonResponse({
    ok: true,
    service: 'betpro-ai-standalone',
    cloudflareRequired: false,
    endpoints: ['GET /health', 'GET /ready', 'POST /api/admin/picks/scan-now', 'GET /api/admin/picks/status'],
    safety: { autoBetting: false, autoPublication: false, humanReviewRequired: true, bookmaker: 'bet365-only', minimumOdds: 1.4 },
  });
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
    for await (const chunk of req) chunks.push(chunk);
    body = chunks.length ? Buffer.concat(chunks) : undefined;
  }
  return new Request(url, { method: req.method, headers, body });
}

async function sendFetchResponse(res, response) {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  const buf = Buffer.from(await response.arrayBuffer());
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  try {
    const request = await nodeRequestToFetchRequest(req);
    const url = new URL(request.url);
    const env = buildEnv();

    let response;
    if (url.pathname === '/health' && request.method === 'GET') response = await handleHealth();
    else if (url.pathname === '/ready' && request.method === 'GET') response = await handleReady(env);
    else if (url.pathname === '/' && request.method === 'GET') response = await handleRoot();
    else if (url.pathname === '/api/admin/picks/scan-now' && request.method === 'POST') response = await handleScanNow(request, env);
    else if (url.pathname === '/api/admin/picks/status' && request.method === 'GET') response = await handlePickStatus(request, env);
    else response = jsonResponse({ ok: false, error: 'not_found' }, 404);

    await sendFetchResponse(res, response);
  } catch (err) {
    console.error('[betpro-standalone] request handler crashed:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify({ ok: false, error: 'internal_error', message: String(err?.message || err) }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[betpro-standalone] listening on http://${HOST}:${PORT}`);
  console.log(`[betpro-standalone] sqlite store: ${DB_PATH}`);
  console.log('[betpro-standalone] Cloudflare NOT required for this process.');
  console.log(`[betpro-standalone] cost safety: MAX_WRITES_PER_CYCLE=${MAX_WRITES_PER_CYCLE} MAX_PROVIDER_CALLS_PER_CYCLE=${MAX_PROVIDER_CALLS_PER_CYCLE} MAX_CANDIDATES_PER_CYCLE=${MAX_CANDIDATES_PER_CYCLE} SCAN_LOCK_TTL_SECONDS=${SCAN_LOCK_TTL_SECONDS} REQUEST_TIMEOUT_MS=${REQUEST_TIMEOUT_MS}`);
  if (globalKillSwitchEngaged()) console.warn('[betpro-standalone] GLOBAL_KILL_SWITCH is ENGAGED - scan-now will refuse all requests until BETPRO_GLOBAL_KILL_SWITCH is unset.');
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));

export default server;
