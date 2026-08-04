const test = require('node:test');
const assert = require('node:assert/strict');
const {
  commenceTimeParam,
  isStructuralEventsFormatError,
  eventsDiscoveryForSport,
  eventsDiscoveryTelemetry,
  fetchActiveTheOddsApiFootball
} = require('../../src/ingestion/the-odds-api-active-football');

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, headers: { get: () => null }, json: async () => body };
}

test('commenceTimeParam strips milliseconds -- the exact format The Odds API requires', () => {
  const ms = Date.parse('2026-07-30T04:54:30.337Z');
  assert.equal(commenceTimeParam(ms), '2026-07-30T04:54:30Z');
});

test('isStructuralEventsFormatError recognizes the real provider error codes for commence-time params', () => {
  assert.equal(isStructuralEventsFormatError('INVALID_COMMENCE_TIME_FROM'), true);
  assert.equal(isStructuralEventsFormatError('INVALID_COMMENCE_TIME_TO'), true);
  assert.equal(isStructuralEventsFormatError('INVALID_API_KEY'), false);
  assert.equal(isStructuralEventsFormatError(null), false);
});

test('eventsDiscoveryForSport: fail-before shape -- a millisecond-inclusive commenceTimeFrom reproduces the real 422', async () => {
  // Mirrors the exact real production response captured via the zero-credit
  // diagnostic (issue #254, run 30515091859).
  const fetchImpl = async url => {
    if (String(url).includes('.') && /\d{3}Z/.test(String(url))) {
      return jsonResponse(422, { message: 'Invalid commenceTimeFrom parameter. The format must be YYYY-MM-DDTHH:MM:SSZ, for example 2020-11-24T16:05:00Z', error_code: 'INVALID_COMMENCE_TIME_FROM' });
    }
    return jsonResponse(200, []);
  };
  const badFrom = new Date(Date.now()).toISOString(); // includes milliseconds -- the pre-fix bug shape
  const result = await eventsDiscoveryForSport({ key: 'soccer_epl' }, { apiKey: 'key', from: badFrom, to: badFrom, fetchImpl, targetEvents: [], nowMs: Date.now() });
  assert.equal(result.error, 'provider_http_422');
  assert.equal(result.providerErrorCode, 'INVALID_COMMENCE_TIME_FROM');
  assert.equal(result.events.length, 0);
});

test('eventsDiscoveryForSport: pass-after -- commenceTimeParam-formatted dates succeed with real events', async () => {
  const fetchImpl = async () => jsonResponse(200, [
    { id: 'evt1', sport_key: 'soccer_epl', commence_time: new Date(Date.now() + 3600_000).toISOString(), home_team: 'A', away_team: 'B' }
  ]);
  const nowMs = Date.now();
  const result = await eventsDiscoveryForSport({ key: 'soccer_epl' }, { apiKey: 'key', from: commenceTimeParam(nowMs), to: commenceTimeParam(nowMs + 24 * 3600_000), fetchImpl, targetEvents: [], nowMs });
  assert.equal(result.error, null);
  assert.equal(result.events.length, 1);
});

test('fetchActiveTheOddsApiFootball: circuit breaker stops after exactly one structural 422 instead of repeating it across every sport', async () => {
  let eventsCallCount = 0;
  const fetchImpl = async url => {
    const u = String(url);
    if (u.includes('/sports/?')) {
      return jsonResponse(200, [
        { key: 'soccer_alpha', group: 'Soccer', active: true, has_outrights: false },
        { key: 'soccer_beta', group: 'Soccer', active: true, has_outrights: false },
        { key: 'soccer_gamma', group: 'Soccer', active: true, has_outrights: false },
        { key: 'soccer_delta', group: 'Soccer', active: true, has_outrights: false }
      ]);
    }
    if (u.includes('/events')) {
      eventsCallCount += 1;
      return jsonResponse(422, { message: 'Invalid commenceTimeFrom parameter.', error_code: 'INVALID_COMMENCE_TIME_FROM' });
    }
    throw new Error('unexpected call: ' + u);
  };
  const result = await fetchActiveTheOddsApiFootball({ BETPRO_THE_ODDS_API_KEY: 'key' }, fetchImpl, Date.now(), []);
  assert.equal(eventsCallCount, 1, 'only the first (probe) sport should ever be attempted once a structural format error is seen');
  assert.equal(result.discovery.eventsDiscoveryTelemetry.sportsAttempted, 1);
  assert.equal(result.discovery.eventsDiscoveryTelemetry.sportsSkippedByCircuitBreaker, 3);
  assert.equal(result.discovery.eventsDiscoveryTelemetry.creditsConsumed, 0);
});

test('eventsDiscoveryTelemetry counts attempted/useful/failed/skipped correctly', () => {
  const rows = [
    { events: [{ id: 1 }], error: null, skipped: false },
    { events: [], error: 'provider_http_422', skipped: false },
    { events: [], error: 'events_discovery_circuit_breaker_skipped:X', skipped: true },
    { events: [], error: 'events_discovery_circuit_breaker_skipped:X', skipped: true }
  ];
  const telemetry = eventsDiscoveryTelemetry(rows);
  assert.deepEqual(telemetry, { sportsAttempted: 2, sportsUseful: 1, sportsFailed: 1, sportsSkippedByCircuitBreaker: 2, creditsConsumed: 0 });
});
