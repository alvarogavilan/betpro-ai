// TEMPORARY (one-time, zero-credit 422 root-cause diagnostic, see
// docs/operations/CURRENT_PRODUCTION_BLOCKER.md). Revert once the fix lands.
const test = require('node:test');
const assert = require('node:assert/strict');
const { diagnoseOddsApiEventsFormat } = require('../src/operations/odds-api-events-format-diagnostic-admin.js');

function response(status, body) {
  return { status, ok: status >= 200 && status < 300, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
}

test('diagnoseOddsApiEventsFormat never calls /odds/ and reports missing key without crashing', async () => {
  const result = await diagnoseOddsApiEventsFormat({}, async () => response(200, []));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'BETPRO_THE_ODDS_API_KEY_MISSING');
});

test('diagnoseOddsApiEventsFormat parses a /sports/ body larger than the 2000-char display-truncation limit', async () => {
  const manySports = Array.from({ length: 200 }, (_, i) => ({ key: `soccer_filler_${i}`, group: 'Other', active: true, has_outrights: false }))
    .concat([{ key: 'soccer_epl', group: 'Soccer', active: true, has_outrights: false }]);
  const fetchImpl = async url => {
    if (String(url).includes('/sports/?')) return response(200, manySports);
    return response(200, []);
  };
  const result = await diagnoseOddsApiEventsFormat({ BETPRO_THE_ODDS_API_KEY: 'key' }, fetchImpl);
  assert.equal(result.ok, true, 'must find a sample sport key even when the /sports/ body exceeds the display-truncation length');
  assert.equal(result.sampleSportKey, 'soccer_epl');
});

test('diagnoseOddsApiEventsFormat tries 3 date-param variants against /sports/{key}/events only, never /odds/', async () => {
  const calledUrls = [];
  const fetchImpl = async url => {
    calledUrls.push(String(url));
    if (String(url).includes('/sports/?')) return response(200, [{ key: 'soccer_epl', group: 'Soccer', active: true, has_outrights: false }]);
    if (String(url).includes('/events')) {
      if (String(url).includes('.') && /\d{3}Z/.test(String(url))) return response(422, { message: 'commenceTimeFrom is invalid' });
      return response(200, []);
    }
    throw new Error('unexpected call: ' + url);
  };
  const result = await diagnoseOddsApiEventsFormat({ BETPRO_THE_ODDS_API_KEY: 'key' }, fetchImpl);
  assert.equal(result.ok, true);
  assert.equal(result.variants.length, 3);
  assert.ok(calledUrls.every(url => !url.includes('/odds/')), 'must never call /odds/');
  const withMs = result.variants.find(v => v.label === 'current_code_shape_with_milliseconds');
  assert.equal(withMs.status, 422);
  const withoutMs = result.variants.find(v => v.label === 'without_milliseconds');
  assert.equal(withoutMs.status, 200);
});
