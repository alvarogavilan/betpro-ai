const test = require('node:test');
const assert = require('node:assert/strict');
const { activeDiscoveryEnabled } = require('../../src/ingestion/provider-orchestrator');

test('enables mature The Odds API football discovery by default', () => {
  assert.equal(activeDiscoveryEnabled({}), true);
  assert.equal(activeDiscoveryEnabled({ BETPRO_THE_ODDS_API_URL: 'https://example.invalid/fixed-league' }), true);
});

test('allows an explicit emergency disable without changing provider credentials', () => {
  assert.equal(activeDiscoveryEnabled({ BETPRO_THE_ODDS_API_ACTIVE_DISCOVERY: 'false' }), false);
  assert.equal(activeDiscoveryEnabled({ BETPRO_THE_ODDS_API_ACTIVE_DISCOVERY: false }), false);
  assert.equal(activeDiscoveryEnabled({ BETPRO_THE_ODDS_API_ACTIVE_DISCOVERY: 'true' }), true);
});
