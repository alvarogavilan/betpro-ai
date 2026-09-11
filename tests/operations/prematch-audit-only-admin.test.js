const test = require('node:test');
const assert = require('node:assert/strict');
const { handlePrematchAuditOnlyScan, handleApiFootballMinimalDiagnostic, handleApiFootballLiveOddsDiagnostic, handleOddsApiIoAccountDiagnostic, handleOddsApiIoSportsCatalogDiagnostic, handleTheOddsApiMinimalDiagnostic, handlePrematchStageProgressDiagnostic, guardedFetch, guardedKv, keyFingerprint, keyDiagnostics } = require('../../src/operations/prematch-audit-only-admin');
const { STAGE_PROGRESS_CACHE_KEY } = require('../../src/ingestion/feed-pipeline');

const ADMIN_TOKEN = 'TEST_ONLY_ADMIN_VALUE';

function request(path, { method = 'GET', body, headers = {} } = {}) {
  return new Request(`https://example.test${path}`, { method, headers: { 'x-admin-token': ADMIN_TOKEN, 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
}

test('requires the admin token', async () => {
  const response = await handlePrematchAuditOnlyScan(new Request('https://example.test/api/admin/picks/audit-only-scan'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 401);
});

test('rejects methods other than GET/POST', async () => {
  const response = await handlePrematchAuditOnlyScan(request('/x', { method: 'DELETE' }), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 405);
});

// The hard runtime guarantee itself: a fetch to Telegram's API must be blocked BEFORE it ever
// reaches the real network layer, no matter what dependency graph calls it.
test('guardedFetch blocks any attempted Telegram API call before it reaches the real fetch, and never touches the underlying network call', async () => {
  let realFetchCalls = 0;
  const realFetch = async () => { realFetchCalls += 1; return { ok: true, status: 200, json: async () => ({ ok: true }) }; };
  const wrapped = guardedFetch(realFetch);
  await assert.rejects(() => wrapped('https://api.telegram.org/botXXXX/sendMessage', { method: 'POST' }), /AUDIT_ONLY_MODE_BLOCKED_TELEGRAM_FETCH/);
  assert.equal(realFetchCalls, 0, 'the real fetch must never be invoked for a Telegram URL');
  // A normal provider URL passes through untouched.
  const passthrough = await wrapped('https://v3.football.api-sports.io/fixtures', {});
  assert.equal(realFetchCalls, 1);
  assert.equal(passthrough.ok, true);
});

test('guardedKv blocks only the shared preview cache / Shadow Ledger / Telegram review keys, letting every other real write (e.g. rate-limit/circuit-breaker state) through untouched', async () => {
  const store = new Map([['some-key', 'some-value']]);
  const realKv = { async get(key) { return store.get(key) ?? null; }, async put(key, value) { store.set(key, value); }, async delete(key) { store.delete(key); } };
  const wrapped = guardedKv(realKv);
  assert.equal(await wrapped.get('some-key'), 'some-value');
  await assert.rejects(() => wrapped.put('feed:ingestion:last-preview:v1', '{}'), /AUDIT_ONLY_MODE_BLOCKED_KV_WRITE/);
  await assert.rejects(() => wrapped.put('betpro:shadow:picks:abc', '{}'), /AUDIT_ONLY_MODE_BLOCKED_KV_WRITE/);
  await assert.rejects(() => wrapped.put('betpro:telegram:review:abc', '{}'), /AUDIT_ONLY_MODE_BLOCKED_KV_WRITE/);
  assert.equal(store.get('feed:ingestion:last-preview:v1'), undefined, 'the shared preview cache a real cron could later read must never actually be written by this endpoint');
  // A real, unrelated write (e.g. provider rate-limit/circuit-breaker state) must go through
  // exactly as it would without this endpoint in the picture -- narrowly scoped blocking only.
  await wrapped.put('api-football:budget:2026-07-31', '{"used":3}');
  assert.equal(store.get('api-football:budget:2026-07-31'), '{"used":3}');
  // Delete is only guarded for the same blocked key patterns -- a delete on an unrelated key
  // passes straight through.
  await wrapped.delete('some-key');
  assert.equal(store.has('some-key'), false);
});

// 2026-07-31: lets two runtimes (e.g. "the one that works" vs "the one that 403s") confirm
// whether they hold the SAME configured key, without ever exposing the secret anywhere.
test('keyFingerprint never returns the raw secret, is stable for the same value, and differs for different values', async () => {
  const fingerprintA = await keyFingerprint('super-secret-api-football-key-1');
  const fingerprintB = await keyFingerprint('super-secret-api-football-key-1');
  const fingerprintC = await keyFingerprint('a-totally-different-key');
  assert.equal(fingerprintA, fingerprintB);
  assert.notEqual(fingerprintA, fingerprintC);
  assert.doesNotMatch(fingerprintA, /super-secret/);
  assert.equal(fingerprintA.length, 12);
  assert.equal(await keyFingerprint(''), null);
  assert.equal(await keyFingerprint(undefined), null);
});
test('keyDiagnostics reports presence and fingerprint per provider key without ever including the secret value', async () => {
  const diagnostics = await keyDiagnostics({ BETPRO_API_FOOTBALL_KEY: 'real-key-value', BETPRO_THE_ODDS_API_KEY: '', BETPRO_ODDS_API_IO_KEY: 'another-real-value' });
  assert.equal(diagnostics.apiFootball.configured, true);
  assert.equal(diagnostics.apiFootball.fingerprint.length, 12);
  assert.equal(diagnostics.theOddsApi.configured, false);
  assert.equal(diagnostics.theOddsApi.fingerprint, null);
  assert.equal(diagnostics.oddsApiIo.configured, true);
  assert.notEqual(diagnostics.oddsApiIo.fingerprint, diagnostics.apiFootball.fingerprint);
  assert.doesNotMatch(JSON.stringify(diagnostics), /real-key-value|another-real-value/);
});

test('runs a real remote scan and reports zero Telegram/Shadow Ledger side effects even when a KV binding is present and a candidate is generated', async () => {
  const NOW = Date.now();
  const KICKOFF = new Date(NOW + 8 * 3600 * 1000).toISOString();
  const NOW_ISO = new Date(NOW).toISOString();
  const HOME_ID = 501, AWAY_ID = 502, FIXTURE_ID = 999001;
  function apiFootballOddsResponse() {
    return { get: 'odds', parameters: {}, errors: [], results: 1, paging: { current: 1, total: 1 }, response: [{ fixture: { id: FIXTURE_ID, date: KICKOFF }, league: { name: 'La Liga' }, teams: { home: { name: 'Real Sociedad' }, away: { name: 'Villarreal' } }, update: NOW_ISO, bookmakers: [{ name: 'Bet365', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '2.45' }, { value: 'Draw', odd: '3.30' }, { value: 'Away', odd: '3.20' }] }] }, { name: 'Marathonbet', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '2.15' }, { value: 'Draw', odd: '3.40' }, { value: 'Away', odd: '3.60' }] }] }, { name: 'Unibet', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '2.18' }, { value: 'Draw', odd: '3.35' }, { value: 'Away', odd: '3.55' }] }] }] }] };
  }
  function matchRow() { return { fixture: { id: FIXTURE_ID, date: KICKOFF, venue: { name: 'Reale Arena' }, referee: 'Real Referee', status: { short: 'NS' } }, league: { name: 'La Liga', season: 2026 }, teams: { home: { id: HOME_ID, name: 'Real Sociedad' }, away: { id: AWAY_ID, name: 'Villarreal' } }, goals: { home: null, away: null } }; }
  function completedRow(id, homeId, homeName, awayId, awayName, homeGoals, awayGoals, daysAgo) { return { fixture: { id, date: new Date(NOW - daysAgo * 86400000).toISOString(), status: { short: 'FT' } }, league: { name: 'La Liga', season: 2026 }, teams: { home: { id: homeId, name: homeName }, away: { id: awayId, name: awayName } }, goals: { home: homeGoals, away: awayGoals } }; }
  function recentFormRows(teamId, teamName) { const opponents = ['Getafe', 'Alaves', 'Osasuna', 'Girona', 'Celta Vigo', 'Mallorca', 'Rayo Vallecano', 'Almeria', 'Cadiz', 'Elche']; return opponents.map((opp, i) => completedRow(700000 + teamId * 10 + i, teamId, teamName, 800000 + i, opp, 2, 1, 7 * (i + 1))); }
  function h2hRows() { return [completedRow(600001, HOME_ID, 'Real Sociedad', AWAY_ID, 'Villarreal', 1, 1, 200), completedRow(600002, AWAY_ID, 'Villarreal', HOME_ID, 'Real Sociedad', 2, 0, 400), completedRow(600003, HOME_ID, 'Real Sociedad', AWAY_ID, 'Villarreal', 3, 1, 600)]; }

  const telegramCalls = [];
  async function fetchImpl(url) {
    const u = new URL(String(url));
    if (/api\.telegram\.org/i.test(u.hostname)) { telegramCalls.push(u.toString()); return { ok: true, status: 200, json: async () => ({ ok: true, result: { message_id: 1 } }) }; }
    const p = u.pathname, q = u.searchParams, respond = (payload) => ({ ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) }), notFound = () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
    if (p === '/odds') return respond(apiFootballOddsResponse());
    if (p === '/fixtures/headtohead') return respond({ response: h2hRows() });
    if (p === '/fixtures') {
      if (q.has('team')) { const teamId = Number(q.get('team')), teamName = teamId === HOME_ID ? 'Real Sociedad' : teamId === AWAY_ID ? 'Villarreal' : null; return respond({ response: teamName ? recentFormRows(teamId, teamName) : [] }); }
      if (q.has('date')) { const d = q.get('date'); return respond({ response: d === KICKOFF.slice(0, 10) ? [matchRow()] : [] }); }
    }
    return notFound();
  }

  const kvStore = new Map();
  const LIVE_KV = { async get(key) { return kvStore.get(key) ?? null; }, async put(key, value) { kvStore.set(key, value); }, async delete(key) { kvStore.delete(key); } };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER: 'the-odds-api', BETPRO_THE_ODDS_API_KEY: 'test-the-odds-api-key', BETPRO_ODDS_API_IO_KEY: 'test-odds-api-io-key', BETPRO_API_FOOTBALL_KEY: 'test-api-football-key', BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS: 'Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway', LIVE_KV };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const response = await handlePrematchAuditOnlyScan(request('/api/admin/picks/audit-only-scan', { method: 'POST', body: { requestedProvider: 'the-odds-api' } }), env, fetchImpl);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.ok, true);
    assert.ok(Array.isArray(payload.marketFamilySurvival), 'the real per-family survival table must be present');
    assert.equal(payload.externalEffects.telegramSent, false);
    assert.equal(payload.safety.telegramPrivateSent, false);
    assert.equal(payload.safety.telegramFreeSent, false);
    assert.equal(payload.safety.telegramPremiumSent, false);
    assert.equal(payload.safety.shadowLedgerRecordsCreated, 0);
    assert.equal(payload.safety.mode, 'AUDIT_ONLY_REAL_MARKET_SCAN');
    assert.equal(telegramCalls.length, 0, 'no Telegram call was ever attempted during a real scan');
    // The shared preview cache key a real cron could later pick up for handoff must never
    // have actually been written, even though runFeedPickPipeline always attempts it -- other
    // real writes (e.g. provider rate-limit/circuit-breaker state) are allowed through, so
    // putAttempts itself is not asserted to be zero.
    assert.equal(kvStore.has('feed:ingestion:last-preview:v1'), false);
    // Diagnostics: real key presence + fingerprint (never the secret itself), the real
    // rate-limit snapshot, and structural (not merely claimed) proof of the two guardrails.
    assert.equal(payload.diagnostics.keys.apiFootball.configured, true);
    assert.equal(payload.diagnostics.keys.apiFootball.fingerprint.length, 12);
    assert.doesNotMatch(JSON.stringify(payload.diagnostics), /test-api-football-key|test-odds-api-io-key|test-the-odds-api-key/);
    assert.equal(payload.diagnostics.telegramRouteStructurallyBlocked, true);
    assert.equal(payload.diagnostics.shadowLedgerWriteStructurallyBlocked, true);
    assert.ok('apiFootballRateSnapshot' in payload.diagnostics);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// 2026-07-31: single, minimal, real /status call to confirm a plan renewal without running
