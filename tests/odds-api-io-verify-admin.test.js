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
function eventList(now,length,intervalMinutes=30){ return Array.from({length},(_,index)=>({ id:`e${index+1}`,date:new Date(now+(index+1)*intervalMinutes*60*1000).toISOString(),home:`Home ${index+1}`,away:`Away ${index+1}`,league:{name:'Test League'} })); }
function bookmakerPayload(name='Bet365',now=Date.now()){ return { bookmakers:{ [name]:[{ name:'ML',updatedAt:new Date(now-60*1000).toISOString(),odds:[{home:2,draw:3.2,away:3.6}] }] } }; }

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
  const originalFetch=globalThis.fetch,now=Date.now(); let oddsRequests=0;
  globalThis.fetch=async url=>{ const parsed=new URL(url); if(parsed.pathname.endsWith('/events'))return new Response(JSON.stringify(eventList(now,8)),{status:200}); oddsRequests++; return new Response(JSON.stringify(bookmakerPayload('Bet365',now)),{status:200}); };
  try{
    const response=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key' },{}),body=await response.json();
    assert.equal(response.status,200); assert.equal(body.access.bet365Returned,true); assert.equal(body.access.footballPrematchEvents,8); assert.equal(body.access.eventsExamined,1); assert.equal(body.access.probeLimit,12); assert.deepEqual(body.access.sampledEventIds,eventList(now,8).map(event=>event.id)); assert.equal(body.access.rateLimitRetries,0); assert.equal(oddsRequests,1); assert.equal(body.safety.externalEffectsExecuted,false); assert.doesNotMatch(JSON.stringify(body),/private-key|secret/);
  }finally{ globalThis.fetch=originalFetch; }
});

test('samples across the full event catalogue and finds Bet365 beyond the first three events',async()=>{
  const originalFetch=globalThis.fetch,now=Date.now(),requested=[];
  globalThis.fetch=async url=>{ const parsed=new URL(url); if(parsed.pathname.endsWith('/events'))return new Response(JSON.stringify(eventList(now,200,5)),{status:200}); const eventId=parsed.searchParams.get('eventId')||parsed.pathname.split('/').filter(Boolean).at(-1); requested.push(eventId); return new Response(JSON.stringify(bookmakerPayload(eventId==='e19'?'Bet365':'Unibet',now)),{status:200}); };
  try{
    const response=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key' },{}),body=await response.json();
    assert.equal(response.status,200); assert.equal(body.access.bet365Returned,true); assert.ok(body.access.sampledEventIds.includes('e19')); assert.equal(body.access.eventsExamined,2); assert.ok(requested.includes('e19')); assert.equal(body.safety.externalEffectsExecuted,false);
  }finally{ globalThis.fetch=originalFetch; }
});

test('stops after twelve distributed capability probes when Bet365 is absent',async()=>{
  const originalFetch=globalThis.fetch,now=Date.now(); let oddsRequests=0;
  globalThis.fetch=async url=>{ const parsed=new URL(url); if(parsed.pathname.endsWith('/events'))return new Response(JSON.stringify(eventList(now,200,5)),{status:200}); oddsRequests++; return new Response(JSON.stringify(bookmakerPayload('Unibet',now)),{status:200}); };
  try{
    const response=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key' },{}),body=await response.json();
    assert.equal(response.status,424); assert.equal(body.error,'BET365_NOT_RETURNED_IN_BOUNDED_PROBE'); assert.equal(body.access.eventsExamined,12); assert.equal(body.access.sampledEventIds.length,12); assert.equal(oddsRequests,12); assert.equal(body.safety.externalEffectsExecuted,false);
  }finally{ globalThis.fetch=originalFetch; }
});

test('retries transient 429 responses without reset metadata and then verifies Bet365',async()=>{
  const originalFetch=globalThis.fetch,now=Date.now(); let calls=0;
  globalThis.fetch=async url=>{ calls++; if(calls===1)return new Response(JSON.stringify({ error:'rate limited' }),{status:429}); const parsed=new URL(url); if(parsed.pathname.endsWith('/events'))return new Response(JSON.stringify(eventList(now,1)),{status:200}); return new Response(JSON.stringify(bookmakerPayload('Bet365',now)),{status:200}); };
  try{
    const response=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),{ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key',BETPRO_ODDS_API_IO_VERIFY_RETRY_DELAY_MS:'0' },{}),body=await response.json();
    assert.equal(response.status,200); assert.equal(body.access.bet365Returned,true); assert.equal(body.access.rateLimitRetries,1); assert.equal(calls,3); assert.equal(body.safety.externalEffectsExecuted,false);
  }finally{ globalThis.fetch=originalFetch; }
});

test('persists a fallback cooldown after repeated 429 responses and suppresses the next probe',async()=>{
  const originalFetch=globalThis.fetch,kv=new MemoryKV(); let calls=0;
  globalThis.fetch=async()=>{ calls++; return new Response(JSON.stringify({ error:'rate limited' }),{status:429}); };
  const env={ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key',BETPRO_ODDS_API_IO_VERIFY_RETRY_DELAY_MS:'0',BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS:'60000',LIVE_KV:kv };
  try{
    const first=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),env,{}),firstBody=await first.json();
    assert.equal(first.status,429); assert.equal(firstBody.error,'ODDS_API_IO_RATE_LIMITED'); assert.equal(firstBody.cooldown.reason,'ODDS_API_IO_RATE_LIMITED'); assert.equal(firstBody.cooldown.source,'configured-fallback'); assert.ok(firstBody.cooldown.remainingMs>0);
    const callsAfterFirst=calls,second=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),env,{}),secondBody=await second.json();
    assert.equal(second.status,429); assert.equal(secondBody.error,'ODDS_API_IO_RATE_LIMIT_COOLDOWN'); assert.equal(calls,callsAfterFirst); assert.equal(secondBody.safety.externalEffectsExecuted,false);
  }finally{ globalThis.fetch=originalFetch; }
});

test('uses the provider reset header, makes no premature retries and preserves quota diagnostics',async()=>{
  const originalFetch=globalThis.fetch,kv=new MemoryKV(),reset=new Date(Date.now()+60*60*1000).toISOString(); let calls=0;
  globalThis.fetch=async()=>{ calls++; return new Response(JSON.stringify({ error:'hourly limit reached' }),{status:429,headers:{'x-ratelimit-limit':'100','x-ratelimit-remaining':'0','x-ratelimit-reset':reset,'retry-after':'30'}}); };
  const env={ BETPRO_ADMIN_TOKEN:'secret',BETPRO_ODDS_API_IO_KEY:'private-key',BETPRO_ODDS_API_IO_VERIFY_RETRY_DELAY_MS:'0',BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS:'60000',LIVE_KV:kv };
  try{
    const first=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),env,{}),body=await first.json();
    assert.equal(first.status,429); assert.equal(body.error,'ODDS_API_IO_RATE_LIMITED'); assert.equal(calls,1); assert.equal(body.cooldown.until,reset); assert.equal(body.cooldown.source,'x-ratelimit-reset'); assert.equal(body.cooldown.limit,'100'); assert.equal(body.cooldown.remaining,'0'); assert.equal(body.cooldown.detail,'hourly limit reached');
    const second=await worker().fetch(new Request(endpoint,{ method:'POST',headers:{'x-admin-token':'secret'} }),env,{}); assert.equal(second.status,429); assert.equal(calls,1);
  }finally{ globalThis.fetch=originalFetch; }
});