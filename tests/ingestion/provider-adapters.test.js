const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchProviderFeed, providerConfig, providerStatus, fromTheOddsApi, fromApiFootball, normalizeSelection, apiFootballPrematchUrls, API_FOOTBALL_BASE_URL } = require('../../src/ingestion/provider-adapters');
const { createApiFootballBackpressure } = require('../../src/intelligence/api-football-backpressure');

function fakeClock(){let current=1000;const waits=[];return{now:()=>current,waits,async sleep(ms){waits.push(ms);current+=ms;}};}
function fakeHeaders(values={}){const normalized=new Map(Object.entries(values).map(([key,value])=>[key.toLowerCase(),String(value)]));return{get(name){return normalized.get(String(name).toLowerCase())??null;}};}
function fakeResponse({remaining=9,limit=10,payload={errors:{},response:[]}}={}){return{ok:true,status:200,headers:fakeHeaders({'x-ratelimit-limit':limit,'x-ratelimit-remaining':remaining}),async json(){return payload;}};}

test('generic provider uses env URL and bearer token without requiring code changes', async () => {
  const env = { BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER_URL: 'https://provider.test/feed', BETPRO_FEED_PROVIDER_TOKEN: 'fake' };
  let seen;
  const feed = await fetchProviderFeed(env, async (url, init) => {
    seen = { url, headers: init.headers };
    return { ok: true, json: async () => ({ events: [], source: 'vendor' }) };
  });
  assert.equal(feed.source, 'vendor');
  assert.equal(seen.url, 'https://provider.test/feed');
  assert.equal(seen.headers.authorization, 'Bearer fake');
});

// 2026-08-09 (issue #837, CEO architectural directive): API-Football Ultra must go out through a
// dedicated fixed public IP (a proxy) instead of Cloudflare Workers' shared egress IP pool.
// apiFootballPrematchUrls -- the real PREMATCH discovery/ingestion path -- must use the
// configured proxy when BETPRO_API_FOOTBALL_PROXY_BASE_URL is set, and fall back to the official
// endpoint (byte-identical to before this feature existed) when it isn't.
test('apiFootballPrematchUrls routes through the configured API-Football proxy base URL', () => {
  const urls = apiFootballPrematchUrls({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'https://api-football-proxy.example.com' }, Date.parse('2099-08-12T00:00:00.000Z'));
  assert.ok(urls.length > 0);
  for (const url of urls) assert.equal(new URL(url).origin, 'https://api-football-proxy.example.com');
});

test('apiFootballPrematchUrls uses the official endpoint directly when no proxy is configured', () => {
  const urls = apiFootballPrematchUrls({}, Date.parse('2099-08-12T00:00:00.000Z'));
  assert.ok(urls.length > 0);
  for (const url of urls) assert.equal(new URL(url).origin, new URL(API_FOOTBALL_BASE_URL).origin);
});

test('apiFootballPrematchUrls refuses a non-HTTPS configured proxy and falls back to the official endpoint', () => {
  const urls = apiFootballPrematchUrls({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'http://insecure-proxy.example.com' }, Date.parse('2099-08-12T00:00:00.000Z'));
  for (const url of urls) assert.equal(new URL(url).origin, new URL(API_FOOTBALL_BASE_URL).origin);
});

test('provider status redacts configured secrets', () => {
  const status = providerStatus({ BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER_URL: 'https://provider.test/feed', BETPRO_FEED_PROVIDER_TOKEN: 'fake' });
  assert.equal(status.configured, true);
  assert.deepEqual(status.secrets, [{ key: 'BETPRO_FEED_PROVIDER_TOKEN', value: '[REDACTED]' }]);
});

test('the-odds-api config requires API key from environment', () => {
  assert.throws(() => providerConfig({ BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER: 'the-odds-api' }), /provider_missing_env_BETPRO_THE_ODDS_API_KEY/);
});

test('the-odds-api canonicalizes h2h team names and draw', () => {
  const raw = fromTheOddsApi([{ id: 'evt1', sport_key: 'soccer_epl', sport_title: 'Premier League', commence_time: '2099-08-12T18:00:00.000Z', home_team: 'Arsenal', away_team: 'Chelsea', bookmakers: [{ key: 'b1', title: 'Book One', last_update: '2099-08-12T12:00:00.000Z', markets: [{ key: 'h2h', outcomes: [{ name: 'Arsenal', price: 1.9 }, { name: 'Draw', price: 3.4 }, { name: 'Chelsea', price: 4.1 }] }] }] }]);
  assert.deepEqual(raw.events[0].odds.map(odd => odd.selection), ['home', 'draw', 'away']);
  assert.equal(raw.events[0].odds[0].bookmaker, 'Book One');
});

