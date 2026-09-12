import { runFootballBlindWalkforwardBacktest } from '../intelligence/football-blind-walkforward-backtest.js';

// P0 2026-09-12 (explicit CEO request): admin surface for the real, chronological, no-look-ahead
// football probability/outcome backtest -- reads only fixtures already collected by
// global-football-backfill.js (real API-Football results, never fabricated), never touches
// Telegram/X/betting. Mirrors historical-backfill-admin.js's admin-auth pattern.

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const REPORT_KEY = 'intelligence:football-blind-backtest:v1:latest';
const MAX_COMPETITION_SEASONS_PER_RUN = 10;

function json(body, status = 200) { return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS }); }
function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value : []; }

function timingSafeEqualText(left, right) {
  const a = text(left), b = text(right);
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
function suppliedToken(request) {
  const authorization = text(request.headers.get('authorization'));
  const bearer = authorization.toLowerCase().startsWith('bearer ') ? authorization.slice(7).trim() : '';
  return text(request.headers.get('x-admin-token')) || bearer;
}
function authorizeBacktestAdmin(request, env = {}) {
  const configured = text(env.BETPRO_ADMIN_TOKEN);
  if (!configured) return { ok: false, status: 503, error: 'admin_token_not_configured' };
  if (!timingSafeEqualText(suppliedToken(request), configured)) return { ok: false, status: 401, error: 'unauthorized' };
  return { ok: true };
}
async function bodyJson(request) { try { return await request.json(); } catch { return {}; } }
function safeCompetitionSeasons(body = {}) {
  return list(body.competitionSeasons).map(item => ({ competitionId: text(item?.competitionId), season: text(item?.season) }))
    .filter(item => item.competitionId && item.season).slice(0, MAX_COMPETITION_SEASONS_PER_RUN);
}
function safeOptions(body = {}) {
  return {
    minSample: Math.max(1, Math.min(200, Number(body.minSample) || 8)),
    minTrain: Math.max(1, Math.min(1000, Number(body.minTrain) || 30)),
    minHoldout: Math.max(1, Math.min(500, Number(body.minHoldout) || 10)),
    holdoutFraction: Math.max(0.05, Math.min(0.5, Number(body.holdoutFraction) || 0.2))
  };
}
async function readReport(env) {
  const store = env?.LIVE_KV || env?.BETPRO_MEMORY;
  if (!store?.get) return null;
  try { const raw = await store.get(REPORT_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
async function persistReport(env, report) {
  const store = env?.LIVE_KV || env?.BETPRO_MEMORY;
  if (store?.put) await store.put(REPORT_KEY, JSON.stringify(report), { expirationTtl: 60 * 60 * 24 * 30 });
}

export async function handleFootballBlindBacktestAdmin(request, env = {}) {
  const url = new URL(request.url);
  const auth = authorizeBacktestAdmin(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const safety = { publish: false, telegram: false, x: false, betting: false, payments: false, humanReviewRequired: false, priceAware: false };

  try {
    if (request.method === 'POST' && url.pathname === '/api/admin/backtest/football/run') {
      const body = await bodyJson(request);
      const competitionSeasons = safeCompetitionSeasons(body);
      if (!competitionSeasons.length) return json({ ok: false, error: 'at_least_one_real_competition_season_required', safety }, 400);
      const options = safeOptions(body);
      const report = await runFootballBlindWalkforwardBacktest(env, { ...options, competitionSeasons });
      await persistReport(env, report);
      return json({ ok: true, report, safety });
    }
    if (request.method === 'GET' && url.pathname === '/api/admin/backtest/football/latest') {
      const report = await readReport(env);
      return json({ ok: true, report, safety }, report ? 200 : 404);
    }
    return json({ ok: false, error: 'not_found' }, 404);
  } catch (error) {
    return json({ ok: false, error: String(error?.message || error), safety }, 500);
  }
}

export const FOOTBALL_BLIND_BACKTEST_ADMIN_LIMITS = Object.freeze({ MAX_COMPETITION_SEASONS_PER_RUN });