// any market scan.
test('handleApiFootballMinimalDiagnostic requires the admin token', async () => {
  const response = await handleApiFootballMinimalDiagnostic(new Request('https://example.test/api/admin/picks/audit-only-diagnostic'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 401);
});

test('handleApiFootballMinimalDiagnostic reports 424 when the key is not configured, without ever calling the provider', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return { ok: true, status: 200, json: async () => ({ response: {} }) }; };
  const response = await handleApiFootballMinimalDiagnostic(request('/api/admin/picks/audit-only-diagnostic', { method: 'POST' }), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN }, fetchImpl);
  assert.equal(response.status, 424);
  assert.equal((await response.json()).error, 'API_FOOTBALL_KEY_NOT_CONFIGURED');
  assert.equal(calls, 0);
});

test('handleApiFootballMinimalDiagnostic confirms an active renewed plan with real requests-used/remaining and no classification', async () => {
  const fetchImpl = async (url) => {
    assert.match(String(url), /\/status$/);
    return { ok: true, status: 200, json: async () => ({ response: { subscription: { plan: 'Pro', end: '2027-01-01', active: true }, requests: { current: 12, limit_day: 7500 } } }) };
  };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_API_FOOTBALL_KEY: 'real-production-key-value' };
  const response = await handleApiFootballMinimalDiagnostic(request('/api/admin/picks/audit-only-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.endpoint, '/status');
  assert.equal(payload.httpStatus, 200);
  assert.equal(payload.providerMessage, null);
  assert.equal(payload.dailyLimit, 7500);
  assert.equal(payload.requestsUsed, 12);
  assert.equal(payload.requestsRemaining, 7488);
  assert.equal(payload.plan.active, true);
  assert.equal(payload.plan.name, 'Pro');
  assert.equal(payload.classification, null);
  assert.equal(payload.comparisonToPreviousFailure.previousClassification, 'DAILY_QUOTA_EXHAUSTED');
  assert.equal(payload.comparisonToPreviousFailure.resolved, true);
  assert.ok(payload.keyFingerprint.length === 12);
  assert.doesNotMatch(JSON.stringify(payload), /real-production-key-value/);
  assert.ok(Date.parse(payload.calledAt));
});

test('handleApiFootballMinimalDiagnostic reports the real DAILY_QUOTA_EXHAUSTED classification, unresolved, if the renewal is not actually active yet', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ errors: { requests: 'You have reached the request limit for the day, Go to https://dashboard.api-football.com to upgrade your plan.' } }) });
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_API_FOOTBALL_KEY: 'real-production-key-value' };
  const response = await handleApiFootballMinimalDiagnostic(request('/api/admin/picks/audit-only-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 424);
  const payload = await response.json();
  assert.equal(payload.ok, false);
  assert.equal(payload.classification, 'DAILY_QUOTA_EXHAUSTED');
  assert.match(payload.providerMessage, /request limit for the day/);
  assert.equal(payload.comparisonToPreviousFailure.resolved, false);
});

