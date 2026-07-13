import {
  buildCompetitionCatalog,
  getBackfillProgress,
  getCompetitionCatalog,
  runCompetitionBackfill
} from '../intelligence/global-football-backfill.js';
import { getLibraryCoverage } from '../intelligence/football-library.js';
import { claimHistoricalApiRequest, historicalQuotaStatus } from './api-football-quota-guard.js';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const MAX_REQUESTS_PER_RUN = 10;
const MAX_PAGE_SIZE = 50;
const MAX_SEASONS_PER_RUN = 5;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function text(value) { return String(value ?? '').trim(); }
function list(value) { return Array.isArray(value) ? value : []; }
function enabled(value) { return value === true || text(value).toLowerCase() === 'true'; }

function timingSafeEqualText(left, right) {
  const a = text(left); const b = text(right);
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

export function authorizeHistoricalAdmin(request, env = {}) {
  const configured = text(env.BETPRO_ADMIN_TOKEN);
  if (!configured) return { ok: false, status: 503, error: 'admin_token_not_configured' };
  if (!timingSafeEqualText(suppliedToken(request), configured)) return { ok: false, status: 401, error: 'unauthorized' };
  return { ok: true };
}

async function bodyJson(request) {
  try { return await request.json(); } catch { return {}; }
}

function safeBackfillInput(body = {}) {
  const seasons = list(body.seasons).map(Number).filter(Number.isFinite).slice(0, MAX_SEASONS_PER_RUN);
  return {
    competitionId: text(body.competitionId),
    leagueId: text(body.leagueId),
    seasons,
    targetSeasons: Math.max(2, Math.min(MAX_SEASONS_PER_RUN, Number(body.targetSeasons || seasons.length || 2))),
    pageSize: Math.max(1, Math.min(MAX_PAGE_SIZE, Number(body.pageSize || 20))),
    maxRequests: Math.max(1, Math.min(MAX_REQUESTS_PER_RUN, Number(body.maxRequests || 5)))
  };
}

function guardedProviderFetch(env) {
  return async (...args) => {
    await claimHistoricalApiRequest(env);
    return fetch(...args);
  };
}

async function readiness(env = {}) {
  const quota = await historicalQuotaStatus(env);
  const checks = {
    kv: !!(env.LIVE_KV || env.BETPRO_MEMORY),
    adminToken: !!text(env.BETPRO_ADMIN_TOKEN),
    apiFootballKey: !!text(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY),
    providerEnabled: enabled(env.BETPRO_FEED_PROVIDER_ENABLED),
    historicalQuotaEnabled: quota.policy.enabled,
    historicalRequestsAvailable: quota.availableForHistory > 0
  };
  const blockers = [
    ...(!checks.kv ? ['FOOTBALL_LIBRARY_KV_MISSING'] : []),
    ...(!checks.adminToken ? ['BETPRO_ADMIN_TOKEN_MISSING'] : []),
    ...(!checks.apiFootballKey ? ['API_FOOTBALL_KEY_MISSING'] : []),
    ...(!checks.providerEnabled ? ['FEED_PROVIDER_DISABLED'] : []),
    ...(!checks.historicalQuotaEnabled ? ['HISTORICAL_QUOTA_NOT_EXPLICITLY_ENABLED'] : []),
    ...(checks.historicalQuotaEnabled && !checks.historicalRequestsAvailable ? [quota.reason || 'HISTORICAL_QUOTA_BLOCKED'] : [])
  ];
  return {
    ready: blockers.length === 0,
    blockers,
    checks,
    quota,
    secretsExposed: false,
    safety: { publish: false, telegram: false, x: false, betting: false, payments: false, humanReviewRequired: true }
  };
}

export async function handleHistoricalBackfillAdmin(request, env = {}) {
  const url = new URL(request.url);
  const auth = authorizeHistoricalAdmin(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const safety = { publish: false, telegram: false, x: false, betting: false, payments: false, humanReviewRequired: true };

  try {
    if (request.method === 'GET' && url.pathname === '/api/admin/history/readiness') {
      return json({ ok: true, ...(await readiness(env)) });
    }
    if (request.method === 'POST' && url.pathname === '/api/admin/history/catalog/build') {
      const state = await readiness(env);
      if (!state.ready) return json({ ok: false, error: 'historical_readiness_blocked', ...state }, 409);
      const catalog = await buildCompetitionCatalog(env, { fetchImpl: guardedProviderFetch(env) });
      return json({ ok: true, catalog, safety });
    }
    if (request.method === 'GET' && url.pathname === '/api/admin/history/catalog') {
      return json({ ok: true, catalog: await getCompetitionCatalog(env), safety });
    }
    if (request.method === 'POST' && url.pathname === '/api/admin/history/backfill/run') {
      const input = safeBackfillInput(await bodyJson(request));
      if (input.seasons.length < 2) return json({ ok: false, error: 'at_least_two_seasons_required', safety }, 400);
      const state = await readiness(env);
      if (!state.ready) return json({ ok: false, error: 'historical_readiness_blocked', ...state }, 409);
      const result = await runCompetitionBackfill(env, input, { fetchImpl: guardedProviderFetch(env) });
      return json({ ok: true, result, enforcedLimits: { maxRequests: MAX_REQUESTS_PER_RUN, pageSize: MAX_PAGE_SIZE, seasons: MAX_SEASONS_PER_RUN }, safety });
    }
    if (request.method === 'GET' && url.pathname === '/api/admin/history/backfill/progress') {
      const competitionId = text(url.searchParams.get('competitionId'));
      if (!competitionId) return json({ ok: false, error: 'competitionId_required', safety }, 400);
      return json({ ok: true, progress: await getBackfillProgress(env, competitionId), safety });
    }
    if (request.method === 'GET' && url.pathname === '/api/admin/history/coverage') {
      return json({ ok: true, coverage: await getLibraryCoverage(env), safety });
    }
    return json({ ok: false, error: 'not_found' }, 404);
  } catch (error) {
    return json({ ok: false, error: String(error?.message || error), safety }, 500);
  }
}

export const HISTORICAL_ADMIN_LIMITS = Object.freeze({
  MAX_REQUESTS_PER_RUN,
  MAX_PAGE_SIZE,
  MAX_SEASONS_PER_RUN
});