test('the-odds-api preserves governed total lines without losing quote identity', () => {
  const raw = fromTheOddsApi([{ id: 'evt1', sport_key: 'soccer_epl', commence_time: '2099-08-12T18:00:00.000Z', home_team: 'Arsenal', away_team: 'Chelsea', bookmakers: [{ title: 'Book One', markets: [{ key: 'totals', outcomes: [{ name: 'Over', point: 2.5, price: 1.95 }, { name: 'Under', point: 2.5, price: 1.85 }, { name: 'Over', point: 3.5, price: 2.7 }] }] }] }]);
  assert.deepEqual(raw.events[0].odds.map(odd => `${odd.selection}:${odd.line}`), ['over:2.5', 'under:2.5', 'over:3.5']);
  assert.equal(raw.events[0].odds.every(odd => odd.bookmaker === 'Book One'), true);
});

// 2026-09-05 (#1346, superseding this test's original team-name-preserving expectation): API-Football
// labels Match Winner outcomes with the real team name, not literal "Home"/"Away" words. Before
// #1346 threaded fixture context (home/awayTeam) into normalizeSelection, those team-name labels
// were kept as-is here (e.g. 'real_madrid') -- but bet365-market-normalizer.js's canonicalSelection()
// downstream had no such fixture context and silently dropped every one of them as
// market_incomplete before reaching consensus or the probability model. #1346 fixed that by
// canonicalizing match_winner/asian_handicap/draw_no_bet selections to home/away/draw right here,
// using the fixture's own real team names -- see the Asian Handicap test below for the same
// resolution. This test now verifies that current, intentional behavior instead of the stale one.
test('api-football resolves Match Winner team-name selections to home/away/draw, retaining canonical market families', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 10, date: '2099-08-12T18:00:00.000Z' }, league: { name: 'La Liga' }, teams: { home: { name: 'Real Madrid' }, away: { name: 'Valencia' } }, bookmakers: [{ name: 'Book Two', bets: [
    { name: 'Match Winner', values: [{ value: 'Real Madrid', odd: '1.8' }, { value: 'Draw', odd: '3.6' }, { value: 'Valencia', odd: '4.5' }] },
    { name: 'Over/Under', values: [{ value: 'Over 2.5', odd: '1.9' }, { value: 'Under 2.5', odd: '1.9' }, { value: 'Over 3.5', odd: '2.6' }] },
    { name: 'Both Teams Score', values: [{ value: 'Sí', odd: '1.7' }, { value: 'No', odd: '2.1' }] }
  ] }] }] });
  assert.deepEqual(raw.events[0].odds.map(odd => `${odd.market}:${odd.selection}`), [
    'match_winner:home', 'match_winner:draw', 'match_winner:away',
    'btts:sí', 'btts:no'
  ]);
  assert.equal(raw.events[0].odds.every(odd => odd.bookmaker === 'Book Two'), true);
});

// 2026-09-05 (CTO P0, real production evidence): real API-Football Asian/European Handicap
// payloads label each outcome with the actual team name plus its signed line (e.g.
// "Real Madrid -0.5"), never literal "Home"/"Away" words -- every such quote was silently
// rejected as market_incomplete before ever reaching consensus or the independent probability
// model, because no fixture context reached the selection normalizer. This proves the real fix
// end-to-end via the exact same fromApiFootball() entrypoint the live cron uses.
test('api-football Asian Handicap selections labeled by real team name resolve to home/away using the fixture\'s own real team names', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 30, date: '2099-08-12T18:00:00.000Z' }, league: { name: 'La Liga' }, teams: { home: { name: 'Real Madrid' }, away: { name: 'Barcelona' } }, bookmakers: [{ name: 'Bet365', bets: [
    { name: 'Asian Handicap', values: [{ value: 'Real Madrid -0.5', odd: '1.95' }, { value: 'Barcelona +0.5', odd: '1.90' }] }
  ] }] }] });
  const handicapOdds = raw.events[0].odds.filter(odd => odd.market === 'asian_handicap');
  assert.equal(handicapOdds.length, 2);
  assert.ok(handicapOdds.find(odd => odd.selection === 'home'), 'the home team\'s real name must resolve to "home"');
  assert.ok(handicapOdds.find(odd => odd.selection === 'away'), 'the away team\'s real name must resolve to "away"');
});

test('empty or malformed outcomes are omitted instead of invented', () => {
  assert.equal(normalizeSelection('match_winner', { name: '' }, { homeTeam: 'Home', awayTeam: 'Away' }), null);
  assert.equal(normalizeSelection('total_goals', { name: '' }), null);
});

