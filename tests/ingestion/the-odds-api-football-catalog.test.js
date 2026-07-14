const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_MAX_REQUESTS,
  MAX_PREMATCH_WINDOW_MS,
  configuredSportKey,
  sportKeys,
  sportUrl,
  withinWindow,
  fetchFootballCatalog
} = require('../../src/ingestion/the-odds-api-football-catalog');

const NOW = Date.parse('2026-07-14T12:00:00.000Z');
const BASE = 'https://api.the-odds-api.com/v4/sports/soccer_epl/odds?apiKey=secret&regions=eu&markets=h2h';

test('keeps configured sport first and bounds requests without duplicates', () => {
  assert.equal(configuredSportKey(BASE), 'soccer_epl');
  const keys = sportKeys({
    BETPRO_THE_ODDS_API_SPORT_KEYS: 'soccer_usa_mls,soccer_epl,soccer_china_superleague',
    BETPRO_THE_ODDS_API_MAX_SPORT_REQUESTS: '3'
  }, BASE);
  assert.deepEqual(keys, ['soccer_epl', 'soccer_usa_mls', 'soccer_china_superleague']);
  assert.ok(DEFAULT_MAX_REQUESTS <= 5);
});

test('builds sport-specific URLs with a strict 24-hour window', () => {
  const url = new URL(sportUrl(BASE, 'soccer_usa_mls', NOW));
  assert.equal(url.pathname, '/v4/sports/soccer_usa_mls/odds');
  assert.equal(url.searchParams.get('apiKey'), 'secret');
  assert.equal(url.searchParams.get('commenceTimeFrom'), '2026-07-14T12:00:00.000Z');
  assert.equal(url.searchParams.get('commenceTimeTo'), '2026-07-15T12:00:00.000Z');
});

test('accepts only future events inside the 24-hour window', () => {
  assert.equal(withinWindow({ commence_time: '2026-07-14T13:00:00.000Z' }, NOW), true);
  assert.equal(withinWindow({ commence_time: '2026-07-14T11:59:59.000Z' }, NOW), false);
  assert.equal(withinWindow({ commence_time: new Date(NOW + MAX_PREMATCH_WINDOW_MS + 1).toISOString() }, NOW), false);
});

test('merges competitions, deduplicates events and tolerates a partial failure', async () => {
  const calls = [];
  const result = await fetchFootballCatalog({
    env: {
      BETPRO_THE_ODDS_API_SPORT_KEYS: 'soccer_usa_mls,soccer_china_superleague',
      BETPRO_THE_ODDS_API_MAX_SPORT_REQUESTS: '3'
    },
    configuredUrl: BASE,
    nowMs: NOW,
    fetchJson: async url => {
      const key = configuredSportKey(url);
      calls.push(key);
      if (key === 'soccer_usa_mls') throw new Error('provider_http_429');
      if (key === 'soccer_epl') return [
        { id: 'same', commence_time: '2026-07-14T14:00:00.000Z' },
        { id: 'late', commence_time: '2026-07-16T14:00:00.000Z' }
      ];
      return [
        { id: 'same', commence_time: '2026-07-14T14:00:00.000Z' },
        { id: 'china', commence_time: '2026-07-14T16:00:00.000Z' }
      ];
    }
  });
  assert.deepEqual(calls, ['soccer_epl', 'soccer_usa_mls', 'soccer_china_superleague']);
  assert.deepEqual(result.events.map(event => event.id).sort(), ['china', 'same']);
  assert.equal(result.attempts.filter(attempt => attempt.ok).length, 2);
  assert.equal(result.attempts.filter(attempt => !attempt.ok).length, 1);
  assert.equal(result.windowHours, 24);
});

test('fails closed when every competition request fails', async () => {
  await assert.rejects(
    fetchFootballCatalog({
      env: { BETPRO_THE_ODDS_API_MAX_SPORT_REQUESTS: '2' },
      configuredUrl: BASE,
      nowMs: NOW,
      fetchJson: async () => { throw new Error('provider_http_500'); }
    }),
    /the_odds_api_catalog_all_requests_failed/
  );
});
