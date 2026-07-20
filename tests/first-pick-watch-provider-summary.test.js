import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWatcherReviewSummary, providerExecution } from '../scripts/first-pick-watch-summary.mjs';

function readiness(){
  return {
    providerRecoveryProbe:{requested:true,active:true,baseDailyBudget:50,effectiveDailyBudget:53,maxExtraAttempts:2},
    provider:{requested:'auto',selected:'the-odds-api',fallbackUsed:false,attempts:[{providerId:'the-odds-api',ok:false,errorType:'EMPTY_RESPONSE',error:'bet365_consensus_insufficient'}]},
    providerHealth:[
      {providerId:'the-odds-api',healthStatus:'HEALTHY',quota:{budget:53,estimatedCost:53,remaining:0,resetAt:'2026-07-21T23:59:59.999Z'}},
      {providerId:'api-football',healthStatus:'DEGRADED',quota:{budget:50,estimatedCost:49,remaining:1,resetAt:'2026-07-21T23:59:59.999Z'}}
    ]
  };
}

test('summarizes effective recovery budget, provider attempts and quota without secrets',()=>{
  const result=providerExecution(readiness());
  assert.deepEqual(result.recoveryBudget,{requested:true,active:true,baseDailyBudget:50,effectiveDailyBudget:53,maxExtraAttempts:2});
  assert.equal(result.selectedProvider,'the-odds-api');
  assert.equal(result.attempts.length,1);
  assert.equal(result.attempts[0].errorType,'EMPTY_RESPONSE');
  assert.deepEqual(result.quota.map(row=>[row.providerId,row.budget,row.used,row.remaining]),[
    ['the-odds-api',53,53,0],
    ['api-football',50,49,1]
  ]);
  assert.doesNotMatch(JSON.stringify(result),/token|secret|credential/i);
});

test('watcher review summary carries provider execution beside the canonical pick summary',()=>{
  const summary=buildWatcherReviewSummary({
    readiness:readiness(),
    diagnostic:{stage:'CONTEXTUAL_PROPOSAL',blockers:['ALL_PROVIDERS_FAILED']},
    coverage:{counts:{providerReturned:0}}
  });
  assert.equal(summary.state,'FIRST_PICK_NOT_READY');
  assert.equal(summary.nearestBlocker,'ALL_PROVIDERS_FAILED');
  assert.equal(summary.providerExecution.recoveryBudget.effectiveDailyBudget,53);
  assert.equal(summary.providerExecution.attempts[0].providerId,'the-odds-api');
});

test('empty readiness produces a stable zero-data provider execution section',()=>{
  const result=providerExecution({});
  assert.equal(result.selectedProvider,null);
  assert.deepEqual(result.attempts,[]);
  assert.deepEqual(result.quota,[]);
  assert.equal(result.recoveryBudget.effectiveDailyBudget,null);
});