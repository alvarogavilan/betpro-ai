const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchProviderFeed, providerConfig, providerStatus, fromTheOddsApi, fromApiFootball, normalizeSelection } = require('../../src/ingestion/provider-adapters');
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

test('the-odds-api canonicalizes only totals line 2.5', () => {
  const raw = fromTheOddsApi([{ id: 'evt1', sport_key: 'soccer_epl', commence_time: '2099-08-12T18:00:00.000Z', home_team: 'Arsenal', away_team: 'Chelsea', bookmakers: [{ title: 'Book One', markets: [{ key: 'totals', outcomes: [{ name: 'Over', point: 2.5, price: 1.95 }, { name: 'Under', point: 2.5, price: 1.85 }, { name: 'Over', point: 3.5, price: 2.7 }] }] }] }]);
  assert.deepEqual(raw.events[0].odds.map(odd => odd.selection), ['over', 'under']);
});

test('api-football canonicalizes 1X2, totals and BTTS selections', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 10, date: '2099-08-12T18:00:00.000Z' }, league: { name: 'La Liga' }, teams: { home: { name: 'Real Madrid' }, away: { name: 'Valencia' } }, bookmakers: [{ name: 'Book Two', bets: [
    { name: 'Match Winner', values: [{ value: 'Real Madrid', odd: '1.8' }, { value: 'Draw', odd: '3.6' }, { value: 'Valencia', odd: '4.5' }] },
    { name: 'Over/Under', values: [{ value: 'Over 2.5', odd: '1.9' }, { value: 'Under 2.5', odd: '1.9' }, { value: 'Over 3.5', odd: '2.6' }] },
    { name: 'Both Teams Score', values: [{ value: 'Sí', odd: '1.7' }, { value: 'No', odd: '2.1' }] }
  ] }] }] });
  assert.deepEqual(raw.events[0].odds.map(odd => `${odd.market}:${odd.selection}`), [
    'match_winner:home', 'match_winner:draw', 'match_winner:away',
    'total_goals_over_2_5:over', 'total_goals_over_2_5:under',
    'both_teams_to_score:yes', 'both_teams_to_score:no'
  ]);
});

test('unknown or unsafe outcomes are omitted instead of invented', () => {
  assert.equal(normalizeSelection('match_winner', { name: 'Special Boost' }, { homeTeam: 'Home', awayTeam: 'Away' }), null);
  assert.equal(normalizeSelection('total_goals_over_2_5', { name: 'Over 3.5' }), null);
});

test('api-football adapter maps live odds endpoint response without bookmaker filters', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 20 }, league: { name: 'Live Cup' }, update: '2099-08-12T18:30:00.000Z', odds: [{ name: 'Over/Under', values: [{ value: 'Over', handicap: '2.5', odd: '1.95', suspended: false }, { value: 'Under', handicap: '2.5', odd: '1.85', suspended: true }] }] }] });
  assert.equal(raw.source, 'api-football');
  assert.equal(raw.events[0].status, 'in_progress');
  assert.equal(raw.events[0].odds.length, 1);
  assert.equal(raw.events[0].odds[0].market, 'total_goals_over_2_5');
  assert.equal(raw.events[0].odds[0].selection, 'over');
  assert.equal(raw.events[0].odds[0].bookmaker, 'API-Football live odds');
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

test('api-football adapter drops rows still missing required fixture metadata', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 10 }, update: '2099-08-12T12:00:00.000Z', bookmakers: [{ name: 'Book Two', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '1.8' }] }] }] }] });
  assert.deepEqual(raw.events, []);
});