test('api-football adapter fails closed for live odds without required market metadata', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 20 }, league: { name: 'Live Cup' }, update: '2099-08-12T18:30:00.000Z', odds: [{ name: 'Over/Under', values: [{ value: 'Over', handicap: '2.5', odd: '1.95', suspended: false }, { value: 'Under', handicap: '2.5', odd: '1.85', suspended: true }] }] }] });
  assert.equal(raw.source, 'api-football');
  assert.deepEqual(raw.events, []);
});

test('api-football fetch enriches odds rows with batched fixture metadata', async () => {
  const env = {
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_FEED_PROVIDER: 'api-football',
    BETPRO_API_FOOTBALL_KEY: 'fake-key',
    BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds?date=2099-08-12'
  };
  const seen = [];
  const now = Date.parse('2099-08-12T12:00:00.000Z');
  const feed = await fetchProviderFeed(env, async (url) => {
    seen.push(url);
    if (url.includes('/fixtures?')) {
      return { ok: true, json: async () => ({ response: [{ fixture: { id: 10, date: '2099-08-12T18:00:00.000Z' }, league: { name: 'La Liga' }, teams: { home: { name: 'Real Madrid' }, away: { name: 'Valencia' } } }] }) };
    }
    return { ok: true, json: async () => ({ response: [{ fixture: { id: 10 }, league: { name: 'La Liga' }, update: '2099-08-12T12:00:00.000Z', bookmakers: [{ name: 'Book Two', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '1.8' }] }] }] }] }) };
  }, now);

  assert.equal(seen.length, 2);
  assert.match(seen[1], /\/fixtures\?ids=10/);
  assert.equal(feed.events.length, 1);
  assert.equal(feed.events[0].homeTeam, 'Real Madrid');
  assert.equal(feed.events[0].awayTeam, 'Valencia');
  assert.equal(feed.events[0].startsAt, '2099-08-12T18:00:00.000Z');
  assert.equal(feed.events[0].odds[0].selection, 'home');
});

// Diagnosis: this is the PREMATCH feed ingestion path's own API-Football fetch (a 4th instance of
// the same "untracked direct fetch invisible to the shared per-minute budget" defect already fixed
// this session in current-team-news, automatic-shadow-settlement, and targeted-live-history), now
// reachable via provider-orchestrator.js whenever API-Football is the selected/fallback provider.
test('api-football prematch feed routes through the shared API-Football backpressure queue instead of an untracked direct fetch', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  // Simulate another real, already-queued API-Football consumer having just observed a
  // nearly-exhausted per-minute budget.
  await limiter.requestRows({ url: 'https://api.test/live-lane-consumer', fetchImpl: async () => fakeResponse({ remaining: 1 }) });
  const waitsBefore = clock.waits.length;
  const env = {
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_FEED_PROVIDER: 'api-football',
    BETPRO_API_FOOTBALL_KEY: 'fake-key',
    BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds?date=2099-08-12'
  };
  const now = Date.parse('2099-08-12T12:00:00.000Z');
  const fetchImpl = async () => fakeResponse({ remaining: 5, payload: { errors: {}, response: [{
    fixture: { id: 10, date: '2099-08-12T18:00:00.000Z' }, league: { name: 'La Liga' },
    teams: { home: { name: 'Real Madrid' }, away: { name: 'Valencia' } },
    bookmakers: [{ name: 'Book Two', bets: [{ name: 'Match Winner', values: [{ value: 'Real Madrid', odd: '1.8' }] }] }]
  }] } });
  const feed = await fetchProviderFeed(env, fetchImpl, now, limiter.requestRows);
  assert.equal(feed.events.length, 1);
  assert.equal(feed.events[0].homeTeam, 'Real Madrid');
  assert.ok(clock.waits.length > waitsBefore, 'the prematch feed lookup must wait on the same shared queue state a real API-Football consumer already established, instead of firing as an untracked direct fetch invisible to it');
});

