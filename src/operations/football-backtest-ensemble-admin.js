import { runFootballBacktestEnsembleCycle, buildFootballBacktestEnsembleReport } from '../intelligence/football-backtest-ensemble.js';

// 2026-09-14 (explicit CEO request: "fortalecer el laboratorio de pruebas... con millones de
// pruebas... realízalo una y otra vez y que sean miles de pronosticadores"). Admin surface for the
// ensemble-of-variants walk-forward backtest (football-backtest-ensemble.js): /run advances the
// resumable checkpoint through a bounded slice of real competition-seasons per call (so a single
// call, or a low-frequency cron tick, never blows through the API-Football request budget); /report
// is the read-only "panel de confianza" -- current per-competition/market reliability across every
// independent model variant, never a single cherry-picked number. Mirrors football-blind-backtest-
// admin.js's admin-auth pattern exactly.

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const MAX_COMPETITION_SEASONS_PER_CALL = 50;

function json(body, status = 200) { return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS }); }
function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value : []; }

function timingSafeEqualText(left, right) {
  const a = text(left), b = text(right);
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
function suppliedToken(request) {
  const authorization = text(request.headers.get('authorization'));
  const bearer = authorization.toLowerCase().startsWith('bearer ') ? authorization.slice(7).trim() : '';
  return text(request.headers.get('x-admin-token')) || bearer;
}
function authorize(request, env = {}) {
  const configured = text(env.BETPRO_ADMIN_TOKEN);
  if (!configured) return { ok: false, status: 503, error: 'admin_token_not_configured' };
  if (!timingSafeEqualText(suppliedToken(request), configured)) return { ok: false, status: 401, error: 'unauthorized' };
  return { ok: true };
}
async function bodyJson(request) { try { return await request.json(); } catch { return {}; } }
function safeCompetitionSeasons(body = {}) {
  return list(body.competitionSeasons).map(item => ({ competitionId: text(item?.competitionId), season: text(item?.season) }))
    .filter(item => item.competitionId && item.season).slice(0, MAX_COMPETITION_SEASONS_PER_CALL);
}
function safeOptions(body = {}) {
  return {
    maxSeasonsPerRun: Math.max(1, Math.min(10, Number(body.maxSeasonsPerRun) || 5)),
    minSample: Math.max(1, Math.min(1000, Number(body.minSample) || 30)),
    minLowerBound: Math.max(0, Math.min(1, body.minLowerBound === undefined ? 0.5 : Number(body.minLowerBound)))
  };
}

export async function handleFootballBacktestEnsembleAdmin(request, env = {}) {
  const url = new URL(request.url);
  const auth = authorize(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const safety = { publish: false, telegram: false, x: false, betting: false, payments: false, humanReviewRequired: false, priceAware: false };

  try {
    if (request.method === 'POST' && url.pathname === '/api/admin/backtest/football/ensemble/run') {
      const body = await bodyJson(request);
      // 2026-09-15 (explicit CEO instruction: "el laboratorio tiene que actuar automáticamente...
      // todas las ligas del mundo"): competitionSeasons is optional -- when omitted, the cycle
      // auto-discovers every real competition+season the internal warehouse has already ingested
      // (never a curated list); passing it explicitly still works for targeted admin re-runs.
      const explicit = safeCompetitionSeasons(body);
      const options = safeOptions(body);
      const cycle = await runFootballBacktestEnsembleCycle(env, explicit.length ? { ...options, competitionSeasons: explicit } : options);
      return json({ ok: cycle.ok !== false, cycle, safety }, cycle.ok === false ? 422 : 200);
    }
    if (request.method === 'GET' && url.pathname === '/api/admin/backtest/football/ensemble/report') {
      const options = { minSample: Math.max(1, Math.min(1000, Number(url.searchParams.get('minSample')) || 30)), minLowerBound: Math.max(0, Math.min(1, Number(url.searchParams.get('minLowerBound')) || 0.5)) };
      const report = await buildFootballBacktestEnsembleReport(env, options);
      return json({ ok: true, report, safety });
    }
    return json({ ok: false, error: 'not_found' }, 404);
  } catch (error) {
    return json({ ok: false, error: text(error?.message || error), safety }, 500);
  }
}

export const FOOTBALL_BACKTEST_ENSEMBLE_ADMIN_LIMITS = Object.freeze({ MAX_COMPETITION_SEASONS_PER_CALL });
export default { handleFootballBacktestEnsembleAdmin };
