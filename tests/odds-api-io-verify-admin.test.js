import test from 'node:test';
import assert from 'node:assert/strict';
import { createBetProWorker } from '../src/runtime/worker-router.js';

function worker(){return createBetProWorker({legacyWorker:{fetch:async()=>new Response('legacy')},newWorker:{fetch:async()=>new Response('new')},normalizeRuntimeEnv:env=>env,scheduledMarketingBrief:async()=>{},scheduledOperationalLaunch:async()=>{},scheduledFeedOrchestrator:async()=>{}});}
class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}async delete(key){this.map.delete(key);}}
const endpoint='https://example.test/api/admin/providers/odds-api-io/verify';
const deepEndpoint=`${endpoint}?deepProbe=true`;
function eventList(now,length,intervalMinutes=30){return Array.from({length},(_,index)=>({id:`e${index+1}`,date:new Date(now+(index+1)*intervalMinutes*60*1000).toISOString(),home:`Home ${index+1}`,away:`Away ${index+1}`,league:{name:'Test League'}}));}
function bookmakerPayload(name='Bet365',now=Date.now()){return{bookmakers:{[name]:[{name:'ML',updatedAt:new Date(now-60*1000).toISOString(),odds:[{home:2,draw:3.2,away:3.6}]}]}};}
function environment(extra={}){return{BETPRO_ADMIN_TOKEN:'admin',BETPRO_ODDS_API_IO_KEY:'test',...extra};}
function adminRequest(url=endpoint){return new Request(url,{method:'POST',headers:{'x-admin-token':'admin'}});}

test('rejects unauthenticated Bet365 provider verification',async()=>{const response=await worker().fetch(new Request(endpoint,{method:'POST'}),environment(),{});assert.equal(response.status,401);assert.equal((await response.json()).error,'unauthorized');});
test('rejects GET and keeps verification POST-only',async()=>{const response=await worker().fetch(new Request(endpoint,{method:'GET',headers:{'x-admin-token':'admin'}}),environment(),{});assert.equal(response.status,405);});

test('production preflight opens the pipeline gate with zero provider calls',async()=>{
  const originalFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw new Error('unexpected_provider_call');};
  try{const response=await worker().fetch(adminRequest(),environment(),{}),body=await response.json();assert.equal(response.status,200);assert.equal(calls,0);assert.equal(body.ok,true);assert.equal(body.pipelineGateOpen,true);assert.equal(body.capabilityConfirmed,false);assert.equal(body.deferred,true);assert.equal(body.access.keyAccepted,null);assert.equal(body.access.bet365Returned,null);assert.equal(body.access.deepProbeExecuted,false);assert.equal(body.access.pipelineOwnsQuoteVerification,true);assert.equal(body.enforcement.bet365Mandatory,true);assert.equal(body.enforcement.verifiedBy,'readiness_pipeline');assert.equal(body.safety.externalEffectsExecuted,false);}finally{globalThis.fetch=originalFetch;}
});

test('production preflight reports an active cooldown without making a provider call',async()=>{
  const originalFetch=globalThis.fetch,kv=new MemoryKV();let calls=0;await kv.put('provider:odds-api-io:verify-cooldown:v1',JSON.stringify({until:new Date(Date.now()+60_000).toISOString(),reason:'ODDS_API_IO_RATE_LIMITED'}));globalThis.fetch=async()=>{calls++;throw new Error('unexpected_provider_call');};
  try{const response=await worker().fetch(adminRequest(),environment({LIVE_KV:kv}),{}),body=await response.json();assert.equal(response.status,200);assert.equal(calls,0);assert.equal(body.warning,'ODDS_API_IO_RATE_LIMIT_COOLDOWN_ACTIVE');assert.equal(body.access.cooldownActive,true);assert.equal(body.capabilityConfirmed,false);}finally{globalThis.fetch=originalFetch;}
});