// 2026-08-04: real production evidence -- every scan observed today -- showed this exact path
// failing 100% of the time with TIMEOUT after ~60s across 13-16 requests, while the same real
// API-Football account responded in under a second on every other call site this session. Root
// cause: the abort timer used to start the instant fetchJson() was called, BEFORE the request
// ever entered the shared backpressure queue, so it could (and, per real evidence, reliably did)
// fire while the request was still queued -- aborting it before the real network call ever began.
test('api-football prematch feed survives real queue wait longer than the configured provider timeout', async () => {
  const env = {
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_FEED_PROVIDER: 'api-football',
    BETPRO_API_FOOTBALL_KEY: 'fake-key',
    BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds?date=2099-08-12',
    BETPRO_FEED_TIMEOUT_MS: '10'
  };
  const now = Date.parse('2099-08-12T12:00:00.000Z');
  const requestRows = async ({ fetchImpl }) => {
    // Simulate the shared queue making this consumer wait behind other real traffic for longer
    // than the configured 10ms provider timeout -- exactly the scenario a real, busy per-minute
    // queue produces -- before the real network call even fires.
    await new Promise(resolve => setTimeout(resolve, 30));
    const response = await fetchImpl('https://v3.football.api-sports.io/odds?date=2099-08-12', {});
    return response.json();
  };
  // Matches real fetch()/undici semantics: a request made against an already-aborted signal
  // rejects immediately with an AbortError, regardless of how long it would otherwise have taken.
  const fetchImpl = async (url, init = {}) => {
    if (init.signal?.aborted) { const error = new Error('The operation was aborted'); error.name = 'AbortError'; throw error; }
    return { ok: true, status: 200, json: async () => ({ errors: {}, response: [{
      fixture: { id: 10, date: '2099-08-12T18:00:00.000Z' }, league: { name: 'La Liga' },
      teams: { home: { name: 'Real Madrid' }, away: { name: 'Valencia' } },
      bookmakers: [{ name: 'Book Two', bets: [{ name: 'Match Winner', values: [{ value: 'Real Madrid', odd: '1.8' }] }] }]
    }] }) };
  };
  const feed = await fetchProviderFeed(env, fetchImpl, now, requestRows);
  assert.equal(feed.events.length, 1);
  assert.equal(feed.events[0].homeTeam, 'Real Madrid');
});

// Issue #837 (CEO directive, cross-isolate rate coordination): real evidence tonight showed this
// exact path (the automatic api-football fallback taken whenever The Odds API's own daily budget
// is exhausted) still hitting a real MINUTE_RATE_LIMITED on its very first request in a fresh
// isolate, because it never passed env.LIVE_KV through to the shared backpressure singleton --
// so it could never benefit from another isolate's already-persisted real rate state.
function memoryKv(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, async get(key) { return map.has(key) ? map.get(key) : null; }, async put(key, value) { map.set(key, value); } };
}
test('api-football prematch feed threads env.LIVE_KV through to the shared backpressure singleton as a cross-isolate store', async () => {
  const clock = fakeClock();
  const limiter = createApiFootballBackpressure({ now: clock.now, sleepImpl: clock.sleep });
  const store = memoryKv({ 'provider:api-football:rate-state:v1': JSON.stringify({ limit: 10, remaining: 1, windowStartedAt: 1000 }) });
  const env = {
    BETPRO_FEED_PROVIDER_ENABLED: 'true',
    BETPRO_FEED_PROVIDER: 'api-football',
    BETPRO_API_FOOTBALL_KEY: 'fake-key',
    BETPRO_API_FOOTBALL_URL: 'https://v3.football.api-sports.io/odds?date=2099-08-12',
    LIVE_KV: store
  };
  const now = Date.parse('2099-08-12T12:00:00.000Z');
  const fetchImpl = async () => fakeResponse({ remaining: 5, payload: { errors: {}, response: [{
    fixture: { id: 10, date: '2099-08-12T18:00:00.000Z' }, league: { name: 'La Liga' },
    teams: { home: { name: 'Real Madrid' }, away: { name: 'Valencia' } },
    bookmakers: [{ name: 'Book Two', bets: [{ name: 'Match Winner', values: [{ value: 'Real Madrid', odd: '1.8' }] }] }]
  }] } });
  const feed = await fetchProviderFeed(env, fetchImpl, now, limiter.requestRows);
  assert.equal(feed.events.length, 1);
  // This isolate's own in-memory state started blank (never called requestRows before), but the
  // KV store already recorded another isolate's real remaining=1 within the current window --
  // the request must have waited for that, proving the store was actually threaded through
  // rather than silently dropped anywhere along fetchProviderFeed -> fetchApiFootballPrematchFeed
  // -> fetchJson -> requestRows.
  assert.ok(clock.waits.some(ms => ms >= 55000), 'a real cross-isolate low-remaining state persisted in KV must be honored, not ignored');
});

test('api-football adapter drops rows still missing required fixture metadata', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 10 }, update: '2099-08-12T12:00:00.000Z', bookmakers: [{ name: 'Book Two', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '1.8' }] }] }] }] });
  assert.deepEqual(raw.events, []);
});