// 2026-08-12 (issue #421, CEO directive): before building a LIVE Bet365 path against API-Football
// we must know for real whether its live-odds endpoint carries per-bookmaker attribution at all --
// these exercise all three real possibilities honestly instead of assuming one.
test('handleApiFootballLiveOddsDiagnostic requires the admin token', async () => {
  const response = await handleApiFootballLiveOddsDiagnostic(new Request('https://example.test/api/admin/picks/api-football-live-odds-diagnostic'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 401);
});

test('handleApiFootballLiveOddsDiagnostic reports 424 when the key is not configured, without ever calling the provider', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return { ok: true, status: 200, json: async () => ({ response: [] }) }; };
  const response = await handleApiFootballLiveOddsDiagnostic(request('/api/admin/picks/api-football-live-odds-diagnostic', { method: 'POST' }), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN }, fetchImpl);
  assert.equal(response.status, 424);
  assert.equal((await response.json()).error, 'API_FOOTBALL_KEY_NOT_CONFIGURED');
  assert.equal(calls, 0);
});

test('handleApiFootballLiveOddsDiagnostic reports honestly when no real live fixture exists right now, without guessing', async () => {
  const fetchImpl = async url => { assert.match(String(url), /\/fixtures\?live=all$/); return { ok: true, status: 200, json: async () => ({ response: [] }) }; };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_API_FOOTBALL_KEY: 'real-production-key-value' };
  const response = await handleApiFootballLiveOddsDiagnostic(request('/api/admin/picks/api-football-live-odds-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.liveFixturesCount, 0);
  assert.equal(payload.conclusion, 'NO_REAL_LIVE_FIXTURE_RIGHT_NOW');
  assert.equal(payload.oddsLive, null);
});

test('handleApiFootballLiveOddsDiagnostic confirms real per-bookmaker Bet365 attribution when the response actually has one', async () => {
  const calls = [];
  const fetchImpl = async url => {
    calls.push(String(url));
    if (String(url).includes('/fixtures?live=all')) return { ok: true, status: 200, json: async () => ({ response: [{ fixture: { id: 555, status: { short: '1H', elapsed: 23 } }, teams: { home: { name: 'Home FC' }, away: { name: 'Away FC' } }, league: { name: 'Test League' } }] }) };
    if (String(url).includes('/odds/live?fixture=555')) return { ok: true, status: 200, json: async () => ({ response: [{ fixture: { id: 555 }, bookmakers: [{ id: 8, name: 'Bet365', bets: [] }, { id: 2, name: 'Other', bets: [] }] }] }) };
    throw new Error(`unexpected:${url}`);
  };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_API_FOOTBALL_KEY: 'real-production-key-value' };
  const response = await handleApiFootballLiveOddsDiagnostic(request('/api/admin/picks/api-football-live-odds-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.liveFixturesCount, 1);
  assert.equal(payload.probeFixtureId, 555);
  assert.equal(payload.oddsLive.rowHasBookmakersArray, true);
  assert.deepEqual(payload.oddsLive.bookmakerIdsPresent, [8, 2]);
  assert.equal(payload.oddsLive.bet365PresentById8, true);
  assert.equal(payload.conclusion, 'API_FOOTBALL_LIVE_ODDS_CARRIES_REAL_PER_BOOKMAKER_BET365');
  assert.equal(calls.length, 2, 'exactly one /fixtures?live=all call and one /odds/live call');
});

test('handleApiFootballLiveOddsDiagnostic reports honestly when the live feed has bookmakers but none is Bet365', async () => {
  const fetchImpl = async url => {
    if (String(url).includes('/fixtures?live=all')) return { ok: true, status: 200, json: async () => ({ response: [{ fixture: { id: 555, status: { short: '1H', elapsed: 23 } }, teams: { home: { name: 'Home FC' }, away: { name: 'Away FC' } }, league: { name: 'Test League' } }] }) };
    return { ok: true, status: 200, json: async () => ({ response: [{ fixture: { id: 555 }, bookmakers: [{ id: 2, name: 'Other', bets: [] }] }] }) };
  };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_API_FOOTBALL_KEY: 'real-production-key-value' };
  const response = await handleApiFootballLiveOddsDiagnostic(request('/api/admin/picks/api-football-live-odds-diagnostic', { method: 'POST' }), env, fetchImpl);
  const payload = await response.json();
  assert.equal(payload.oddsLive.bet365PresentById8, false);
  assert.equal(payload.conclusion, 'API_FOOTBALL_LIVE_ODDS_HAS_BOOKMAKERS_BUT_NOT_BET365');
});

test('handleApiFootballLiveOddsDiagnostic reports honestly when the live feed is a single blended feed with no real bookmaker attribution', async () => {
  const fetchImpl = async url => {
    if (String(url).includes('/fixtures?live=all')) return { ok: true, status: 200, json: async () => ({ response: [{ fixture: { id: 555, status: { short: '1H', elapsed: 23 } }, teams: { home: { name: 'Home FC' }, away: { name: 'Away FC' } }, league: { name: 'Test League' } }] }) };
    return { ok: true, status: 200, json: async () => ({ response: [{ fixture: { id: 555 }, odds: [{ id: 1, name: 'Match Winner', values: [{ value: 'Home', odd: '2.10' }] }] }] }) };
  };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_API_FOOTBALL_KEY: 'real-production-key-value' };
  const response = await handleApiFootballLiveOddsDiagnostic(request('/api/admin/picks/api-football-live-odds-diagnostic', { method: 'POST' }), env, fetchImpl);
  const payload = await response.json();
  assert.equal(payload.oddsLive.rowHasBookmakersArray, false);
  assert.ok(Array.isArray(payload.oddsLive.flatOddsSample));
  assert.equal(payload.conclusion, 'API_FOOTBALL_LIVE_ODDS_IS_A_SINGLE_BLENDED_FEED_NO_REAL_BOOKMAKER_ATTRIBUTION');
});

