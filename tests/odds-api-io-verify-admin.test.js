import test from 'node:test';
import assert from 'node:assert/strict';
import { createBetProWorker } from '../src/runtime/worker-router.js';

function worker(){
  return createBetProWorker({
    legacyWorker:{ fetch:async()=>new Response('legacy') },
    newWorker:{ fetch:async()=>new Response('new') },
    normalizeRuntimeEnv:env=>env,
    scheduledMarketingBrief:async()=>{},
    scheduledOperationalLaunch:async()=>{},
    scheduledFeedOrchestrator:async()=>{}
  });
}

class MemoryKV{
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
  async delete(key){ this.map.delete(key); }
}

const endpoint='https://example.test/api/admin/providers/odds-api-io/verify';

test('rejects unauthenticated Bet365 provider verification',async()=>{
  const response=await worker().fetch(new Request(endpoint,{ method:'POST' }),{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'key' },{});
  assert.equal(response.status,401);
  assert.equal((await response.json()).error,'unauthorized');
});

test('rejects GET and keeps verification POST-only',async()=>{
  const response=await worker().fetch(new Request(endpoint,{ method:'GET',headers:{'x-admin-token':'secret'} }),{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'key' },{});
  assert.equal(response.status,405);
});

test('verifies Bet365 access with one bounded odds request and exposes neither secret',async()=>{
  const originalFetch=globalThis.fetch;
  const now=Date.now();
  let oddsRequests=0;
  globalThis.fetch=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname.endsWith('/events')) return new Response(JSON.stringify(Array.from({length:8},(_,index)=>({ id:`e${index+1}`,date:new Date(now+(index+1)*60*60*1000).toISOString(),home:`Home ${index+1}`,away:`Away ${index+1}`,league:{name:'Test League'} }))),{status:200});
    oddsRequests++;
    return new Response(JSON.stringify({ bookmakers:{ Bet365:[{ name:'ML',updatedAt:new Date(now-60*1000).toISOString(),odds:[{home:2,draw:3.2,away:3.6}] }] } }),{status:200});
  };
  try{
    const response=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key' },{});
    const body=await response.json();
    assert.equal(response.status,200);
    assert.equal(body.access.bet365Returned,true);
    assert.equal(body.access.footballPrematchEvents,8);
    assert.equal(body.access.eventsExamined,1);
    assert.equal(body.access.probeLimit,3);
    assert.equal(body.access.rateLimitRetries,0);
    assert.equal(oddsRequests,1);
    assert.equal(body.safety.externalEffectsExecuted,false);
    assert.doesNotMatch(JSON.stringify(body),/private-key|secret/);
  }finally{ globalThis.fetch=originalFetch; }
});

test('stops after three capability probes when Bet365 is absent',async()=>{
  const originalFetch=globalThis.fetch;
  const now=Date.now();
  let oddsRequests=0;
  globalThis.fetch=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname.endsWith('/events')) return new Response(JSON.stringify(Array.from({length:10},(_,index)=>({ id:`e${index+1}`,date:new Date(now+(index+1)*30*60*1000).toISOString(),home:`Home ${index+1}`,away:`Away ${index+1}`,league:{name:'Test League'} }))),{status:200});
    oddsRequests++;
    return new Response(JSON.stringify({ bookmakers:{ Unibet:[{ name:'ML',updatedAt:new Date(now-60*1000).toISOString(),odds:[{home:2,draw:3.2,away:3.6}] }] } }),{status:200});
  };
  try{
    const response=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key' },{});
    const body=await response.json();
    assert.equal(response.status,424);
    assert.equal(body.error,'BET365_NOT_RETURNED_IN_BOUNDED_PROBE');
    assert.equal(body.access.eventsExamined,3);
    assert.equal(oddsRequests,3);
    assert.equal(body.safety.externalEffectsExecuted,false);
  }finally{ globalThis.fetch=originalFetch; }
});

test('retries transient 429 responses and then verifies Bet365',async()=>{
  const originalFetch=globalThis.fetch;
  const now=Date.now();
  let calls=0;
  globalThis.fetch=async url=>{
    calls++;
    if(calls===1) return new Response(JSON.stringify({ error:'rate limited' }),{status:429});
    const parsed=new URL(url);
    if(parsed.pathname.endsWith('/events')) return new Response(JSON.stringify([{ id:'e1',date:new Date(now+60*60*1000).toISOString(),home:'Home',away:'Away',league:{name:'Test League'} }]),{status:200});
    return new Response(JSON.stringify({ bookmakers:{ Bet365:[{ name:'ML',updatedAt:new Date(now-60*1000).toISOString(),odds:[{home:2,draw:3.2,away:3.6}] }] } }),{status:200});
  };
  try{
    const response=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key',BETPRO_ODDS_API_IO_VERIFY_RETRY_DELAY_MS:'0' },{});
    const body=await response.json();
    assert.equal(response.status,200);
    assert.equal(body.access.bet365Returned,true);
    assert.equal(body.access.rateLimitRetries,1);
    assert.equal(calls,3);
    assert.equal(body.safety.externalEffectsExecuted,false);
  }finally{ globalThis.fetch=originalFetch; }
});

test('persists a cooldown after repeated 429 responses and suppresses the next probe',async()=>{
  const originalFetch=globalThis.fetch;
  const kv=new MemoryKV();
  let calls=0;
  globalThis.fetch=async()=>{ calls++; return new Response(JSON.stringify({ error:'rate limited' }),{status:429}); };
  const env={ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key',BETPRO_ODDS_API_IO_VERIFY_RETRY_DELAY_MS:'0',BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS:'60000',LIVE_KV:kv };
  try{
    const first=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),env,{});
    const firstBody=await first.json();
    assert.equal(first.status,429);
    assert.equal(firstBody.error,'ODDS_API_IO_RATE_LIMITED');
    assert.equal(firstBody.cooldown.reason,'ODDS_API_IO_RATE_LIMITED');
    assert.ok(firstBody.cooldown.remainingMs>0);
    const callsAfterFirst=calls;
    const second=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),env,{});
    const secondBody=await second.json();
    assert.equal(second.status,429);
    assert.equal(secondBody.error,'ODDS_API_IO_RATE_LIMIT_COOLDOWN');
    assert.equal(calls,callsAfterFirst);
    assert.equal(secondBody.safety.externalEffectsExecuted,false);
  }finally{ globalThis.fetch=originalFetch; }
});
