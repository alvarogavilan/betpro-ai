// TEMPORARY (one-time production quota verification, see CURRENT_PRODUCTION_BLOCKER.md).
// Revert alongside the theOddsApiQuota capture once the real production reading is obtained.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchActiveTheOddsApiFootball, quotaFromHeaders } = require('../src/ingestion/the-odds-api-active-football');

function headerResponse(headers = {}, body = []) {
  return {
    ok: true,
    status: 200,
    headers: { get: key => (key in headers ? headers[key] : null) },
    json: async () => body,
  };
}

test('quotaFromHeaders reads x-requests-remaining/used/last without throwing on a headerless response', () => {
  assert.deepEqual(quotaFromHeaders(undefined), { requestsRemaining: null, requestsUsed: null, requestsLast: null });
  assert.deepEqual(
    quotaFromHeaders(headerResponse({ 'x-requests-remaining': '412', 'x-requests-used': '88', 'x-requests-last': '5' })),
    { requestsRemaining: '412', requestsUsed: '88', requestsLast: '5' }
  );
});

test('fetchActiveTheOddsApiFootball surfaces the real quota headers from the /sports/ call in discovery diagnostics', async () => {
  const fetchImpl = async url => {
    if (String(url).includes('/sports/') && !String(url).includes('/events'))
      return headerResponse({ 'x-requests-remaining': '9000', 'x-requests-used': '1000' }, []);
    return headerResponse({}, []);
  };
  const result = await fetchActiveTheOddsApiFootball({ BETPRO_THE_ODDS_API_KEY: 'key' }, fetchImpl, Date.now(), []);
  assert.deepEqual(result.discovery.theOddsApiQuota, { requestsRemaining: '9000', requestsUsed: '1000', requestsLast: null });
});