// 2026-08-07 (issue #837, CEO directive): confirm which real bookmakers the production
// odds-api.io key actually returns from its own account endpoint, without ever mutating the
// account (GET only -- unlike odds-api-io-bookmaker-selection-admin.js's PUT path).
test('handleOddsApiIoAccountDiagnostic requires the admin token', async () => {
  const response = await handleOddsApiIoAccountDiagnostic(new Request('https://example.test/api/admin/picks/odds-api-io-account-diagnostic'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 401);
});

test('handleOddsApiIoAccountDiagnostic reports 424 when the key is not configured, without ever calling the provider', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return { ok: true, status: 200, json: async () => ({}) }; };
  const response = await handleOddsApiIoAccountDiagnostic(request('/api/admin/picks/odds-api-io-account-diagnostic', { method: 'POST' }), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN }, fetchImpl);
  assert.equal(response.status, 424);
  assert.equal((await response.json()).error, 'ODDS_API_IO_KEY_NOT_CONFIGURED');
  assert.equal(calls, 0);
});

test('handleOddsApiIoAccountDiagnostic makes exactly one real GET to /bookmakers/selected and returns the raw body verbatim, never mutating the account', async () => {
  let calls = 0, method = null;
  const fetchImpl = async (url, init) => {
    calls += 1;
    method = init?.method || 'GET';
    assert.match(String(url), /\/bookmakers\/selected\?apiKey=/);
    assert.doesNotMatch(String(url).replace(/apiKey=[^&]*/, 'apiKey=REDACTED'), /real-production-odds-api-io-key/);
    return { ok: true, status: 200, json: async () => ({ selected: ['Bet365', 'Winamax FR'], plan: 'Ultra', capabilities: { maxSelectedBookmakers: 5 } }) };
  };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_ODDS_API_IO_KEY: 'real-production-odds-api-io-key' };
  const response = await handleOddsApiIoAccountDiagnostic(request('/api/admin/picks/odds-api-io-account-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.endpoint, '/bookmakers/selected');
  assert.equal(payload.httpStatus, 200);
  assert.equal(calls, 1, 'exactly one real call');
  assert.equal(method, 'GET', 'never a mutating PUT');
  assert.deepEqual(payload.rawResponseBody, { selected: ['Bet365', 'Winamax FR'], plan: 'Ultra', capabilities: { maxSelectedBookmakers: 5 } });
  assert.deepEqual(payload.selectedBookmakers.sort(), ['Bet365', 'Winamax FR'].sort());
  assert.equal(payload.selectedBookmakerCount, 2);
  assert.equal(payload.keyFingerprint.length, 12);
  assert.equal(payload.safety.mutatesAccount, false);
  assert.equal(payload.safety.httpMethodUsed, 'GET');
  assert.doesNotMatch(JSON.stringify(payload), /real-production-odds-api-io-key/);
});

test('handleOddsApiIoAccountDiagnostic surfaces a real provider failure (e.g. 401 on a stale/rotated key) without throwing', async () => {
  const fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({ error: 'invalid api key' }) });
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_ODDS_API_IO_KEY: 'stale-key-value' };
  const response = await handleOddsApiIoAccountDiagnostic(request('/api/admin/picks/odds-api-io-account-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 401);
  const payload = await response.json();
  assert.equal(payload.ok, false);
  assert.equal(payload.httpStatus, 401);
  assert.deepEqual(payload.rawResponseBody, { error: 'invalid api key' });
});