test('explicit deep probe verifies Bet365 with one bounded odds request',async()=>{
  const originalFetch=globalThis.fetch,now=Date.now();let oddsRequests=0;
  globalThis.fetch=async url=>{const parsed=new URL(url);if(parsed.pathname.endsWith('/events'))return new Response(JSON.stringify(eventList(now,8)),{status:200});oddsRequests++;return new Response(JSON.stringify(bookmakerPayload('Bet365',now)),{status:200});};
  try{const response=await worker().fetch(adminRequest(deepEndpoint),environment(),{}),body=await response.json();assert.equal(response.status,200);assert.equal(body.capabilityConfirmed,true);assert.equal(body.deferred,false);assert.equal(body.access.deepProbeExecuted,true);assert.equal(body.access.bet365Returned,true);assert.equal(body.access.footballPrematchEvents,8);assert.equal(body.access.eventsExamined,1);assert.equal(body.access.rateLimitRetries,0);assert.equal(oddsRequests,1);assert.equal(body.safety.externalEffectsExecuted,false);}finally{globalThis.fetch=originalFetch;}
});

test('explicit deep probe samples the catalogue and blocks when Bet365 is absent',async()=>{
  const originalFetch=globalThis.fetch,now=Date.now();let oddsRequests=0;
  globalThis.fetch=async url=>{const parsed=new URL(url);if(parsed.pathname.endsWith('/events'))return new Response(JSON.stringify(eventList(now,200,5)),{status:200});oddsRequests++;return new Response(JSON.stringify(bookmakerPayload('Unibet',now)),{status:200});};
  try{const response=await worker().fetch(adminRequest(deepEndpoint),environment(),{}),body=await response.json();assert.equal(response.status,424);assert.equal(body.ok,false);assert.equal(body.pipelineGateOpen,false);assert.equal(body.error,'BET365_NOT_RETURNED_IN_BOUNDED_PROBE');assert.equal(body.access.eventsExamined,12);assert.equal(oddsRequests,12);}finally{globalThis.fetch=originalFetch;}
});

test('deep-probe rate limit uses provider reset and makes no premature retry',async()=>{
  const originalFetch=globalThis.fetch,kv=new MemoryKV(),reset=new Date(Date.now()+60*60*1000).toISOString();let calls=0;
  globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({error:'hourly limit reached'}),{status:429,headers:{'x-ratelimit-limit':'100','x-ratelimit-remaining':'0','x-ratelimit-reset':reset,'retry-after':'30'}});};
  const env=environment({BETPRO_ODDS_API_IO_VERIFY_RETRY_DELAY_MS:'0',BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS:'60000',LIVE_KV:kv});
  try{const first=await worker().fetch(adminRequest(deepEndpoint),env,{}),body=await first.json();assert.equal(first.status,200);assert.equal(body.ok,true);assert.equal(body.capabilityConfirmed,false);assert.equal(body.deferred,true);assert.equal(body.cooldown.until,reset);assert.equal(body.cooldown.source,'x-ratelimit-reset');assert.equal(body.cooldown.limit,'100');assert.equal(body.cooldown.remaining,'0');assert.equal(body.cooldown.detail,'hourly limit reached');assert.equal(calls,1);const second=await worker().fetch(adminRequest(deepEndpoint),env,{}),secondBody=await second.json();assert.equal(second.status,200);assert.equal(secondBody.error,'ODDS_API_IO_RATE_LIMIT_COOLDOWN');assert.equal(calls,1);}finally{globalThis.fetch=originalFetch;}
});

test('deep-probe authentication and plan denial remain hard blockers',async()=>{
  const originalFetch=globalThis.fetch;globalThis.fetch=async()=>new Response(JSON.stringify({error:'plan denied'}),{status:403});
  try{const response=await worker().fetch(adminRequest(deepEndpoint),environment(),{}),body=await response.json();assert.equal(response.status,403);assert.equal(body.ok,false);assert.equal(body.pipelineGateOpen,false);assert.equal(body.capabilityConfirmed,false);assert.equal(body.deferred,false);assert.equal(body.error,'ODDS_API_IO_AUTH_OR_PLAN_DENIED');}finally{globalThis.fetch=originalFetch;}
});