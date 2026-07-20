const assert = require('node:assert/strict');
const test = require('node:test');
const { activeDiscoveryFailure, orchestrateProviderFetch } = require('../../src/ingestion/provider-orchestrator');

class MemoryKV {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}
function response(data,status=200){ return {ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>data}; }
function ml(updatedAt){ return [{name:'ML',updatedAt,odds:[{home:2.1,draw:3.2,away:3.4}]}]; }

test('maps a rate-limited Bet365 seed to the exact provider error and keeps diagnostics',()=>{
  const raw={
    source:'the-odds-api-active-football',
    events:[],
    discovery:{mode:'active_football_scan',bet365Seed:{
      mode:'bet365_catalog_bounded_consensus_rate_limited',
      candidatesReceived:174,
      candidatesExamined:1,
      sampledEventIds:['event-1'],
      eventsAccepted:0,
      consensus:{rateLimited:true,capabilityBlocked:false,failures:[{eventId:'event-1',reason:'odds_api_io_http_429'}]}
    }},
    bet365ReferenceCatalog:{events:174,error:null}
  };
  const error=activeDiscoveryFailure(raw);
  assert.equal(error.message,'odds_api_io_http_429');
  assert.equal(error.runtimeDiagnostics.discovery.bet365Seed.consensus.rateLimited,true);
  assert.equal(error.runtimeDiagnostics.bet365ReferenceCatalog.events,174);
});

test('maps an empty governed seed to Bet365 consensus insufficient instead of a generic empty response',()=>{
  const raw={
    events:[],
    discovery:{mode:'active_football_scan',bet365Seed:{
      mode:'bet365_reference_seed_after_empty_contextual_discovery',
      candidatesReceived:174,
      candidatesExamined:12,
      sampledEventIds:['event-1','event-2'],
      eventsAccepted:0,
      consensus:{rateLimited:false,capabilityBlocked:false,failures:[{eventId:'event-1',reason:'INSUFFICIENT_BOOKMAKERS'}]}
    }},
    bet365ReferenceCatalog:{events:174,error:null}
  };
  const error=activeDiscoveryFailure(raw);
  assert.equal(error.message,'bet365_consensus_insufficient');
  assert.equal(error.runtimeDiagnostics.discovery.bet365Seed.candidatesExamined,12);
  assert.equal(error.runtimeDiagnostics.discovery.bet365Seed.eventsAccepted,0);
});

test('surfaces Bet365 seed diagnostics in the failed provider attempt',async()=>{
  const now=Date.now(),fresh=new Date(now-60_000).toISOString();
  const env={
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_THE_ODDS_API_KEY:'test',
    BETPRO_ODDS_API_IO_KEY:'test',
    BETPRO_PROVIDER_ODDS_API_IO_BET365_REFERENCE_DISABLED:'true',
    BETPRO_API_FOOTBALL_KEY:'',
    BETPRO_FEED_PROVIDER_URL:'',
    LIVE_KV:new MemoryKV()
  };
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/events')){
      return response([{id:'event-1',date:new Date(now+60*60_000).toISOString(),home:'Home',away:'Away',league:{name:'Test League'}}]);
    }
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/')) return response([]);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')){
      return response({updatedAt:fresh,bookmakers:{Unibet:ml(fresh)}});
    }
    throw new Error(`unexpected_url:${url}`);
  };

  const result=await orchestrateProviderFetch({env,requestedProvider:'the-odds-api',allowRemote:true,fetchImpl});
  assert.equal(result.ok,false);
  assert.equal(result.errorType,'ALL_PROVIDERS_FAILED');
  assert.equal(result.attempts.length,1);
  assert.equal(result.attempts[0].error,'bet365_consensus_insufficient');
  assert.equal(result.attempts[0].errorType,'EMPTY_RESPONSE');
  assert.equal(result.attempts[0].runtimeDiagnostics.discovery.bet365Seed.eventsAccepted,0);
  assert.equal(result.attempts[0].runtimeDiagnostics.bet365ReferenceCatalog.events,1);
  assert.deepEqual(result.raw.runtimeDiagnostics,result.attempts[0].runtimeDiagnostics);
});