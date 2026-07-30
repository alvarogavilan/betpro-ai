// TEMPORARY (one-time rotated-key + bookmaker-coverage validation, see
// docs/operations/CURRENT_PRODUCTION_BLOCKER.md). Revert alongside the capture code
// once the real production reading is obtained.
const test = require('node:test');
const assert = require('node:assert/strict');
const { quotaFromHeaders, fetchActiveTheOddsApiFootball } = require('../src/ingestion/the-odds-api-active-football');
const { buildMarketConsensus } = require('../src/ingestion/feed-pipeline');
const { theOddsApiKeyValidation } = require('../src/operations/first-pick-audit-admin');

function headerResponse(status, headers = {}, body = []) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: key => (key in headers ? headers[key] : null) },
    json: async () => body,
  };
}

test('quotaFromHeaders reads status + x-requests-remaining/used/last without throwing on a headerless response', () => {
  assert.deepEqual(quotaFromHeaders(undefined), { status: null, requestsRemaining: null, requestsUsed: null, requestsLast: null });
  assert.deepEqual(
    quotaFromHeaders(headerResponse(200, { 'x-requests-remaining': '498', 'x-requests-used': '2', 'x-requests-last': '1' })),
    { status: 200, requestsRemaining: '498', requestsUsed: '2', requestsLast: '1' }
  );
});

test('fetchActiveTheOddsApiFootball captures a keyValidation call log across every real HTTP call in one cycle', async () => {
  const fetchImpl = async url => {
    const u = String(url);
    if (u.includes('/sports/') && !u.includes('/events') && !u.includes('/odds/'))
      return headerResponse(200, { 'x-requests-remaining': '499', 'x-requests-used': '1' }, [
        { key: 'soccer_epl', group: 'Soccer', title: 'EPL', active: true, has_outrights: false },
      ]);
    if (u.includes('/events'))
      return headerResponse(200, { 'x-requests-remaining': '498', 'x-requests-used': '2' }, []);
    return headerResponse(200, {}, []);
  };
  const result = await fetchActiveTheOddsApiFootball({ BETPRO_THE_ODDS_API_KEY: 'key' }, fetchImpl, Date.now(), []);
  const calls = result.discovery.keyValidation.calls;
  assert.ok(calls.length >= 2, 'expected at least one /sports/ call and one /events call to be logged');
  assert.equal(calls[0].label, 'sports');
  assert.equal(calls[0].status, 200);
  assert.equal(calls[0].requestsRemaining, '499');
});

test('fetchActiveTheOddsApiFootball surfaces a 401/403 immediately via keyValidation instead of silently retrying forever', async () => {
  const fetchImpl = async () => headerResponse(401, {});
  await assert.rejects(
    () => fetchActiveTheOddsApiFootball({ BETPRO_THE_ODDS_API_KEY: 'bad-key' }, fetchImpl, Date.now(), []),
    /provider_http_401/
  );
});

test('buildMarketConsensus records bookmaker-coverage diagnostics only when a diagnostics array is passed (backward compatible default)', () => {
  const now = Date.now();
  const freshTs = new Date(now - 60000).toISOString();
  const rows = [
    { eventId: 'e1', bookmaker: 'Marathonbet', market: 'h2h', family: 'match_winner', period: 'full_match', selection: 'home', odd: 2.1, quoteTimestamp: freshTs },
    { eventId: 'e1', bookmaker: 'Marathonbet', market: 'h2h', family: 'match_winner', period: 'full_match', selection: 'draw', odd: 3.1, quoteTimestamp: freshTs },
    { eventId: 'e1', bookmaker: 'Marathonbet', market: 'h2h', family: 'match_winner', period: 'full_match', selection: 'away', odd: 3.4, quoteTimestamp: freshTs },
  ];
  const rejectedNoDiagnostics = [];
  buildMarketConsensus(rows, rejectedNoDiagnostics, now);
  assert.equal(rejectedNoDiagnostics.filter(r => r.reason === 'insufficient_bookmakers').length, 3);

  const diagnostics = [], rejectedWithDiagnostics = [];
  buildMarketConsensus(rows, rejectedWithDiagnostics, now, diagnostics);
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].validBookmakers, 1);
  assert.deepEqual(diagnostics[0].bookmakersSeen, ['marathonbet']);
  assert.equal(diagnostics[0].quotes.length, 3);
});

test('theOddsApiKeyValidation extracts the calls array from the last attempt carrying runtimeDiagnostics.discovery.keyValidation', () => {
  assert.equal(theOddsApiKeyValidation({}), null);
  const feed = { attempts: [{ runtimeDiagnostics: { discovery: { keyValidation: { calls: [{ label: 'sports', status: 200 }] } } } }] };
  assert.deepEqual(theOddsApiKeyValidation(feed), [{ label: 'sports', status: 200 }]);
});
