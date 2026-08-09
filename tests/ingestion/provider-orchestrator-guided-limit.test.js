const test=require('node:test');
const assert=require('node:assert/strict');
const {guidedDiscoveryEnv}=require('../../src/ingestion/provider-orchestrator');

test('guided discovery preserves the deployed odds sport limit instead of forcing five',()=>{
  const env={BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'20',SENTINEL:'keep'};
  const out=guidedDiscoveryEnv(env,[{id:'bet365-target'}]);
  assert.equal(out.BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT,'20');
  assert.equal(out.BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT,'40');
  assert.equal(out.SENTINEL,'keep');
});

test('unguided discovery leaves the environment untouched',()=>{
  const env={BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'20'};
  assert.equal(guidedDiscoveryEnv(env,[]),env);
});
