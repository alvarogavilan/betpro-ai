import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  handleOddsApiIoVerifyAdmin,
  pipelineGateAccess,
  RATE_LIMIT_COOLDOWN_KEY
} from '../../src/operations/odds-api-io-verify-admin.js';

class MemoryKV {
  constructor(entries={}) { this.map=new Map(Object.entries(entries)); }
  async get(key) { return this.map.get(key)??null; }
  async put(key,value) { this.map.set(key,value); }
  async delete(key) { this.map.delete(key); }
}

const FUTURE='2099-01-01T00:00:00.000Z';
function environment(extra={}) {
  return {
    BETPRO_ADMIN_TOKEN:'admin-test-value',
    BETPRO_ODDS_API_IO_KEY:'provider-test-value',
    LIVE_KV:new MemoryKV({
      [RATE_LIMIT_COOLDOWN_KEY]:JSON.stringify({until:FUTURE,reason:'ODDS_API_IO_RATE_LIMITED'})
    }),
    ...extra
  };
}
function request(path='/api/admin/providers/odds-api-io/verify',body={}) {
  return new Request(`https://worker.example${path}`,{
    method:'POST',
    headers:{'x-admin-token':'admin-test-value','content-type':'application/json'},
    body:JSON.stringify(body)
  });
}

test('default capability gate makes no quote claim and delegates the only real Bet365 check to readiness',async()=>{
  const response=await handleOddsApiIoVerifyAdmin(request(),environment());
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.ok,true);
  assert.equal(body.access.keyAccepted,null);
  assert.equal(body.access.bet365Returned,null);
  assert.equal(body.access.deepProbeExecuted,false);
  assert.equal(body.access.pipelineOwnsQuoteVerification,true);
  assert.equal(body.access.candidateBlockedWithoutFreshBet365Quote,true);
  assert.equal(body.access.cooldownActive,true);
  assert.equal(body.warning,'ODDS_API_IO_RATE_LIMIT_COOLDOWN_ACTIVE');
  assert.equal(body.enforcement.bet365Mandatory,true);
  assert.equal(body.enforcement.verifiedBy,'readiness_pipeline');
  assert.equal(body.safety.externalEffectsExecuted,false);
});

test('explicit deep probe remains blocked by an active provider cooldown',async()=>{
  const response=await handleOddsApiIoVerifyAdmin(request('/api/admin/providers/odds-api-io/verify?deepProbe=true'),environment());
  assert.equal(response.status,429);
  const body=await response.json();
  assert.equal(body.ok,false);
  assert.equal(body.error,'ODDS_API_IO_RATE_LIMIT_COOLDOWN');
});

test('configuration and authorization still fail closed before delegation',async()=>{
  const unauthorized=await handleOddsApiIoVerifyAdmin(
    new Request('https://worker.example/api/admin/providers/odds-api-io/verify',{method:'POST'}),
    environment()
  );
  assert.equal(unauthorized.status,401);

  const missingProvider=await handleOddsApiIoVerifyAdmin(
    request(),
    environment({BETPRO_ODDS_API_IO_KEY:''})
  );
  assert.equal(missingProvider.status,424);
  assert.equal((await missingProvider.json()).error,'provider_not_configured');
});

test('pipeline gate metadata never represents configuration as a verified quote',()=>{
  const access=pipelineGateAccess({until:FUTURE,remainingMs:1000,reason:'ODDS_API_IO_RATE_LIMITED'});
  assert.equal(access.keyAccepted,null);
  assert.equal(access.bet365Returned,null);
  assert.equal(access.pipelineOwnsQuoteVerification,true);
  assert.equal(access.candidateBlockedWithoutFreshBet365Quote,true);
});

test('production workflow runs readiness after the lightweight gate and keeps publication disabled',()=>{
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
