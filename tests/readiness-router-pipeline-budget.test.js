import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { createBetProWorker, readinessPipelineEnvironment } from '../src/runtime/worker-router.js';

const require=createRequire(import.meta.url);
const { providerRecoveryEnvironment }=require('../src/operations/readiness-service.js');

function body(overrides={}){
  return {
    source:'remote',
    confirmRemote:true,
    recoveryProbe:true,
    recoveryProbeUnits:2,
    dryRun:true,
    publish:false,
    autopublish:false,
    telegramSend:false,
    xPublish:false,
    ...overrides
  };
}
function request(payload=body()){
  return new Request('https://worker.example/api/operations/readiness/run',{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify(payload)
  });
}
function dependencies(newWorker){
  return {
    legacyWorker:{fetch:async()=>new Response('legacy')},
    newWorker,
    normalizeRuntimeEnv:env=>env,
    scheduledMarketingBrief:async()=>{},
    scheduledOperationalLaunch:async()=>{},
    scheduledFeedOrchestrator:async()=>{}
  };
}

test('reserves exactly one request-local unit without mutating the original environment',async()=>{
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50'};
  const derived=await readinessPipelineEnvironment(request(),env);
  assert.notEqual(derived,env);
  assert.equal(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,undefined);
  assert.equal(derived.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'51');
  assert.equal(derived.BETPRO_PROVIDER_PIPELINE_QUOTE_UNIT,'1');
  assert.equal(derived.BETPRO_PROVIDER_PIPELINE_QUOTE_BASE_BUDGET,'50');
});

test('preserves a configured provider budget and adds only one unit',async()=>{
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50',BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET:'80'};
  const derived=await readinessPipelineEnvironment(request(),env);
  assert.equal(derived.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'81');
  assert.equal(derived.BETPRO_PROVIDER_PIPELINE_QUOTE_BASE_BUDGET,'80');
  assert.equal(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'80');
});

test('existing two repair units produce a hard maximum of 53 from the default budget',async()=>{
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50'};
  const payload=body();
  const derived=await readinessPipelineEnvironment(request(payload),env);
  const effective=providerRecoveryEnvironment(derived,payload);
  assert.equal(derived.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'51');
  assert.equal(effective.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'53');
  assert.equal(effective.BETPRO_PROVIDER_RECOVERY_PROBE_UNITS,'2');
  assert.equal(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,undefined);
});

test('does not reserve the unit outside the exact confirmed remote recovery path',async()=>{
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50'};
  for(const payload of [
    body({source:'fixture'}),
    body({confirmRemote:false}),
    body({recoveryProbe:false}),
    body({recoveryProbeUnits:1})
  ]){
    const result=await readinessPipelineEnvironment(request(payload),env);
    assert.equal(result,env);
  }
});

test('the readiness route passes the derived environment and keeps every publication flag disabled',async()=>{
  let capturedEnv=null,capturedBody=null;
  const worker=createBetProWorker(dependencies({
    fetch:async(req,env)=>{
      capturedEnv=env;
      capturedBody=await req.json();
      return new Response(JSON.stringify({ok:true}),{headers:{'content-type':'application/json'}});
    }
  }));
  const env={BETPRO_PROVIDER_DAILY_BUDGET:'50'};
  const response=await worker.fetch(request(),env,{});
  assert.equal(response.status,200);
  assert.equal(capturedEnv.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,'51');
  assert.equal(capturedEnv.BETPRO_PROVIDER_PIPELINE_QUOTE_UNIT,'1');
  assert.equal(capturedBody.confirmRemote,true);
  assert.equal(capturedBody.publish,false);
  assert.equal(capturedBody.autopublish,false);
  assert.equal(capturedBody.telegramSend,false);
  assert.equal(capturedBody.xPublish,false);
  assert.equal(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,undefined);
});