const { runFeedPickPipeline, STAGE_PROGRESS_CACHE_KEY } = require('../ingestion/feed-pipeline');
const { apiFootballRateSnapshot, requestApiFootballStatus, requestApiFootballRows } = require('../intelligence/api-football-backpressure');
const { DEFAULT_API_BASE } = require('../intelligence/intelligence-evidence-join');
const { extractSelectedBookmakers } = require('../ingestion/odds-api-io-selected-consensus');
const { discoverBet365MultisportCatalog, readBet365MultisportCatalog } = require('./bet365-multisport-catalog-discovery');
const { resolveApiFootballBaseUrl } = require('../ingestion/api-football-proxy-base-url');

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
function text(value) { return String(value ?? '').trim(); }
function finite(value) { if (value === null || value === undefined || value === '') return null; const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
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
// SHA-256 truncated to 12 hex chars -- same convention already used for reviewId/hmac
// elsewhere in this codebase (private-telegram-pick-admin.js). Only ever used to let two
// runtimes (e.g. "the one that works" vs "the one that 403s") confirm whether they hold the
// SAME configured key, without ever exposing the secret itself anywhere -- not in this
// response, not in a log, not in Telegram.
async function keyFingerprint(secret) {
  const value = text(secret);
  if (!value) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('').slice(0, 12);
}
async function keyDiagnostics(env) {
  const [apiFootball, theOddsApi, oddsApiIo] = await Promise.all([
    keyFingerprint(env.BETPRO_API_FOOTBALL_KEY),
    keyFingerprint(env.BETPRO_THE_ODDS_API_KEY),
    keyFingerprint(env.BETPRO_ODDS_API_IO_KEY)
  ]);
  return {
    apiFootball: { configured: Boolean(text(env.BETPRO_API_FOOTBALL_KEY)), fingerprint: apiFootball },
    theOddsApi: { configured: Boolean(text(env.BETPRO_THE_ODDS_API_KEY)), fingerprint: theOddsApi },
    oddsApiIo: { configured: Boolean(text(env.BETPRO_ODDS_API_IO_KEY)), fingerprint: oddsApiIo }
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
  const diagnostics = {
    keys: await keyDiagnostics(env),
    apiFootballRateSnapshot: apiFootballRateSnapshot(),
    // Structurally true by construction (guardedFetch/guardedKv above), not merely claimed:
    // see the dedicated tests for guardedFetch/guardedKv proving this.
    telegramRouteStructurallyBlocked: true,
    shadowLedgerWriteStructurallyBlocked: true
  };
  return json({ ok: true, ...result, diagnostics, safety: auditOnlySafety(result) });
}

// 2026-07-31 diagnosis (PR #812): API-Football's own account/subscription endpoint (/status)
// is the cheapest, most stable real call for exactly one question -- "is this account active
// and how much daily quota is left" -- without running any market scan. A single real call,
// never retried, sharing the same queue/classifier as the full scan so a failure here is
// diagnosed identically to one during a real scan.
const PREVIOUS_API_FOOTBALL_CLASSIFICATION = 'DAILY_QUOTA_EXHAUSTED';
async function handleApiFootballMinimalDiagnostic(request, env = {}, fetchImpl = fetch) {
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);
  if (request.method !== 'POST' && request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const calledAt = new Date().toISOString();
  const fingerprint = await keyFingerprint(env.BETPRO_API_FOOTBALL_KEY);
  const apiKey = text(env.BETPRO_API_FOOTBALL_KEY);
  if (!apiKey) return json({ ok: false, error: 'API_FOOTBALL_KEY_NOT_CONFIGURED', calledAt, keyFingerprint: fingerprint }, 424);
  const endpointPath = '/status';
  const url = `${DEFAULT_API_BASE}${endpointPath}`;
  let account = null, httpStatus = null, providerMessage = null, classification = null, ok = false;
  try {
    const result = await requestApiFootballStatus({ url, headers: { accept: 'application/json', 'x-apisports-key': apiKey }, fetchImpl: guardedFetch(fetchImpl), lane: 'other_explicit' });
    account = result.account;
    httpStatus = result.httpStatus ?? 200;
    ok = true;
  } catch (error) {
    if (error?.observation) {
      httpStatus = error.observation.httpStatus;
      providerMessage = error.observation.providerErrorText;
      classification = error.classification || error.observation.classification;
    } else {
      httpStatus = null;
      providerMessage = text(error?.message);
      classification = 'PROVIDER_UNAVAILABLE';
    }
  }
  const snapshot = apiFootballRateSnapshot();
  const requestsUsed = finite(account?.requests?.current);
  const dailyLimit = finite(account?.requests?.limit_day);
  return json({
    ok,
    calledAt,
    keyFingerprint: fingerprint,
    endpoint: endpointPath,
    httpStatus,
    providerMessage,
    dailyLimit,
    requestsUsed,
    requestsRemaining: dailyLimit !== null && requestsUsed !== null ? Math.max(0, dailyLimit - requestsUsed) : null,
    rateLimitHeaders: { limit: snapshot.limit, remaining: snapshot.remaining },
    plan: { name: text(account?.subscription?.plan) || null, active: account?.subscription?.active === true, end: account?.subscription?.end || null },
    classification,
    comparisonToPreviousFailure: { previousClassification: PREVIOUS_API_FOOTBALL_CLASSIFICATION, resolved: ok === true },
    safety: { mode: 'API_FOOTBALL_MINIMAL_DIAGNOSTIC', telegramPrivateSent: false, telegramFreeSent: false, telegramPremiumSent: false, shadowLedgerRecordsCreated: 0 }
  }, ok ? 200 : 424);
}

// 2026-08-07 (issue #837, CEO directive): confirm which of five real possibilities explains
// why the pipeline never sees a 3rd real bookmaker via odds-api.io -- (1) the Worker is using a
// stale API key, (2) Cloudflare holds a different secret than expected, (3) an active Ultra plan
// is real but the request itself filters bookmakers, (4) the API returns more bookmakers and the
// pipeline discards them, or (5) the Ultra plan isn't actually being used. A single, real,
// read-only GET to odds-api.io's own /bookmakers/selected using the exact production
// BETPRO_ODDS_API_IO_KEY, returning the RAW response body verbatim (not just the names this
// codebase's own selectedConsensusNames() filter extracts) plus a keyFingerprint so this can be
// compared against whatever key value the account owner confirms was actually rotated onto the
// Ultra plan. Deliberately GET-only -- unlike odds-api-io-bookmaker-selection-admin.js, this
// endpoint never calls /bookmakers/selected/select and can never mutate the account.
const ODDS_API_IO_BASE_URL = 'https://api.odds-api.io/v3';
async function handleOddsApiIoAccountDiagnostic(request, env = {}, fetchImpl = fetch) {
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);
  if (request.method !== 'POST' && request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const calledAt = new Date().toISOString();
  const fingerprint = await keyFingerprint(env.BETPRO_ODDS_API_IO_KEY);
  const apiKey = text(env.BETPRO_ODDS_API_IO_KEY);
  if (!apiKey) return json({ ok: false, error: 'ODDS_API_IO_KEY_NOT_CONFIGURED', calledAt, keyFingerprint: fingerprint }, 424);
  const endpointPath = '/bookmakers/selected';
  const url = `${ODDS_API_IO_BASE_URL}${endpointPath}?apiKey=${encodeURIComponent(apiKey)}`;
  let httpStatus = null, rawResponseBody = null, ok = false, error = null;
  try {
    const response = await guardedFetch(fetchImpl)(url, { headers: { accept: 'application/json' } });
    httpStatus = Number(response?.status || 0);
    ok = response?.ok === true;
    try { rawResponseBody = await response.json(); } catch { rawResponseBody = null; }
  } catch (err) {
    error = text(err?.message || err);
  }
  const selectedBookmakers = extractSelectedBookmakers(rawResponseBody);
  return json({
    ok,
    calledAt,
    keyFingerprint: fingerprint,
    endpoint: endpointPath,
    httpStatus,
    error,
    // Verbatim provider response -- only ever bookmaker names/plan metadata, never a secret.
    rawResponseBody,
    selectedBookmakers,
    selectedBookmakerCount: selectedBookmakers.length,
    safety: { mode: 'ODDS_API_IO_ACCOUNT_DIAGNOSTIC', telegramPrivateSent: false, telegramFreeSent: false, telegramPremiumSent: false, shadowLedgerRecordsCreated: 0, mutatesAccount: false, httpMethodUsed: 'GET' }
  }, ok ? 200 : (httpStatus || 424));
}

// P0 2026-09-11 (CEO directive: "quiero mi empresa cubra absolutamente todo lo que ofrece
// bet365, solo Bet no quiero nada más" -- expand real market coverage to every sport Bet365
// itself offers, never a second bookmaker). Before building support for a new sport (tennis was
// asked about first), we must know for real -- not assume from an unrelated football-specific
// plan -- which sports the ALREADY-CONFIGURED odds-api.io key can actually reach with confirmed
// Bet365 pricing. discoverBet365MultisportCatalog() (already written, never wired to a route)
// calls odds-api.io's own /sports metadata endpoint -- a single, free, real, GET-only call, no
// odds fetched, no quota spent, never touches Telegram or the Shadow Ledger. bet365Coverage on
// each row stays 'UNPROVEN' until some other real code path actually observes a genuine Bet365
// quote for that sport; this endpoint only proves which sports odds-api.io even lists, honestly,
// as a first real step -- it never claims Bet365 coverage it hasn't verified.
async function handleOddsApiIoSportsCatalogDiagnostic(request, env = {}, fetchImpl = fetch) {
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);
  if (request.method !== 'POST' && request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
  if (!env?.LIVE_KV?.get || !env?.LIVE_KV?.put) return json({ ok: false, error: 'LIVE_KV_REQUIRED' }, 424);
  const status = await discoverBet365MultisportCatalog(env, { fetchImpl: guardedFetch(fetchImpl) });
  const catalog = status.ok ? await readBet365MultisportCatalog(env) : null;
  return json({
    ok: status.ok,
    status,
    sports: Array.isArray(catalog?.sports) ? catalog.sports : [],
    coverageSemantics: catalog?.coverageSemantics || null,
    safety: { mode: 'ODDS_API_IO_SPORTS_CATALOG_DIAGNOSTIC', telegramPrivateSent: false, telegramFreeSent: false, telegramPremiumSent: false, shadowLedgerRecordsCreated: 0, mutatesAccount: false, httpMethodUsed: 'GET', providerQuotaSpent: false }
  }, status.ok ? 200 : 424);
}

// 2026-08-12 (issue #421, CEO directive): before building any LIVE Bet365 path against
// API-Football, we must know for real -- not guess -- whether its live-odds endpoint actually
// carries bookmaker-attributed quotes (specifically Bet365, id 8) at all, since the codebase's
// existing fromApiFootball() live branch (apiFootballLiveOdds) has never actually been exercised
// against a real live-odds response: it names every quote after a single synthetic "bookmaker"
// (meta.bookmaker) rather than any real per-bookmaker id from the response, which is only
// correct if the real endpoint genuinely returns one blended feed with no bookmaker attribution.
// Two real, GET-only, secret-free calls: (1) /fixtures?live=all to find a real in-play fixture
// right now (nothing to probe otherwise -- live odds without a live fixture id is meaningless),
// (2) /odds/live?fixture=ID for that fixture, reporting the verbatim raw shape of the first row
// so this can be read directly instead of assumed. Never touches the governed pipeline,
// consensus, Telegram, or the Shadow Ledger.
async function handleApiFootballLiveOddsDiagnostic(request, env = {}, fetchImpl = fetch) {
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);
  if (request.method !== 'POST' && request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const calledAt = new Date().toISOString();
  const fingerprint = await keyFingerprint(env.BETPRO_API_FOOTBALL_KEY);
  const apiKey = text(env.BETPRO_API_FOOTBALL_KEY);
  const baseSafety = { mode: 'API_FOOTBALL_LIVE_ODDS_DIAGNOSTIC', telegramPrivateSent: false, telegramFreeSent: false, telegramPremiumSent: false, shadowLedgerRecordsCreated: 0, mutatesAccount: false, httpMethodUsed: 'GET' };
  if (!apiKey) return json({ ok: false, error: 'API_FOOTBALL_KEY_NOT_CONFIGURED', calledAt, keyFingerprint: fingerprint, safety: baseSafety }, 424);
  const base = resolveApiFootballBaseUrl(env);
  const headers = { accept: 'application/json', 'x-apisports-key': apiKey };
  const liveFixturesUrl = `${base}/fixtures?live=all`;
  let liveFixturesRows = [], liveFixturesHttpStatus = null, liveFixturesError = null;
  try {
    const payload = await requestApiFootballRows({ url: liveFixturesUrl, headers, fetchImpl, returnPayload: true, store: env?.LIVE_KV, lane: 'other_explicit' });
    liveFixturesRows = Array.isArray(payload?.response) ? payload.response : [];
    liveFixturesHttpStatus = 200;
  } catch (error) {
    liveFixturesHttpStatus = Number(error?.observation?.httpStatus) || null;
    liveFixturesError = text(error?.message || error);
  }
  const liveFixtures = liveFixturesRows.map(row => ({ fixtureId: row?.fixture?.id ?? null, status: row?.fixture?.status?.short || null, elapsed: row?.fixture?.status?.elapsed ?? null, homeTeam: text(row?.teams?.home?.name) || null, awayTeam: text(row?.teams?.away?.name) || null, competition: text(row?.league?.name) || null }));
  if (!liveFixtures.length) {
    return json({ ok: liveFixturesHttpStatus === 200, calledAt, keyFingerprint: fingerprint, liveFixturesHttpStatus, liveFixturesError, liveFixturesCount: 0, liveFixtures: [], oddsLive: null, conclusion: 'NO_REAL_LIVE_FIXTURE_RIGHT_NOW', safety: baseSafety }, liveFixturesHttpStatus || 424);
  }
  const probeFixture = liveFixtures[0];
  const oddsLiveUrl = `${base}/odds/live?fixture=${encodeURIComponent(probeFixture.fixtureId)}`;
  let oddsLiveRows = [], oddsLiveHttpStatus = null, oddsLiveError = null;
  try {
    const payload = await requestApiFootballRows({ url: oddsLiveUrl, headers, fetchImpl, returnPayload: true, store: env?.LIVE_KV, lane: 'other_explicit' });
    oddsLiveRows = Array.isArray(payload?.response) ? payload.response : [];
    oddsLiveHttpStatus = 200;
  } catch (error) {
    oddsLiveHttpStatus = Number(error?.observation?.httpStatus) || null;
    oddsLiveError = text(error?.message || error);
  }
  const firstRow = oddsLiveRows[0] || null;
  const rowHasBookmakersArray = Array.isArray(firstRow?.bookmakers);
  const bookmakerIdsPresent = rowHasBookmakersArray ? firstRow.bookmakers.map(book => Number(book?.id)).filter(Number.isFinite) : null;
  const bet365PresentById8 = rowHasBookmakersArray ? bookmakerIdsPresent.includes(8) : null;
  const flatOddsSample = !rowHasBookmakersArray && Array.isArray(firstRow?.odds) ? firstRow.odds.slice(0, 3).map(bet => ({ id: bet?.id ?? null, name: bet?.name ?? null, valuesSample: Array.isArray(bet?.values) ? bet.values.slice(0, 3) : null })) : null;
  let conclusion;
  if (oddsLiveHttpStatus !== 200) conclusion = 'API_FOOTBALL_LIVE_ODDS_ENDPOINT_UNAVAILABLE_OR_NOT_ENTITLED';
  else if (!firstRow) conclusion = 'API_FOOTBALL_LIVE_ODDS_EMPTY_FOR_THIS_REAL_FIXTURE_RIGHT_NOW';
  else if (rowHasBookmakersArray) conclusion = bet365PresentById8 ? 'API_FOOTBALL_LIVE_ODDS_CARRIES_REAL_PER_BOOKMAKER_BET365' : 'API_FOOTBALL_LIVE_ODDS_HAS_BOOKMAKERS_BUT_NOT_BET365';
  else conclusion = 'API_FOOTBALL_LIVE_ODDS_IS_A_SINGLE_BLENDED_FEED_NO_REAL_BOOKMAKER_ATTRIBUTION';
  return json({
    ok: oddsLiveHttpStatus === 200,
    calledAt,
    keyFingerprint: fingerprint,
    liveFixturesHttpStatus,
    liveFixturesCount: liveFixtures.length,
    liveFixtures: liveFixtures.slice(0, 5),
    probeFixtureId: probeFixture.fixtureId,
    oddsLive: { httpStatus: oddsLiveHttpStatus, error: oddsLiveError, rowsReturned: oddsLiveRows.length, rowHasBookmakersArray, bookmakerIdsPresent, bet365PresentById8, flatOddsSample, rawFirstRow: firstRow },
    conclusion,
    safety: baseSafety
  }, oddsLiveHttpStatus || 424);
}

// 2026-08-08 (issue #837, CEO directive): a direct, isolated diagnostic of BETPRO_THE_ODDS_API_KEY
// itself -- never the full pipeline -- to answer definitively whether the repeated real HTTP 401s
// on /odds for sport keys /sports itself just listed as active are a subscription/access
// restriction on this key, or something else. Step 1: GET /v4/sports/ (documented by The Odds API
// as never consuming quota, win or lose). Step 2: pick exactly one football sport key /sports
// itself marked active:true (never a hardcoded key -- a real, current answer every run). Step 3:
// ONE minimal GET /v4/sports/{key}/odds/?regions=uk,eu&markets=h2h for that key, reporting the
// verbatim HTTP outcome, the account's own x-requests-remaining/x-requests-used headers, and
// whatever bookmakers/last_update the provider actually returned. Deliberately GET-only and never
// touches the governed pipeline, consensus, Bet365 matching, Telegram, or the Shadow Ledger.
const THE_ODDS_API_BASE_URL = 'https://api.the-odds-api.com/v4';
function footballSportRow(row = {}) { return row?.active === true && row?.has_outrights !== true && (text(row?.group).toLowerCase() === 'soccer' || text(row?.key).startsWith('soccer_')); }
async function handleTheOddsApiMinimalDiagnostic(request, env = {}, fetchImpl = fetch) {
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);
  if (request.method !== 'POST' && request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const calledAt = new Date().toISOString();
  const fingerprint = await keyFingerprint(env.BETPRO_THE_ODDS_API_KEY);
  const apiKey = text(env.BETPRO_THE_ODDS_API_KEY);
  const baseSafety = { mode: 'THE_ODDS_API_MINIMAL_DIAGNOSTIC', telegramPrivateSent: false, telegramFreeSent: false, telegramPremiumSent: false, shadowLedgerRecordsCreated: 0, mutatesAccount: false, httpMethodUsed: 'GET' };
  if (!apiKey) return json({ ok: false, error: 'THE_ODDS_API_KEY_NOT_CONFIGURED', calledAt, keyFingerprint: fingerprint, sports: null, odds: null, conclusion: 'THE_ODDS_API_KEY_NOT_CONFIGURED', safety: baseSafety }, 424);

  const sportsUrl = `${THE_ODDS_API_BASE_URL}/sports/?apiKey=${encodeURIComponent(apiKey)}`;
  let sportsHttpStatus = null, sportsError = null, sportsBody = null, sportsOk = false;
  try {
    const response = await guardedFetch(fetchImpl)(sportsUrl, { headers: { accept: 'application/json' } });
    sportsHttpStatus = Number(response?.status || 0);
    sportsOk = response?.ok === true;
    try { sportsBody = await response.json(); } catch { sportsBody = null; }
    if (!sportsOk) sportsError = sportsBody && typeof sportsBody === 'object' ? (text(sportsBody.message) || JSON.stringify(sportsBody)) : text(sportsBody);
  } catch (err) {
    sportsError = text(err?.message || err);
  }
  const allSports = Array.isArray(sportsBody) ? sportsBody : [];
  const footballSportKeys = allSports.filter(footballSportRow).map(row => ({ key: text(row?.key), title: text(row?.title), group: text(row?.group), active: row?.active === true }));
  const sportsDiagnostic = { ok: sportsOk, httpStatus: sportsHttpStatus, error: sportsOk ? null : sportsError, sportsCount: allSports.length, footballSportKeys };

  if (!sportsOk) {
    return json({ ok: false, calledAt, keyFingerprint: fingerprint, sports: sportsDiagnostic, odds: null, conclusion: 'THE_ODDS_API_KEY_OR_SUBSCRIPTION_INVALID', safety: baseSafety }, sportsHttpStatus || 424);
  }

  const probeSport = footballSportKeys.find(sport => sport.active === true) || null;
  if (!probeSport) {
    return json({ ok: true, calledAt, keyFingerprint: fingerprint, sports: sportsDiagnostic, odds: null, conclusion: 'NO_ACTIVE_FOOTBALL_SPORT_KEY_RETURNED', safety: baseSafety }, 200);
  }

  const oddsUrl = `${THE_ODDS_API_BASE_URL}/sports/${encodeURIComponent(probeSport.key)}/odds/?apiKey=${encodeURIComponent(apiKey)}&regions=uk,eu&markets=h2h`;
  let oddsHttpStatus = null, oddsError = null, oddsBody = null, oddsOk = false, requestsRemaining = null, requestsUsed = null;
  try {
    const response = await guardedFetch(fetchImpl)(oddsUrl, { headers: { accept: 'application/json' } });
    oddsHttpStatus = Number(response?.status || 0);
    oddsOk = response?.ok === true;
    requestsRemaining = text(response?.headers?.get?.('x-requests-remaining')) || null;
    requestsUsed = text(response?.headers?.get?.('x-requests-used')) || null;
    try { oddsBody = await response.json(); } catch { oddsBody = null; }
    if (!oddsOk) oddsError = oddsBody && typeof oddsBody === 'object' ? (text(oddsBody.message) || JSON.stringify(oddsBody)) : text(oddsBody);
  } catch (err) {
    oddsError = text(err?.message || err);
  }
  const oddsEvents = Array.isArray(oddsBody) ? oddsBody : [];
  const bookmakersReturned = [...new Set(oddsEvents.flatMap(event => Array.isArray(event?.bookmakers) ? event.bookmakers.map(b => text(b?.key) || text(b?.title)) : []).filter(Boolean))];
  const lastUpdate = oddsEvents.flatMap(event => Array.isArray(event?.bookmakers) ? event.bookmakers.map(b => b?.last_update) : []).filter(Boolean).sort().slice(-1)[0] || null;

  let conclusion;
  if (oddsOk) conclusion = 'THE_ODDS_API_KEY_HAS_FUNCTIONAL_FOOTBALL_ODDS_ACCESS';
  else if (oddsHttpStatus === 401 || oddsHttpStatus === 403) conclusion = 'THE_ODDS_API_ODDS_ENDPOINT_SUBSCRIPTION_RESTRICTION';
  else conclusion = 'THE_ODDS_API_ODDS_ENDPOINT_UNEXPECTED_FAILURE';

  return json({
    ok: oddsOk,
    calledAt,
    keyFingerprint: fingerprint,
    sports: sportsDiagnostic,
    odds: {
      probedSportKey: probeSport.key,
      httpStatus: oddsHttpStatus,
      error: oddsOk ? null : oddsError,
      requestsRemaining,
      requestsUsed,
      bookmakersReturned,
      bookmakerCount: bookmakersReturned.length,
      lastUpdate
    },
    conclusion,
    safety: baseSafety
  }, oddsOk ? 200 : (oddsHttpStatus || 424));
}

// 2026-08-14 (CEO directive): two consecutive real audit-only scans both hit a genuine
// Cloudflare platform wall-clock kill at ~226-232s -- the request is terminated before the
// Worker can ever send a response, so a response-only field (stageDurationsMs, added in #1052)
// can never reach the client on a run that doesn't finish in time. runFeedPickPipeline now
// writes its real per-stage progress incrementally to STAGE_PROGRESS_CACHE_KEY (source==='remote'
// only) as each stage genuinely completes, so this endpoint can read back whatever real progress
// survived a kill -- never fabricated, never advanced past what the last successful stage
// actually reported. A plain read-only GET against LIVE_KV; this endpoint cannot trigger a scan
// itself and has no side effects.
async function handlePrematchStageProgressDiagnostic(request, env = {}) {
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);
  if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
  if (!env?.LIVE_KV?.get) return json({ ok: false, error: 'LIVE_KV_NOT_CONFIGURED', progress: null }, 424);
  let progress = null, parseError = null;
  try {
    const raw = await env.LIVE_KV.get(STAGE_PROGRESS_CACHE_KEY);
    if (raw) progress = JSON.parse(raw);
  } catch (error) {
    parseError = text(error?.message || error);
  }
  return json({ ok: true, cacheKey: STAGE_PROGRESS_CACHE_KEY, progress, parseError, safety: { mode: 'PREMATCH_STAGE_PROGRESS_DIAGNOSTIC', readOnly: true, telegramPrivateSent: false, telegramFreeSent: false, telegramPremiumSent: false, shadowLedgerRecordsCreated: 0 } });
}

module.exports = { handlePrematchAuditOnlyScan, handleApiFootballMinimalDiagnostic, handleApiFootballLiveOddsDiagnostic, handleOddsApiIoAccountDiagnostic, handleOddsApiIoSportsCatalogDiagnostic, handleTheOddsApiMinimalDiagnostic, handlePrematchStageProgressDiagnostic, guardedFetch, guardedKv, keyFingerprint, keyDiagnostics };
