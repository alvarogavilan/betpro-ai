const assert = require('node:assert/strict');
const test = require('node:test');
const { orchestrateProviderFetch } = require('../../src/ingestion/provider-orchestrator');

class MemoryKV {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

function response(data,status=200){
  return { ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>data };
}

function eventList(now,length=200){
  return Array.from({length},(_,index)=>({
    id:`e${index+1}`,
    date:new Date(now+(index+1)*5*60*1000).toISOString(),
    home:`Home ${index+1}`,
    away:`Away ${index+1}`,
    league:{name:'Test League'}
  }));
}

function market(now,home=2,draw=3.2,away=3.6){
  return [{name:'ML',updatedAt:new Date(now-60*1000).toISOString(),odds:[{home,draw,away}]}];
}

function bookmakerPayload(eventId,now){
  if(eventId!=='e19') return {bookmakers:{Unibet:market(now)}};
  return {bookmakers:{
    Bet365:market(now,2.1,3.2,3.4),
    SingBet:market(now,2.15,3.1,3.35),
    Unibet:market(now,2.05,3.25,3.5)
  }};
}

test('does not return ALL_PROVIDERS_FAILED when three-bookmaker Bet365 consensus exists beyond the first three catalogue entries',async()=>{
  const now=Date.now(),oddsRequests=[];
  const env={
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_THE_ODDS_API_KEY:'the-odds-key',
    BETPRO_ODDS_API_IO_KEY:'bet365-key',
    BETPRO_API_FOOTBALL_KEY:'',
    BETPRO_FEED_PROVIDER_URL:'',
    LIVE_KV:new MemoryKV()
  };
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/events')) return response(eventList(now));
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/')) return response([]);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')){
      const eventId=parsed.searchParams.get('eventId');
      oddsRequests.push(eventId);
      return response(bookmakerPayload(eventId,now));
    }
    throw new Error(`unexpected_url:${url}`);
  };

  const result=await orchestrateProviderFetch({env,requestedProvider:'the-odds-api',allowRemote:true,fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.blocked,false);
  assert.equal(result.selectedProvider,'the-odds-api');
  assert.equal(result.raw.events.length,1);
  assert.equal(result.raw.events[0].id,'e19');
  assert.equal(result.raw.events[0].evidenceRole,'BET365_MULTI_BOOKMAKER_SEED');
  assert.equal(result.raw.discovery.mode,'bet365_reference_seed_after_empty_contextual_discovery');
  assert.equal(result.raw.discovery.bet365Seed.mode,'bet365_catalog_distributed_multi_bookmaker_consensus');
  assert.equal(result.raw.discovery.bet365Seed.distributedCatalogueProbe,true);
  assert.equal(result.raw.discovery.bet365Seed.candidatesExamined,2);
  assert.equal(new Set(result.raw.events[0].odds.map(row=>row.bookmaker)).size,3);
  assert.deepEqual(oddsRequests,['e1','e19']);
});