function memoryKv() {
  const store = new Map();
  return { async get(key) { return store.get(key) ?? null; }, async put(key, value) { store.set(key, value); }, async delete(key) { store.delete(key); } };
}

test('handleOddsApiIoSportsCatalogDiagnostic requires the admin token', async () => {
  const response = await handleOddsApiIoSportsCatalogDiagnostic(new Request('https://example.test/api/admin/picks/odds-api-io-sports-catalog-diagnostic'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 401);
});

test('handleOddsApiIoSportsCatalogDiagnostic requires LIVE_KV', async () => {
  const response = await handleOddsApiIoSportsCatalogDiagnostic(request('/api/admin/picks/odds-api-io-sports-catalog-diagnostic', { method: 'GET' }), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 424);
  assert.equal((await response.json()).error, 'LIVE_KV_REQUIRED');
});

test('handleOddsApiIoSportsCatalogDiagnostic makes one real GET to /sports and reports every sport the provider itself lists, including tennis if present', async () => {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    assert.match(String(url), /\/sports\?apiKey=/);
    return { ok: true, status: 200, json: async () => ({ sports: [{ key: 'soccer_epl', name: 'EPL' }, { key: 'tennis_atp', name: 'ATP' }, { key: 'tennis_wta', name: 'WTA' }] }) };
  };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_ODDS_API_IO_KEY: 'real-production-odds-api-io-key', LIVE_KV: memoryKv() };
  const response = await handleOddsApiIoSportsCatalogDiagnostic(request('/api/admin/picks/odds-api-io-sports-catalog-diagnostic', { method: 'GET' }), env, fetchImpl);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(calls, 1, 'exactly one real call, no odds quota spent');
  const keys = payload.sports.map(row => row.sportKey).sort();
  assert.deepEqual(keys, ['soccer_epl', 'tennis_atp', 'tennis_wta']);
  // Provider-listed does not yet mean Bet365-confirmed -- this endpoint never claims more than
  // the provider's own /sports response says.
  assert.ok(payload.sports.every(row => row.bet365Coverage === 'UNPROVEN'));
  assert.equal(payload.safety.mutatesAccount, false);
  assert.equal(payload.safety.providerQuotaSpent, false);
  assert.doesNotMatch(JSON.stringify(payload), /real-production-odds-api-io-key/);
});

