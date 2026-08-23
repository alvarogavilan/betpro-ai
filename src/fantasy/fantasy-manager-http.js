import { ENGINE_VERSION, analyzeFantasy, optimizeLineup, analyzeMarket } from './fantasy-manager-engine.js';
import { loginLaligaFantasy, logoutLaligaFantasy, syncFantasyAccount } from './laliga-fantasy-readonly.js';
import { privateLoginHtml, fantasyHtml as renderFantasyHtml } from './fantasy-manager-ui.js';
import {
  CURRENT_LINEUP_COOKIE,
  normalizeCurrentLineup,
  parseCurrentLineupCookie,
  currentLineupCookie,
  addLineupDiffToPlan
} from './fantasy-lineup-diff.js';
import {
  RACE_PACE_COOKIE,
  buildRacePace,
  parseRacePaceCookie,
  racePaceCookie,
  addRacePaceToPlan
} from './fantasy-race-pace.js';

const PRIVATE_COOKIE = 'betpro_fantasy_private';
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const HTML_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff'
};

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extraHeaders } });
}

async function bodyOf(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  } catch { return {}; }
}

function cookieValue(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return '';
}

function sameText(left, right) {
  const a = String(left || ''), b = String(right || '');
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index++) mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return mismatch === 0;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function accessSecret(env = {}) {
  return String(env.BETPRO_FANTASY_ACCESS_KEY || env.BETPRO_ADMIN_TOKEN || '').trim();
}

async function privateSessionValue(env = {}) {
  const secret = accessSecret(env);
  return secret ? sha256(`betpro-fantasy-private-v1:${secret}`) : '';
}

async function privateAuthorized(request, env = {}) {
  const expected = await privateSessionValue(env);
  const actual = cookieValue(request, PRIVATE_COOKIE);
  return Boolean(expected && actual && sameText(expected, actual));
}

async function privateLogin(request, env = {}) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const secret = accessSecret(env);
  if (!secret) return json({ ok: false, error: 'fantasy_private_access_not_configured' }, 503);
  const body = await bodyOf(request);
  if (!sameText(String(body.accessKey || ''), secret)) return json({ ok: false, error: 'unauthorized' }, 401);
  const session = await privateSessionValue(env);
  return json({ ok: true }, 200, {
    'set-cookie': `${PRIVATE_COOKIE}=${session}; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Strict`
  });
}

function privateLogout() {
  return json({ ok: true }, 200, {
    'set-cookie': `${PRIVATE_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`
  });
}

function fantasyHtml() {
  return renderFantasyHtml(ENGINE_VERSION);
}

async function syncWithPrivateAnalysisCookies(request, env = {}) {
  const response = await syncFantasyAccount(request, env);
  const leagueId = new URL(request.url).searchParams.get('leagueId');
  if (!leagueId || !response.ok) return response;
  try {
    const payload = await response.clone().json();
    const normalizedLineup = normalizeCurrentLineup(payload?.currentLineup);
    const racePace = buildRacePace(payload?.leagueContext, payload?.week);
    const headers = new Headers(response.headers);
    headers.append('set-cookie', currentLineupCookie(normalizedLineup));
    headers.append('set-cookie', racePaceCookie(racePace));
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return response;
  }
}

async function handleFantasyRequest(request, env = {}) {
  const url = new URL(request.url);
  const isFantasy = url.pathname === '/fantasy' || url.pathname.startsWith('/api/fantasy/');
  if (!isFantasy) return null;

  if (url.pathname === '/api/fantasy/private-login') return privateLogin(request, env);
  if (!await privateAuthorized(request, env)) {
    if (url.pathname === '/fantasy' && request.method === 'GET') {
      return new Response(privateLoginHtml(), { status: 200, headers: HTML_HEADERS });
    }
    return json({ ok: false, error: 'private_access_required' }, 401);
  }

  if (url.pathname === '/api/fantasy/private-logout') return privateLogout();
  if (url.pathname === '/api/fantasy/laliga-login') return loginLaligaFantasy(request);
  if (url.pathname === '/api/fantasy/laliga-logout') return logoutLaligaFantasy();
  if (url.pathname === '/api/fantasy/sync') return syncWithPrivateAnalysisCookies(request, env);

  if (url.pathname === '/fantasy') {
    if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return new Response(fantasyHtml(), { status: 200, headers: HTML_HEADERS });
  }

  if (url.pathname === '/api/fantasy/status') {
    if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json({
      ok: true,
      engineVersion: ENGINE_VERSION,
      product: 'BetPro Fantasy AI',
      mode: 'STANDARD',
      private: true,
      capabilities: [
        'REAL_ACCOUNT_READ_ONLY_SYNC',
        'LINEUP_OPTIMIZER',
        'CURRENT_VS_RECOMMENDED_XI',
        'LEAGUE_RACE_PACE',
        'BUY_RECOMMENDATIONS',
        'SELL_RECOMMENDATIONS',
        'MAX_BID',
        'PRICE_HISTORY',
        'OFFICIAL_MARKET_TRENDS',
        'RECENT_FORM',
        'JORNADA_CONTEXT',
        'STARTING_PROBABILITY',
        'PRIVATE_LEAGUE_RACE_CONTEXT',
        'DAILY_REINVESTMENT_PLAN'
      ],
      writesEnabled: false
    });
  }

  if (url.pathname === '/api/fantasy/lineup') {
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json(optimizeLineup(await bodyOf(request)));
  }

  if (url.pathname === '/api/fantasy/market') {
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json(analyzeMarket(await bodyOf(request)));
  }

  if (url.pathname === '/api/fantasy/analyze') {
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
    const body = await bodyOf(request);
    const current = parseCurrentLineupCookie(cookieValue(request, CURRENT_LINEUP_COOKIE));
    const racePace = parseRacePaceCookie(cookieValue(request, RACE_PACE_COOKIE));
    const plan = analyzeFantasy(body);
    const withLineupDiff = addLineupDiffToPlan(plan, current, body.squad || body.players || []);
    return json(addRacePaceToPlan(withLineupDiff, racePace));
  }

  return json({ ok: false, error: 'not_found' }, 404);
}

export { fantasyHtml, handleFantasyRequest, privateAuthorized };
export default handleFantasyRequest;
