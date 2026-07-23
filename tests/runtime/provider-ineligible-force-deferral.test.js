const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/worker-router.js?provider-ineligible-force=${sequence}`);}
class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}
function exhaustedFeed(){
  return{
    metrics:{providerError:'ALL_PROVIDERS_FAILED'},
    attempts:[],
    providerHealth:[
      {providerId:'the-odds-api',enabled:true,configured:true,healthStatus:'HEALTHY',estimatedRequestCost:1,quota:{remaining:0}},
      {providerId:'api-football',enabled:false,configured:true,healthStatus:'DISABLED',estimatedRequestCost:1,quota:{remaining:50}},
      {providerId:'generic',enabled:true,configured:false,healthStatus:'NOT_CONFIGURED',estimatedRequestCost:1,quota:{remaining:50}}
    ]
  };
}

test('classifies an unstarted provider cycle with no remaining quota as BUDGET_EXHAUSTED',async()=>{
  const {providerExecutionDeferral,boundedForceOutcome}=await loadModule();
  const feed=exhaustedFeed();
  assert.equal(providerExecutionDeferral(feed),'BUDGET_EXHAUSTED');
  assert.equal(boundedForceOutcome({metrics:{providerError:'ALL_PROVIDERS_FAILED'}},feed),'BUDGET_EXHAUSTED');
});

test('does not consume a governed force attempt when no provider could start',async()=>{
  const {readBoundedForceState,recordBoundedForceAttempt}=await loadModule();
  const LIVE_KV=new MemoryKV();
  const env={LIVE_KV,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'scan-v17',BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS:'3'};
  const initial=await readBoundedForceState(env);
  const deferred=await recordBoundedForceAttempt(env,initial,{ok:false,skipped:false,runId:'run-deferred',metrics:{providerError:'ALL_PROVIDERS_FAILED'}},exhaustedFeed());
  assert.equal(deferred.deferred,true);
  assert.equal(deferred.attempts,0);
  assert.equal(deferred.deferredCount,1);
  assert.equal(deferred.pending,true);
  assert.equal(deferred.outcome,'BUDGET_EXHAUSTED');
  const persisted=await readBoundedForceState(env);
  assert.equal(persisted.attempts,0);
  assert.equal(persisted.deferredCount,1);
  assert.equal(persisted.pending,true);
});

test('defers a cooldown-only cycle but still counts a real provider attempt',async()=>{
  const {providerExecutionDeferral,readBoundedForceState,recordBoundedForceAttempt}=await loadModule();
  const LIVE_KV=new MemoryKV();
  const env={LIVE_KV,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'scan-v17-rate',BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS:'3'};
  const rateLimited={metrics:{providerError:'ALL_PROVIDERS_FAILED'},attempts:[],providerHealth:[{providerId:'the-odds-api',enabled:true,configured:true,healthStatus:'RATE_LIMITED',estimatedRequestCost:1,quota:{remaining:25}}]};
  assert.equal(providerExecutionDeferral(rateLimited),'RATE_LIMITED');
  const first=await readBoundedForceState(env);
  const deferred=await recordBoundedForceAttempt(env,first,{ok:false,skipped:false,runId:'cooldown',metrics:{providerError:'ALL_PROVIDERS_FAILED'}},rateLimited);
  assert.equal(deferred.attempts,0);
  const second=await readBoundedForceState(env);
  const attemptedFeed={metrics:{providerError:'ALL_PROVIDERS_FAILED'},attempts:[{providerId:'the-odds-api',ok:false,errorType:'RATE_LIMITED'}],providerHealth:rateLimited.providerHealth};
  const attempted=await recordBoundedForceAttempt(env,second,{ok:false,skipped:false,runId:'attempted',metrics:{providerError:'Too many requests'}},attemptedFeed);
  assert.equal(attempted.deferred,false);
  assert.equal(attempted.attempts,1);
  assert.equal(attempted.pending,true);
});
