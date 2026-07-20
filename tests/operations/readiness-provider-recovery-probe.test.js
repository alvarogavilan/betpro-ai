const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { providerRecoveryEnvironment } = require('../../src/operations/readiness-service');

test('does not alter provider budgets without an explicit recovery probe',()=>{
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50'};
  const result=providerRecoveryEnvironment(env,{});
  assert.equal(result,env);
  assert.equal(result.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,undefined);
});

test('adds exactly one temporary The Odds API attempt without mutating the original environment',()=>{
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50'};
  const result=providerRecoveryEnvironment(env,{recoveryProbe:true});
  assert.notEqual(result,env);
  assert.equal(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,undefined);
  assert.equal(result.BETPRO_PROVIDER_RECOVERY_PROBE_ACTIVE,'true');
  assert.equal(result.BETPRO_PROVIDER_RECOVERY_PROBE_BASE_BUDGET,'50');
  assert.equal(result.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'51');
});

test('respects a configured provider-specific budget and still adds only one unit',()=>{
  const result=providerRecoveryEnvironment({
    BETPRO_PROVIDER_DAILY_BUDGET:'50',
    BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET:'80'
  },{recoveryProbe:'true'});
  assert.equal(result.BETPRO_PROVIDER_RECOVERY_PROBE_BASE_BUDGET,'80');
  assert.equal(result.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'81');
});

test('production watcher explicitly requests the bounded probe and keeps publication disabled',()=>{
  const workflow=fs.readFileSync('.github/workflows/production-first-pick-hourly-watch.yml','utf8');
  assert.match(workflow,/"recoveryProbe":true/);
  assert.match(workflow,/"publish":false/);
  assert.match(workflow,/"telegramSend":false/);
  assert.match(workflow,/"xPublish":false/);
});