test('handleOddsApiIoSportsCatalogDiagnostic surfaces a real provider failure honestly', async () => {
  const fetchImpl = async () => ({ ok: false, status: 401, json: async () => ({ error: 'invalid api key' }) });
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_ODDS_API_IO_KEY: 'stale-key', LIVE_KV: memoryKv() };
  const response = await handleOddsApiIoSportsCatalogDiagnostic(request('/api/admin/picks/odds-api-io-sports-catalog-diagnostic', { method: 'GET' }), env, fetchImpl);
  assert.equal(response.status, 424);
  const payload = await response.json();
  assert.equal(payload.ok, false);
  assert.equal(payload.status.httpStatus, 401);
});

// 2026-08-08 (issue #837, CEO directive): a direct, isolated diagnostic of BETPRO_THE_ODDS_API_KEY
// itself -- never the full pipeline -- to determine definitively whether the repeated real HTTP
// 401s on /odds for sport keys /sports itself lists as active are a subscription/access
// restriction on this key, before touching any more selection/filtering code.
test('handleTheOddsApiMinimalDiagnostic requires the admin token', async () => {
  const response = await handleTheOddsApiMinimalDiagnostic(new Request('https://example.test/api/admin/picks/the-odds-api-account-diagnostic'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 401);
});

test('handleTheOddsApiMinimalDiagnostic reports 424 when the key is not configured, without ever calling the provider', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return { ok: true, status: 200, json: async () => ([]) }; };
  const response = await handleTheOddsApiMinimalDiagnostic(request('/api/admin/picks/the-odds-api-account-diagnostic', { method: 'POST' }), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN }, fetchImpl);
  assert.equal(response.status, 424);
  assert.equal((await response.json()).error, 'THE_ODDS_API_KEY_NOT_CONFIGURED');
  assert.equal(calls, 0);
});

