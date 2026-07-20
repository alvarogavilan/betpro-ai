import assert from 'node:assert/strict';
import test from 'node:test';
import {
  handleOddsApiIoVerifyAdmin,
  MAX_RATE_LIMIT_RETRIES,
  RATE_LIMIT_COOLDOWN_KEY
} from '../../src/operations/odds-api-io-verify-admin.js';

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
  async delete(key){this.map.delete(key);}
}
function request(){return new Request('https://worker/api/admin/providers/odds-api-io/verify',{method:'POST',headers:{'x-admin-token':'admin'}});}
function env(kv=new MemoryKV()){return{BETPRO_ADMIN_TOKEN:'admin',BETPRO_ODDS_API_IO_KEY:'test',BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS:'900000',LIVE_KV:kv};}
function response(status,payload={}){return{ok:status>=200&&status<300,status,json:async()=>payload};}

test('the preflight performs no repeated rate-limit retries',()=>{
  assert.equal(MAX_RATE_LIMIT_RETRIES,0);
});

test('an active cooldown opens only the pipeline gate and does not claim Bet365 capability',async()=>{
  const kv=new MemoryKV();
  await kv.put(RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({until:new Date(Date.now()+60_000).toISOString(),reason:'ODDS_API_IO_RATE_LIMITED'}));
  const result=await handleOddsApiIoVerifyAdmin(request(),env(kv));
  const body=await result.json();
  assert.equal(result.status,200);
  assert.equal(body.ok,true);
  assert.equal(body.pipelineGateOpen,true);
  assert.equal(body.capabilityConfirmed,false);
  assert.equal(body.deferred,true);
  assert.equal(body.access.verificationDeferred,true);
  assert.equal(body.access.bet365Returned,false);
  assert.equal(body.error,'ODDS_API_IO_RATE_LIMIT_COOLDOWN');
  assert.equal(body.safety.externalEffectsExecuted,false);
});

test('a fresh HTTP 429 is deferred to the governed pipeline and writes a cooldown',async t=>{
  const originalFetch=globalThis.fetch,calls=[];
  globalThis.fetch=async url=>{calls.push(String(url));return response(429,{message:'rate limited'});};
  t.after(()=>{globalThis.fetch=originalFetch;});
  const kv=new MemoryKV();
  const result=await handleOddsApiIoVerifyAdmin(request(),env(kv));
  const body=await result.json();
  assert.equal(result.status,200);
  assert.equal(body.ok,true);
  assert.equal(body.pipelineGateOpen,true);
  assert.equal(body.capabilityConfirmed,false);
  assert.equal(body.deferred,true);
  assert.equal(body.error,'ODDS_API_IO_RATE_LIMITED');
  assert.equal(calls.length,1);
  assert.ok(await kv.get(RATE_LIMIT_COOLDOWN_KEY));
});

test('authorization or plan denial remains a hard blocker',async t=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>response(403,{message:'plan denied'});
  t.after(()=>{globalThis.fetch=originalFetch;});
  const result=await handleOddsApiIoVerifyAdmin(request(),env());
  const body=await result.json();
  assert.equal(result.status,403);
  assert.equal(body.ok,false);
  assert.equal(body.pipelineGateOpen,false);
  assert.equal(body.capabilityConfirmed,false);
  assert.equal(body.deferred,false);
  assert.equal(body.error,'ODDS_API_IO_AUTH_OR_PLAN_DENIED');
});

test('the pipeline remains responsible for a fresh Bet365 quote after deferral',async()=>{
  const kv=new MemoryKV();
  await kv.put(RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({until:new Date(Date.now()+60_000).toISOString(),reason:'ODDS_API_IO_RATE_LIMITED'}));
  const body=await (await handleOddsApiIoVerifyAdmin(request(),env(kv))).json();
  assert.equal(body.access.bet365Returned,false);
  assert.match(body.detail,/Bet365 remains mandatory/);
  assert.equal(body.safety.publish,false);
  assert.equal(body.safety.telegram,false);
  assert.equal(body.safety.betting,false);
  assert.equal(body.safety.payments,false);
});