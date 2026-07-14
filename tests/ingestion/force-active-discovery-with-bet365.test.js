const test = require('node:test');
const assert = require('node:assert/strict');
const { activeDiscoveryEnabled } = require('../../src/ingestion/provider-orchestrator');

test('Bet365 configuration forces active football discovery despite a retained false flag', () => {
  assert.equal(activeDiscoveryEnabled({
    BETPRO_ODDS_API_IO_KEY: 'configured',
    BETPRO_THE_ODDS_API_ACTIVE_DISCOVERY: 'false'
  }), true);
});

test('explicit false remains available only when Bet365 is not configured', () => {
  assert.equal(activeDiscoveryEnabled({ BETPRO_THE_ODDS_API_ACTIVE_DISCOVERY: 'false' }), false);
  assert.equal(activeDiscoveryEnabled({}), true);
});
