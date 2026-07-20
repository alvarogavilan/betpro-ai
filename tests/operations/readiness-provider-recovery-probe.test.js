const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { providerRecoveryEnvironment,recoveryProbeUnits } = require('../../src/operations/readiness-service');

test('does not alter provider budgets without an explicit recovery probe',()=>{
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50'};
  const result=providerRecoveryEnvironment(env,{});
  assert.equal(result,env);
  assert.equal(result.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,undefined);
  assert.equal(recoveryProbeUnits({}),0);
});

test('adds exactly one temporary The Odds API attempt by default',()=>{
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50'};
  const result=providerRecoveryEnvironment(env,{recoveryProbe:true});
  assert.notEqual(result,env);
  assert.equal(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,undefined);
  assert.equal(result.BETPRO_PROVIDER_RECOVERY_PROBE_ACTIVE,'true');
  assert.equal(result.BETPRO_PROVIDER_RECOVERY_PROBE_BASE_BUDGET,'50');
  assert.equal(result.BETPRO_PROVIDER_RECOVERY_PROBE_UNITS,'1');
  assert.equal(result.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'51');
});

test('allows a second and final repair unit while clamping larger requests',()=>{
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50'};
  const two=providerRecoveryEnvironment(env,{recoveryProbe:true,recoveryProbeUnits:2});
  const excessive=providerRecoveryEnvironment(env,{recoveryProbe:true,recoveryProbeUnits:99});
  assert.equal(recoveryProbeUnits({recoveryProbe:true,recoveryProbeUnits:2}),2);
  assert.equal(recoveryProbeUnits({recoveryProbe:true,recoveryProbeUnits:99}),2);
  assert.equal(two.BETPRO_PROVIDER_RECOVERY_PROBE_UNITS,'2');
  assert.equal(two.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'52');
  assert.equal(excessive.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'52');
});

test('respects a configured provider-specific budget',()=>{
  const result=providerRecoveryEnvironment({
    BETPRO_PROVIDER_DAILY_BUDGET:'50',
    BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET:'80'
  },{recoveryProbe:'true',recoveryProbeUnits:2});
  assert.equal(result.BETPRO_PROVIDER_RECOVERY_PROBE_BASE_BUDGET,'80');
  assert.equal(result.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'82');
});

test('production watcher requests selection recovery and keeps publication disabled',()=>{
  const workflow=fs.readFileSync('.github/workflows/production-first-pick-hourly-watch.yml','utf8');
  assert.match(workflow,/odds-api-io\/select-peer/);
  assert.match(workflow,/"bookmaker":"Unibet"/);
  assert.match(workflow,/"recoveryProbe":true/);
  assert.match(workflow,/"recoveryProbeUnits":2/);
  assert.match(workflow,/"publish":false/);
  assert.match(workflow,/"telegramSend":false/);
  assert.match(workflow,/"xPublish":false/);
});