import { enrichWithOfficialMarketTrends } from './laliga-fantasy-market-history.js';
import { enrichWithJornadaContext } from './laliga-fantasy-jornada-context.js';
import { enrichWithStartingProbabilities } from './fantasy-starting-probability.js';
import { buildLeagueContext } from './laliga-fantasy-league-context.js';

const API_BASE = 'https://fantasy-api.llt-services.com/api';
const OAUTH_ENDPOINT = 'https://login.laliga.es/laligadspprob2c.onmicrosoft.com/oauth2/v2.0/token?p=B2C_1A_ResourceOwnerv2';
const CLIENT_ID = 'af88bcff-1157-40a0-b579-030728aacf0b';
const SESSION_COOKIE = 'betpro_laliga_fantasy_session';
const MAX_LOGIN_BODY_BYTES = 8192;

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extraHeaders }
  });
}

function cookieValue(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return null;
}

function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function tokenLifetimeSeconds(token) {
  try {
    const payload = token.split('.')[1];
    if (!payload) return 3600;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
    const decoded = JSON.parse(atob(padded));
    const exp = Number(decoded.exp);
    if (!Number.isFinite(exp)) return 3600;
    return Math.max(60, Math.min(86400, Math.floor(exp - Date.now() / 1000)));
  } catch { return 3600; }
}

async function loginLaligaFantasy(request) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  if (!sameOrigin(request)) return json({ ok: false, error: 'origin_not_allowed' }, 403);
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > MAX_LOGIN_BODY_BYTES) return json({ ok: false, error: 'request_too_large' }, 413);

  let body = {};
  try { body = await request.json(); } catch { return json({ ok: false, error: 'invalid_body' }, 400); }
  const email = String(body.email || '').trim();
  const password = String(body.password || '');
  if (!email || email.length > 320 || !password || password.length > 1024) return json({ ok: false, error: 'invalid_credentials' }, 400);

  try {
    const upstream = await fetch(OAUTH_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'accept': 'application/json' },
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: CLIENT_ID,
        scope: `openid ${CLIENT_ID} offline_access`,
        redirect_uri: 'authredirect://com.lfp.laligafantasy',
        username: email,
        password,
        response_type: 'id_token'
      })
    });
    if (!upstream.ok) return json({ ok: false, error: 'authentication_failed', socialLoginMayRequireOfficialApp: true }, upstream.status === 429 ? 429 : 401);
    const payload = await upstream.json();
    const token = typeof payload?.access_token === 'string' ? payload.access_token : '';
    if (!token) return json({ ok: false, error: 'authentication_provider_failed' }, 502);
    const maxAge = tokenLifetimeSeconds(token);
    return json({ ok: true, authenticated: true, maxAgeSeconds: maxAge }, 200, {
      'set-cookie': `${SESSION_COOKIE}=${encodeURIComponent(token)}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Strict`
    });
  } catch {
    return json({ ok: false, error: 'authentication_provider_unavailable' }, 502);
  }
}

function logoutLaligaFantasy() {
  return json({ ok: true, authenticated: false }, 200, {
    'set-cookie': `${SESSION_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`
  });
}

function sessionToken(request) {
  return cookieValue(request, SESSION_COOKIE);
}

async function upstreamJson(token, path) {
  const response = await fetch(`${API_BASE}${path}`, {
    method: 'GET',
    headers: { accept: 'application/json', 'x-lang': 'es', authorization: `Bearer ${token}` }
  });
  const text = await response.text();
  let data = null;
  if (text.trim()) {
    try { data = JSON.parse(text); } catch { return { ok: false, status: response.status, error: 'invalid_upstream_json' }; }
  }
  if (!response.ok) return { ok: false, status: response.status, error: 'upstream_error', data };
  return { ok: true, status: response.status, data };
}

function unwrapArray(value, keys = []) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  for (const key of keys) if (Array.isArray(value[key])) return value[key];
  return [];
}

