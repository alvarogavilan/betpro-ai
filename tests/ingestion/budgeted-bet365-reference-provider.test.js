const assert = require('node:assert/strict');
const test = require('node:test');
const {
  BET365_REFERENCE_PROVIDER,
  registry,
  selectProvider,
  orchestrateProviderFetch
} = require('../../src/ingestion/provider-orchestrator');

class MemoryKV {
  constructor(entries=[]){ this.map=new Map(entries); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,String(value)); }
}
function today(){ return new Date().toISOString().slice(0,10); }
function response(data,status=200){ return {ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>data}; }
function env(LIVE_KV=new MemoryKV(),extra={}){
  return {
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_THE_ODDS_API_KEY:'test',
    BETPRO_ODDS_API_IO_KEY:'test',
    BETPRO_API_FOOTBALL_KEY:'test',
    BETPRO_API_FOOTBALL_URL:'https://api-football.test/odds',
    BETPRO_FEED_PROVIDER_URL:'',
    LIVE_KV,
    ...extra
  };
}

test('registers Bet365 reference with its own bounded budget and cost',async()=>{
  const rows=await registry(env());
  const provider=rows.find(row=>row.providerId===BET365_REFERENCE_PROVIDER);
  assert.equal(provider.configured,true);
  assert.equal(provider.priority,15);
  assert.equal(provider.dailyRequestBudget,12);
  assert.equal(provider.estimatedRequestCost,2);
  assert.equal(provider.quota.remaining,12);
});

test('selects Bet365 reference when The Odds API internal budget is exhausted',async()=>{
  const usageKey=`provider:quota:${today()}:the-odds-api`;
  const LIVE_KV=new MemoryKV([[usageKey,JSON.stringify({requests:50,estimatedCost:50,successes:8,failures:42})]]);
  const selected=await selectProvider(env(LIVE_KV),'auto');
  assert.equal(selected.providerId,BET365_REFERENCE_PROVIDER);
});

test('uses only Odds-API.io and returns a reference-only event without claiming consensus',async()=>{
  const usageKey=`provider:quota:${today()}:the-odds-api`;
  const LIVE_KV=new MemoryKV([[usageKey,JSON.stringify({requests:50,estimatedCost:50})]]);
  const now=Date.now(),kickoff=new Date(now+60*60*1000).toISOString(),fresh=new Date(now-60*1000).toISOString(),hosts=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url); hosts.push(parsed.hostname);
    if(parsed.pathname.endsWith('/events'))return response([{id:'event-1',date:kickoff,home:'Home',away:'Away',league:{name:'Test League'}}]);
    if(parsed.pathname.endsWith('/odds'))return response({updatedAt:fresh,bookmakers:{Bet365:[{name:'ML',updatedAt:fresh,odds:[{home:2.4,draw:3.1,away:2.8}]}]}});
    throw new Error(`unexpected_url:${url}`);
  };
  const result=await orchestrateProviderFetch({env:env(LIVE_KV),requestedProvider:'auto',allowRemote:true,fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.selectedProvider,BET365_REFERENCE_PROVIDER);
  assert.equal(result.raw.events.length,1);
  assert.equal(result.raw.events[0].evidenceRole,'BET365_REFERENCE_SEED');
  assert.equal(result.raw.discovery.bet365ReferenceOnly,true);
  assert.equal(result.raw.discovery.minimumBookmakersRequired,3);
  assert.equal(result.raw.discovery.probabilityAndValueStillBlockedWithoutConsensus,true);
  assert.deepEqual([...new Set(hosts)],['api.odds-api.io']);
  const provider=result.providerHealth.find(row=>row.providerId===BET365_REFERENCE_PROVIDER);
  assert.equal(provider.quota.requests,1);
  assert.equal(provider.quota.estimatedCost,2);
  assert.equal(provider.quota.remaining,10);
});

test('global zero budget still prevents every provider call',async()=>{
  let calls=0;
  const result=await orchestrateProviderFetch({
    env:env(new MemoryKV(),{BETPRO_PROVIDER_DAILY_BUDGET:'0'}),
    requestedProvider:'auto',
    allowRemote:true,
    fetchImpl:async()=>{calls+=1;return response({});}
  });
  assert.equal(calls,0);
  assert.equal(result.blocked,true);
});