test('handleTheOddsApiMinimalDiagnostic: real sports+odds success reports functional access, real headers, and never leaks the key', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/sports/?')) {
      return {
        ok: true, status: 200,
        headers: { get: () => null },
        json: async () => ([
          { key: 'soccer_epl', group: 'Soccer', title: 'EPL', active: true, has_outrights: false },
          { key: 'soccer_epl_winner', group: 'Soccer', title: 'EPL Winner', active: true, has_outrights: true },
          { key: 'basketball_nba', group: 'Basketball', title: 'NBA', active: true, has_outrights: false }
        ])
      };
    }
    if (String(url).includes('/sports/soccer_epl/odds/')) {
      return {
        ok: true, status: 200,
        headers: { get: (name) => ({ 'x-requests-remaining': '487', 'x-requests-used': '13' }[name.toLowerCase()] ?? null) },
        json: async () => ([{
          id: 'evt1', sport_key: 'soccer_epl', commence_time: '2026-08-08T18:00:00Z',
          bookmakers: [
            { key: 'unibet', title: 'Unibet', last_update: '2026-08-08T09:10:00Z', markets: [] },
            { key: 'williamhill', title: 'William Hill', last_update: '2026-08-08T09:12:00Z', markets: [] }
          ]
        }])
      };
    }
    throw new Error(`unexpected_url:${url}`);
  };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_THE_ODDS_API_KEY: 'real-production-odds-key' };
  const response = await handleTheOddsApiMinimalDiagnostic(request('/api/admin/picks/the-odds-api-account-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.conclusion, 'THE_ODDS_API_KEY_HAS_FUNCTIONAL_FOOTBALL_ODDS_ACCESS');
  assert.equal(payload.sports.ok, true);
  assert.equal(payload.sports.sportsCount, 3);
  // outright-only and non-football sports are excluded from the football key list
  assert.deepEqual(payload.sports.footballSportKeys.map(s => s.key), ['soccer_epl']);
  assert.equal(payload.odds.probedSportKey, 'soccer_epl');
  assert.equal(payload.odds.httpStatus, 200);
  assert.equal(payload.odds.requestsRemaining, '487');
  assert.equal(payload.odds.requestsUsed, '13');
  assert.deepEqual(payload.odds.bookmakersReturned.sort(), ['unibet', 'williamhill'].sort());
  assert.equal(payload.odds.bookmakerCount, 2);
  assert.equal(payload.odds.lastUpdate, '2026-08-08T09:12:00Z');
  assert.equal(payload.keyFingerprint.length, 12);
  assert.equal(calls.length, 2, 'exactly one /sports call and one /odds call');
  assert.doesNotMatch(JSON.stringify(payload), /real-production-odds-key/);
});

test('handleTheOddsApiMinimalDiagnostic: /sports itself failing (401) means the key/subscription is invalid and /odds is never called', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return { ok: false, status: 401, headers: { get: () => null }, json: async () => ({ message: 'Invalid API key.' }) }; };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_THE_ODDS_API_KEY: 'stale-odds-key' };
  const response = await handleTheOddsApiMinimalDiagnostic(request('/api/admin/picks/the-odds-api-account-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 401);
  const payload = await response.json();
  assert.equal(payload.ok, false);
  assert.equal(payload.conclusion, 'THE_ODDS_API_KEY_OR_SUBSCRIPTION_INVALID');
  assert.equal(payload.sports.httpStatus, 401);
  assert.equal(payload.odds, null);
  assert.equal(calls, 1, '/odds must never be called once /sports itself fails');
});

test('handleTheOddsApiMinimalDiagnostic: /sports succeeds but /odds 401s for a sport /sports just marked active -- a real subscription restriction, not a key problem', async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes('/sports/?')) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ([{ key: 'soccer_epl', group: 'Soccer', title: 'EPL', active: true, has_outrights: false }]) };
    }
    return { ok: false, status: 401, headers: { get: () => null }, json: async () => ({ message: 'This sport is not available for your subscription.' }) };
  };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_THE_ODDS_API_KEY: 'real-production-odds-key' };
  const response = await handleTheOddsApiMinimalDiagnostic(request('/api/admin/picks/the-odds-api-account-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 401);
  const payload = await response.json();
  assert.equal(payload.ok, false);
  assert.equal(payload.sports.ok, true, '/sports itself succeeded');
  assert.equal(payload.odds.httpStatus, 401);
  assert.equal(payload.odds.error, 'This sport is not available for your subscription.');
  assert.equal(payload.conclusion, 'THE_ODDS_API_ODDS_ENDPOINT_SUBSCRIPTION_RESTRICTION');
});

