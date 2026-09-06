const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_SPORT_SCAN_LIMIT,
  MAX_SPORT_SCAN_LIMIT,
  DEFAULT_ODDS_SPORT_LIMIT,
  MAX_GUIDED_ODDS_SPORT_LIMIT,
  resolveDiscoveryLimits
} = require('../src/ingestion/the-odds-api-active-football');

const TARGETS = [{ competition: 'Uruguay Primera Division' }];

test('without a Bet365 catalog, configured limits below the default are honored', () => {
  assert.deepEqual(resolveDiscoveryLimits({
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT: '24',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT: '2'
  }, []), { scanLimit: 24, oddsSportLimit: 2, guidedByBet365Catalog: false });
});

// 2026-09-06: PR #1367 raised the free (zero-credit, discovery-only) scan breadth ceiling from
// DEFAULT_SPORT_SCAN_LIMIT (40) to MAX_SPORT_SCAN_LIMIT (100) -- scanLimit only bounds how many
// /events discovery calls are made, which the docs confirm are free, so 90 is now genuinely
// "honored", not clamped down to the old default.
test('without a Bet365 catalog, configured limits up to the hard cap are honored', () => {
  assert.deepEqual(resolveDiscoveryLimits({
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT: '90',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT: '20'
  }, []), { scanLimit: 90, oddsSportLimit: MAX_GUIDED_ODDS_SPORT_LIMIT, guidedByBet365Catalog: false });
});

test('with no configuration, both lanes fall back to their defaults', () => {
  assert.deepEqual(resolveDiscoveryLimits({}, []), {
    scanLimit: DEFAULT_SPORT_SCAN_LIMIT,
    oddsSportLimit: DEFAULT_ODDS_SPORT_LIMIT,
    guidedByBet365Catalog: false
  });
  assert.deepEqual(resolveDiscoveryLimits({}, TARGETS), {
    scanLimit: DEFAULT_SPORT_SCAN_LIMIT,
    oddsSportLimit: DEFAULT_ODDS_SPORT_LIMIT,
    guidedByBet365Catalog: true
  });
});

test('a Bet365 catalog forces the full scan breadth even when configured lower', () => {
  assert.deepEqual(resolveDiscoveryLimits({
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT: '24',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT: '1'
  }, TARGETS), { scanLimit: DEFAULT_SPORT_SCAN_LIMIT, oddsSportLimit: DEFAULT_ODDS_SPORT_LIMIT, guidedByBet365Catalog: true });
});

test('a Bet365 catalog still allows an explicit audit expansion up to the guided maximum', () => {
  assert.deepEqual(resolveDiscoveryLimits({
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT: String(MAX_GUIDED_ODDS_SPORT_LIMIT)
  }, TARGETS), { scanLimit: DEFAULT_SPORT_SCAN_LIMIT, oddsSportLimit: MAX_GUIDED_ODDS_SPORT_LIMIT, guidedByBet365Catalog: true });
});

test('a Bet365 catalog caps a runaway configured value at the guided maximum, never above it', () => {
  assert.deepEqual(resolveDiscoveryLimits({
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT: '99999',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT: '99999'
  }, TARGETS), { scanLimit: MAX_SPORT_SCAN_LIMIT, oddsSportLimit: MAX_GUIDED_ODDS_SPORT_LIMIT, guidedByBet365Catalog: true });
});

test('invalid configured input fails closed to the safe default in every lane', () => {
  const invalidValues = ['0', '-5', 'not-a-number', '', null, undefined, 'NaN'];
  for (const value of invalidValues) {
    assert.deepEqual(resolveDiscoveryLimits({
      BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT: value,
      BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT: value
    }, []), { scanLimit: DEFAULT_SPORT_SCAN_LIMIT, oddsSportLimit: DEFAULT_ODDS_SPORT_LIMIT, guidedByBet365Catalog: false });
    assert.deepEqual(resolveDiscoveryLimits({
      BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT: value,
      BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT: value
    }, TARGETS), { scanLimit: DEFAULT_SPORT_SCAN_LIMIT, oddsSportLimit: DEFAULT_ODDS_SPORT_LIMIT, guidedByBet365Catalog: true });
  }
});

test('guidance is driven only by the presence of target events, independent of limit configuration', () => {
  assert.equal(resolveDiscoveryLimits({}, []).guidedByBet365Catalog, false);
  assert.equal(resolveDiscoveryLimits({}, TARGETS).guidedByBet365Catalog, true);
  assert.equal(resolveDiscoveryLimits({}, [{}]).guidedByBet365Catalog, true);
});
