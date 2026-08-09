const test = require('node:test');
const assert = require('node:assert/strict');
const { guidedDiscoveryEnv } = require('../src/ingestion/provider-orchestrator');

test('guidedDiscoveryEnv expands the scan while preserving the configured odds sport limit when Bet365 catalog exists', () => {
  const env = {
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT:'24',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'1'
  };
  const result = guidedDiscoveryEnv(env, [{ id:'bet365-event-1' }]);
  assert.equal(result.BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT, '40');
  assert.equal(result.BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT, '1');
  assert.equal(env.BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT, '24');
  assert.equal(env.BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT, '1');
  assert.notEqual(result, env);
});

test('guidedDiscoveryEnv preserves configured limits without Bet365 catalog', () => {
  const env = {
    BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT:'24',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'1'
  };
  assert.equal(guidedDiscoveryEnv(env, []), env);
});
