const { runFeedPickPipeline } = require('../ingestion/feed-pipeline');

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
function text(value) { return String(value ?? '').trim(); }
function json(body, status = 200) { return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS }); }
function tokenFrom(request) { const bearer = text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token')); }
function sameText(left, right) { const a = text(left), b = text(right); if (!a || !b || a.length !== b.length) return false; let mismatch = 0; for (let i = 0; i < a.length; i += 1) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i); return mismatch === 0; }
async function readJson(request) { try { const body = await request.json(); return body && typeof body === 'object' && !Array.isArray(body) ? body : {}; } catch { return {}; } }

// Hard runtime guardrail, not merely an absence of a call site: this endpoint must NEVER be
// able to reach Telegram's API, regardless of what a future refactor of runFeedPickPipeline's
// dependency graph might accidentally wire in. Any attempted fetch to api.telegram.org throws
// immediately instead of silently succeeding.
function guardedFetch(realFetch) {
  return async (url, init) => {
    if (/api\.telegram\.org/i.test(String(url))) throw new Error('AUDIT_ONLY_MODE_BLOCKED_TELEGRAM_FETCH');
    return realFetch(url, init);
  };
}
// runFeedPickPipeline itself only ever writes its own shared preview cache
// (feed:ingestion:last-preview:v1) -- but that SAME key is read by
// governed-pick-review-cycle.js's pipelinePicks() as a fallback source of picks to hand off to
// the real Shadow Ledger + Telegram review cycle on a LATER cron tick. An audit-only scan run
// for analysis must never be able to seed that fallback and get real-notified after the fact,
// so writes to that exact key (or a Shadow Ledger / Telegram review record) are blocked.
// Deliberately narrow: the real provider-fetch path underneath (rate-limit/circuit-breaker
// state tracking) legitimately writes to the same LIVE_KV binding on every real request and
// does NOT defensively try/catch those writes (a real Cloudflare KV put essentially never
// throws) -- an earlier, blanket "block every put" version of this guard broke those writes
// and turned every real scan into a provider_error. Blocking only the specific risky keys
// preserves real rate-limit safety while still closing the one identified notification path.
const BLOCKED_KV_KEY_PATTERN = /^(feed:ingestion:last-preview:v1|betpro:shadow:picks:|betpro:telegram:review:)/;
function guardedKv(realKv) {
  if (!realKv) return realKv;
  return {
    get: (...args) => realKv.get(...args),
    getWithMetadata: realKv.getWithMetadata ? (...args) => realKv.getWithMetadata(...args) : undefined,
    list: realKv.list ? (...args) => realKv.list(...args) : undefined,
    put: async (key, value, options) => { if (BLOCKED_KV_KEY_PATTERN.test(String(key))) throw new Error('AUDIT_ONLY_MODE_BLOCKED_KV_WRITE'); return realKv.put(key, value, options); },
    delete: async (key) => { if (BLOCKED_KV_KEY_PATTERN.test(String(key))) throw new Error('AUDIT_ONLY_MODE_BLOCKED_KV_WRITE'); return realKv.delete(key); }
  };
}
function auditOnlySafety(result) {
  return {
    mode: 'AUDIT_ONLY_REAL_MARKET_SCAN',
    providerCallsExecuted: true,
    telegramPrivateSent: false,
    telegramFreeSent: false,
    telegramPremiumSent: false,
    shadowLedgerRecordsCreated: 0,
    callbacksProcessed: 0,
    notificationsSent: 0,
    humanReviewRequired: true,
    automaticApproval: false,
    automaticBetting: false,
    payments: false,
    externalEffectsExecuted: false,
    resultExternalEffects: result?.externalEffects || null
  };
}

async function handlePrematchAuditOnlyScan(request, env = {}, fetchImpl = fetch) {
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);
  if (request.method !== 'POST' && request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const body = request.method === 'POST' ? await readJson(request) : {};
  const url = new URL(request.url);
  const requestedProvider = text(body.requestedProvider) || text(url.searchParams.get('provider')) || 'auto';
  const runtimeEnv = { ...env, LIVE_KV: guardedKv(env.LIVE_KV) };
  const result = await runFeedPickPipeline({ env: runtimeEnv, source: 'remote', requestedProvider, allowRemote: true, fetchImpl: guardedFetch(fetchImpl) });
  return json({ ok: true, ...result, safety: auditOnlySafety(result) });
}

module.exports = { handlePrematchAuditOnlyScan, guardedFetch, guardedKv };