function asId(value) {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function asNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function millions(value) {
  return Number((asNumber(value, 0) / 1_000_000).toFixed(4));
}

function normalizeLeagues(data) {
  return unwrapArray(data, ['elements', 'leagues']).map(entry => ({
    id: asId(entry?.id),
    name: String(entry?.name || 'Liga'),
    teamId: asId(entry?.team?.id),
    managersNumber: asNumber(entry?.managersNumber, 0),
    premium: entry?.premium === true
  })).filter(entry => entry.id && entry.teamId);
}

function normalizePlayerMaster(master = {}, extra = {}) {
  const id = asId(master.id);
  if (!id) return null;
  const nickname = String(master.nickname || '').trim();
  const officialName = String(master.name || '').trim();
  return {
    id,
    name: nickname || officialName || `Jugador ${id}`,
    ...(nickname ? { nickname } : {}),
    ...(officialName ? { officialName } : {}),
    positionId: asNumber(master.positionId, 0),
    position: String(master.positionId || ''),
    status: String(master.playerStatus || 'available'),
    marketValue: millions(master.marketValue),
    averagePoints: asNumber(master.averagePoints, 0),
    totalPoints: asNumber(master.points, 0),
    teamId: asId(master?.team?.id || master.teamId),
    teamName: String(master?.team?.name || ''),
    ...extra
  };
}

function normalizeSquad(data) {
  const entries = Array.isArray(data?.players) ? data.players : [];
  return entries.map(entry => normalizePlayerMaster(entry?.playerMaster || {}, {
    playerTeamId: asId(entry?.playerTeamId),
    buyoutClause: millions(entry?.buyoutClause)
  })).filter(Boolean);
}

function normalizeMarket(data) {
  return unwrapArray(data, ['elements']).filter(entry => !entry?.discr || entry.discr === 'marketPlayerLeague').map(entry => normalizePlayerMaster(entry?.playerMaster || {}, {
    marketId: asId(entry?.id),
    salePrice: millions(entry?.salePrice),
    marketValue: millions(entry?.salePrice || entry?.playerMaster?.marketValue),
    numberOfBids: asNumber(entry?.numberOfBids, 0),
    expirationDate: entry?.expirationDate || null
  })).filter(Boolean);
}

function normalizeMoney(data) {
  return {
    balance: millions(data?.teamMoney),
    investment: millions(data?.teamInvestment)
  };
}

async function snapshotPriceHistory(env, players = []) {
  if (!env?.LIVE_KV?.get || !env?.LIVE_KV?.put) return players;
  const day = new Date().toISOString().slice(0, 10);
  const enriched = [];
  for (const player of players.slice(0, 40)) {
    const key = `fantasy:price:${player.id}`;
    let history = [];
    try { history = JSON.parse(await env.LIVE_KV.get(key) || '[]'); } catch { history = []; }
    history = Array.isArray(history) ? history.filter(point => point && point.day && Number.isFinite(Number(point.value))) : [];
    const value = asNumber(player.marketValue, 0);
    const existing = history.find(point => point.day === day);
    if (existing) existing.value = value;
    else history.push({ day, value });
    history = history.sort((a, b) => a.day.localeCompare(b.day)).slice(-8);
    try { await env.LIVE_KV.put(key, JSON.stringify(history), { expirationTtl: 60 * 60 * 24 * 14 }); } catch {}
    const pct = days => {
      if (history.length < 2 || value <= 0) return 0;
      const target = new Date(`${day}T00:00:00Z`); target.setUTCDate(target.getUTCDate() - days);
      const targetDay = target.toISOString().slice(0, 10);
      const previous = [...history].reverse().find(point => point.day <= targetDay) || history[0];
      const base = asNumber(previous?.value, 0);
      return base > 0 ? Number((((value - base) / base) * 100).toFixed(2)) : 0;
    };
    enriched.push({ ...player, priceTrend1dPct: pct(1), priceTrend3dPct: pct(3), priceTrend7dPct: pct(7), trendSource: 'local-snapshot' });
  }
  return enriched;
}

async function applyBestAvailableMarketTrends(token, env, squad, market) {
  const combined = [...squad, ...market];
  const official = await enrichWithOfficialMarketTrends(token, combined, env);
  return {
    squad: official.slice(0, squad.length),
    market: official.slice(squad.length)
  };
}

async function applyJornadaContext(token, env, leagueId, squad, market, weekRaw) {
  const combined = [...squad, ...market];
  const jornada = await enrichWithJornadaContext(token, leagueId, combined, weekRaw, env);
  return {
    squad: jornada.players.slice(0, squad.length),
    market: jornada.players.slice(squad.length),
    week: jornada.week,
    calendar: jornada.calendar
  };
}

async function applyStartingProbabilities(env, squad, market) {
  const combined = [...squad, ...market];
  const enriched = await enrichWithStartingProbabilities(combined, env);
  return {
    squad: enriched.slice(0, squad.length),
    market: enriched.slice(squad.length)
  };
}

async function syncFantasyAccount(request, env = {}) {
  if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const token = sessionToken(request);
  if (!token) return json({ ok: false, error: 'laliga_session_required' }, 401);
  const leaguesResult = await upstreamJson(token, '/v1/competition/1/leagues');
  if (!leaguesResult.ok) return json({ ok: false, error: leaguesResult.error, upstreamStatus: leaguesResult.status }, leaguesResult.status === 401 ? 401 : 502);
  const leagues = normalizeLeagues(leaguesResult.data);
  const requestedLeagueId = new URL(request.url).searchParams.get('leagueId');
  if (!requestedLeagueId) return json({ ok: true, authenticated: true, leagues });
  const league = leagues.find(item => item.id === requestedLeagueId);
  if (!league) return json({ ok: false, error: 'league_not_found' }, 404);

  const [teamResult, moneyResult, marketResult, lineupResult, weekResult, standingResult] = await Promise.all([
    upstreamJson(token, `/v1/competition/1/leagues/${encodeURIComponent(league.id)}/teams/${encodeURIComponent(league.teamId)}`),
    upstreamJson(token, `/v1/competition/1/teams/${encodeURIComponent(league.teamId)}/money`),
    upstreamJson(token, `/v1/competition/1/league/${encodeURIComponent(league.id)}/market`),
    upstreamJson(token, `/v1/competition/1/teams/${encodeURIComponent(league.teamId)}/lineup`),
    upstreamJson(token, '/v1/competition/1/week/current'),
    upstreamJson(token, `/v1/competition/1/leagues/${encodeURIComponent(league.id)}/standing`)
  ]);
  if (!teamResult.ok || !moneyResult.ok || !marketResult.ok) return json({ ok: false, error: 'fantasy_sync_failed', details: { team: teamResult.status, money: moneyResult.status, market: marketResult.status } }, 502);

  const localSquad = await snapshotPriceHistory(env, normalizeSquad(teamResult.data));
  const localMarket = await snapshotPriceHistory(env, normalizeMarket(marketResult.data));
  const trended = await applyBestAvailableMarketTrends(token, env, localSquad, localMarket);
  const jornada = await applyJornadaContext(token, env, league.id, trended.squad, trended.market, weekResult.ok ? weekResult.data : null);
  const starters = await applyStartingProbabilities(env, jornada.squad, jornada.market);
  return json({
    ok: true,
    authenticated: true,
    league,
    leagueContext: standingResult.ok ? buildLeagueContext(standingResult.data, league.teamId) : { available: false, reason: 'STANDING_UNAVAILABLE' },
    money: normalizeMoney(moneyResult.data),
    squad: starters.squad,
    market: starters.market,
    currentLineup: lineupResult.ok ? lineupResult.data : null,
    week: jornada.week || (weekResult.ok ? weekResult.data : null),
    calendar: jornada.calendar,
    trendPolicy: 'OFFICIAL_1D_3D_7D_WITH_LOCAL_FALLBACK',
    formPolicy: 'LAST_5_COMPLETED_WEEKS_WITH_SAFE_FALLBACK',
    startingProbabilityPolicy: 'FUTBOLFANTASY_CONSERVATIVE_UNIQUE_MATCH_WITH_SAFE_FALLBACK',
    leagueContextPolicy: 'READ_ONLY_NOT_PERSISTED',
    readOnly: true,
    writesEnabled: false
  });
}

export { SESSION_COOKIE, loginLaligaFantasy, logoutLaligaFantasy, sessionToken, syncFantasyAccount };
