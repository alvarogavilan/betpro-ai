import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  handleOddsApiIoVerifyAdmin,
  pipelineGateAccess,
  RATE_LIMIT_COOLDOWN_KEY
} from '../../src/operations/odds-api-io-verify-admin.js';

class MemoryKV{
  constructor(entries={}){this.map=new Map(Object.entries(entries));}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
  async delete(key){this.map.delete(key);}
}
function request(path='/api/admin/providers/odds-api-io/verify',body={}){
  return new Request(`https://worker.example${path}`,{method:'POST',headers:{'x-admin-token':'admin-test-value','content-type':'application/json'},body:JSON.stringify(body)});
}
function env(kv=new MemoryKV(),extra={}){return{BETPRO_ADMIN_TOKEN:'admin-test-value',BETPRO_ODDS_API_IO_KEY:'provider-test-value',LIVE_KV:kv,...extra};}

async function withForbiddenFetch(t,run){
  const originalFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;throw new Error('unexpected_provider_call');};
  t.after(()=>{globalThis.fetch=originalFetch;});
  const result=await run();
  return{result,calls};
}

test('default preflight opens only the pipeline gate with zero provider calls',async t=>{
  const {result,calls}=await withForbiddenFetch(t,()=>handleOddsApiIoVerifyAdmin(request(),env()));
  const body=await result.json();
  assert.equal(result.status,200);
  assert.equal(calls,0);
  assert.equal(body.ok,true);
  assert.equal(body.pipelineGateOpen,true);
  assert.equal(body.capabilityConfirmed,false);
  assert.equal(body.deferred,true);
  assert.equal(body.access.keyAccepted,null);
  assert.equal(body.access.bet365Returned,null);
  assert.equal(body.access.deepProbeExecuted,false);
  assert.equal(body.access.pipelineOwnsQuoteVerification,true);
  assert.equal(body.access.candidateBlockedWithoutFreshBet365Quote,true);
  assert.equal(body.enforcement.bet365Mandatory,true);
  assert.equal(body.enforcement.verifiedBy,'readiness_pipeline');
  assert.equal(body.safety.externalEffectsExecuted,false);
});

test('active cooldown does not block the pipeline or trigger a provider request',async t=>{
  const kv=new MemoryKV({[RATE_LIMIT_COOLDOWN_KEY]:JSON.stringify({until:new Date(Date.now()+60_000).toISOString(),reason:'ODDS_API_IO_RATE_LIMITED'})});
  const {result,calls}=await withForbiddenFetch(t,()=>handleOddsApiIoVerifyAdmin(request(),env(kv)));
  const body=await result.json();
  assert.equal(result.status,200);
  assert.equal(calls,0);
  assert.equal(body.ok,true);
  assert.equal(body.capabilityConfirmed,false);
  assert.equal(body.access.cooldownActive,true);
  assert.equal(body.warning,'ODDS_API_IO_RATE_LIMIT_COOLDOWN_ACTIVE');
});

test('explicit deep probe remains available and obeys active cooldown',async()=>{
  const kv=new MemoryKV({[RATE_LIMIT_COOLDOWN_KEY]:JSON.stringify({until:new Date(Date.now()+60_000).toISOString(),reason:'ODDS_API_IO_RATE_LIMITED'})});
  const result=await handleOddsApiIoVerifyAdmin(request('/api/admin/providers/odds-api-io/verify?deepProbe=true'),env(kv));
  const body=await result.json();
  assert.equal(result.status,429);
  assert.equal(body.ok,false);
  assert.equal(body.error,'ODDS_API_IO_RATE_LIMIT_COOLDOWN');
});

test('authorization and missing provider configuration remain hard blockers',async()=>{
  const unauthorized=await handleOddsApiIoVerifyAdmin(new Request('https://worker.example/api/admin/providers/odds-api-io/verify',{method:'POST'}),env());
  assert.equal(unauthorized.status,401);
  const missing=await handleOddsApiIoVerifyAdmin(request(),env(new MemoryKV(),{BETPRO_ODDS_API_IO_KEY:''}));
  assert.equal(missing.status,424);
  assert.equal((await missing.json()).error,'provider_not_configured');
});

test('pipeline gate metadata never represents configuration as a verified Bet365 quote',()=>{
  const access=pipelineGateAccess({until:new Date(Date.now()+60_000).toISOString(),remainingMs:60_000,reason:'ODDS_API_IO_RATE_LIMITED'});
  assert.equal(access.keyAccepted,null);
  assert.equal(access.bet365Returned,null);
  assert.equal(access.pipelineOwnsQuoteVerification,true);
  assert.equal(access.candidateBlockedWithoutFreshBet365Quote,true);
});

test('production pipeline still requires fresh Bet365 plus three bookmakers before review',()=>{
  const workflow=fs.readFileSync('.github/workflows/production-first-pick-hourly-watch.yml','utf8');
  const verifyIndex=workflow.indexOf('/api/admin/providers/odds-api-io/verify');
  const readinessIndex=workflow.indexOf('/api/operations/readiness/run');
  assert.ok(verifyIndex>=0);
  assert.ok(readinessIndex>verifyIndex);
  assert.match(workflow,/"publish":false/);
  assert.match(workflow,/"telegramSend":false/);
  assert.match(workflow,/"xPublish":false/);

  const adapter=fs.readFileSync('src/ingestion/odds-api-io-bet365-adapter.js','utf8');
  assert.match(adapter,/hasBet365 && bookmakers\.size >= 3/);
  assert.match(adapter,/MAX_QUOTE_AGE_MS = 15 \* 60 \* 1000/);
});