test('handleTheOddsApiMinimalDiagnostic: no active football sport key returned means the odds probe is skipped rather than guessing one', async () => {
  let oddsCalls = 0;
  const fetchImpl = async (url) => {
    if (String(url).includes('/sports/?')) {
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ([{ key: 'soccer_epl', group: 'Soccer', title: 'EPL', active: false, has_outrights: false }]) };
    }
    oddsCalls += 1;
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ([]) };
  };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_THE_ODDS_API_KEY: 'real-production-odds-key' };
  const response = await handleTheOddsApiMinimalDiagnostic(request('/api/admin/picks/the-odds-api-account-diagnostic', { method: 'POST' }), env, fetchImpl);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.conclusion, 'NO_ACTIVE_FOOTBALL_SPORT_KEY_RETURNED');
  assert.equal(payload.odds, null);
  assert.equal(oddsCalls, 0);
});

// 2026-08-14 (CEO directive): two consecutive real audit-only scans both hit a genuine
// Cloudflare wall-clock kill (~226-232s) before any response -- including stageDurationsMs --
// could ever reach the client. This endpoint reads back the real incremental progress
// runFeedPickPipeline now persists to KV as each stage genuinely completes, so a killed run's
// last real stage can be identified after the fact instead of guessed.
test('handlePrematchStageProgressDiagnostic requires the admin token', async () => {
  const response = await handlePrematchStageProgressDiagnostic(new Request('https://example.test/api/admin/picks/stage-progress-diagnostic'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 401);
});

test('handlePrematchStageProgressDiagnostic rejects non-GET methods', async () => {
  const response = await handlePrematchStageProgressDiagnostic(request('/api/admin/picks/stage-progress-diagnostic', { method: 'POST' }), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 405);
});

test('handlePrematchStageProgressDiagnostic reports LIVE_KV_NOT_CONFIGURED when no KV binding is present', async () => {
  const response = await handlePrematchStageProgressDiagnostic(request('/api/admin/picks/stage-progress-diagnostic'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN });
  assert.equal(response.status, 424);
  const payload = await response.json();
  assert.equal(payload.ok, false);
  assert.equal(payload.error, 'LIVE_KV_NOT_CONFIGURED');
});

test('handlePrematchStageProgressDiagnostic returns null progress, never fabricated, when no real scan has written the key yet', async () => {
  const LIVE_KV = { async get() { return null; } };
  const response = await handlePrematchStageProgressDiagnostic(request('/api/admin/picks/stage-progress-diagnostic'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, LIVE_KV });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.cacheKey, STAGE_PROGRESS_CACHE_KEY);
  assert.equal(payload.progress, null);
});

test('handlePrematchStageProgressDiagnostic reads back the exact real progress a killed run persisted, unmodified', async () => {
  const realProgress = { fetchedAt: '2026-08-14T10:00:00.000Z', lastStage: 'enrichWithBet365', cumulativeMs: 91234, stageDurationsMs: { reserveCriticalWindow: 12, providerDiscoveryAndOddsFetch: 40100, enrichRawWithConsensus: 900, normalizeFeed: 5, enrichWithBet365: 50217 }, at: '2026-08-14T10:01:31.234Z' };
  const store = new Map([[STAGE_PROGRESS_CACHE_KEY, JSON.stringify(realProgress)]]);
  const LIVE_KV = { async get(key) { return store.get(key) ?? null; } };
  const response = await handlePrematchStageProgressDiagnostic(request('/api/admin/picks/stage-progress-diagnostic'), { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, LIVE_KV });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.ok, true);
  assert.deepEqual(payload.progress, realProgress);
  assert.equal(payload.progress.lastStage, 'enrichWithBet365', 'must reveal the real last-completed stage of a killed run, not fabricate one');
});

test('a real remote scan (source=remote) writes real incremental progress to STAGE_PROGRESS_CACHE_KEY as each stage completes, ending with lastStage=completed', async () => {
  const kvStore = new Map();
  const LIVE_KV = { async get(key) { return kvStore.get(key) ?? null; }, async put(key, value) { kvStore.set(key, value); }, async delete(key) { kvStore.delete(key); } };
  const env = { BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER: 'the-odds-api', BETPRO_THE_ODDS_API_KEY: 'test-the-odds-api-key', LIVE_KV };
  const fetchImpl = async () => ({ ok: false, status: 500, json: async () => ({}), text: async () => '' });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    await handlePrematchAuditOnlyScan(request('/api/admin/picks/audit-only-scan', { method: 'POST', body: { requestedProvider: 'the-odds-api' } }), env, fetchImpl);
  } finally {
    globalThis.fetch = originalFetch;
  }
  const raw = kvStore.get(STAGE_PROGRESS_CACHE_KEY);
  assert.ok(raw, 'a real remote scan must write real incremental progress, even when the underlying provider call itself fails');
  const progress = JSON.parse(raw);
  assert.equal(progress.lastStage, 'completed');
  assert.ok(progress.stageDurationsMs && typeof progress.stageDurationsMs === 'object');
  assert.ok('providerDiscoveryAndOddsFetch' in progress.stageDurationsMs);
});
