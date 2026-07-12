const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchProviderFeed, providerConfig, providerStatus, fromTheOddsApi, fromApiFootball } = require('../../src/ingestion/provider-adapters');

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

test('the-odds-api adapter maps bookmakers and markets into canonical raw feed', () => {
  const raw = fromTheOddsApi([{ id: 'evt1', sport_key: 'soccer_epl', sport_title: 'Premier League', commence_time: '2099-08-12T18:00:00.000Z', home_team: 'Arsenal', away_team: 'Chelsea', bookmakers: [{ key: 'b1', title: 'Book One', last_update: '2026-07-12T00:00:00.000Z', markets: [{ key: 'h2h', outcomes: [{ name: 'Arsenal', price: 1.9 }] }] }] }]);
  assert.equal(raw.source, 'the-odds-api');
  assert.equal(raw.events[0].odds[0].market, 'match_winner');
  assert.equal(raw.events[0].odds[0].decimalOdd, 1.9);
});

test('api-football adapter maps nested bookmaker odds into canonical raw feed', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 10, date: '2099-08-12T18:00:00.000Z' }, league: { name: 'La Liga' }, teams: { home: { name: 'Real Madrid' }, away: { name: 'Valencia' } }, bookmakers: [{ name: 'Book Two', bets: [{ name: 'Match Winner', values: [{ value: 'Real Madrid', odd: '1.8' }] }] }] }] });
  assert.equal(raw.source, 'api-football');
  assert.equal(raw.events[0].homeTeam, 'Real Madrid');
  assert.equal(raw.events[0].odds[0].market, 'match_winner');
});


test('api-football adapter maps live odds endpoint response without bookmaker filters', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 20 }, league: { name: 'Live Cup' }, update: '2026-07-12T18:30:00.000Z', odds: [{ name: 'Over/Under', values: [{ value: 'Over', handicap: '2.5', odd: '1.95', suspended: false }, { value: 'Under', handicap: '2.5', odd: '1.85', suspended: true }] }] }] });
  assert.equal(raw.source, 'api-football');
  assert.equal(raw.events[0].status, 'in_progress');
  assert.equal(raw.events[0].odds.length, 1);
  assert.equal(raw.events[0].odds[0].market, 'total_goals_over_2_5');
  assert.equal(raw.events[0].odds[0].selection, 'Over 2.5');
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
  const feed = await fetchProviderFeed(env, async (url) => {
    seen.push(url);
    if (url.includes('/fixtures?')) {
      return { ok: true, json: async () => ({ response: [{ fixture: { id: 10, date: '2099-08-12T18:00:00.000Z' }, league: { name: 'La Liga' }, teams: { home: { name: 'Real Madrid' }, away: { name: 'Valencia' } } }] }) };
    }
    return { ok: true, json: async () => ({ response: [{ fixture: { id: 10 }, league: { name: 'La Liga' }, update: '2099-08-12T12:00:00.000Z', bookmakers: [{ name: 'Book Two', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '1.8' }] }] }] }] }) };
  });

  assert.equal(seen.length, 2);
  assert.match(seen[1], /\/fixtures\?ids=10/);
  assert.equal(feed.events.length, 1);
  assert.equal(feed.events[0].homeTeam, 'Real Madrid');
  assert.equal(feed.events[0].awayTeam, 'Valencia');
  assert.equal(feed.events[0].startsAt, '2099-08-12T18:00:00.000Z');
});

test('api-football adapter drops rows still missing required fixture metadata', () => {
  const raw = fromApiFootball({ response: [{ fixture: { id: 10 }, update: '2099-08-12T12:00:00.000Z', bookmakers: [{ name: 'Book Two', bets: [{ name: 'Match Winner', values: [{ value: 'Home', odd: '1.8' }] }] }] }] });
  assert.deepEqual(raw.events, []);
});
