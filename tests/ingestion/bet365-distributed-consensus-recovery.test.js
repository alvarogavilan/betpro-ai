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
function ml(updatedAt,home,draw,away){ return [{name:'ML',updatedAt,odds:[{home,draw,away}]}]; }
function eventList(now,length=200){
  return Array.from({length},(_,index)=>({
    id:`e${index+1}`,
    date:new Date(now+(index+1)*5*60*1000).toISOString(),
    home:`Home ${index+1}`,
    away:`Away ${index+1}`,
    league:{name:'Test League'}
  }));
}

test('recovers a valid Bet365-only governed market beyond the first catalogue entry',async()=>{
  const now=Date.now(),requested=[];
  const env={
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_THE_ODDS_API_KEY:'test',
    BETPRO_ODDS_API_IO_KEY:'test',
    BETPRO_API_FOOTBALL_KEY:'',
    BETPRO_FEED_PROVIDER_URL:'',
    LIVE_KV:new MemoryKV()
  };
  const fresh=new Date(now-60*1000).toISOString();
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/events')) return response(eventList(now));
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/bookmakers/selected')) return response({selectedBookmakers:['Bet365','SingBet','Unibet']});
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/')) return response([]);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds/multi')){
      const eventIds=String(parsed.searchParams.get('eventIds')||'').split(',').filter(Boolean);
      requested.push(eventIds);
      assert.equal(parsed.searchParams.get('bookmakers'),'Bet365');
      return response(eventIds.map(eventId=>eventId==='e19'?{
        id:eventId,
        updatedAt:fresh,
        bookmakers:{Bet365:ml(fresh,2.1,3.2,3.4)}
      }:{id:eventId,updatedAt:fresh,bookmakers:{}}));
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
  assert.ok(result.raw.events[0].odds.length>=3);
  assert.equal(result.raw.events[0].odds.every(quote=>Number.isFinite(Number(quote.decimalOdd))&&Number(quote.decimalOdd)>1),true);
  assert.deepEqual([...new Set(result.raw.events[0].odds.map(quote=>quote.bookmaker))].sort(),['Bet365']);
  assert.equal(result.raw.discovery.mode,'bet365_reference_seed_after_empty_contextual_discovery');
  assert.equal(result.raw.discovery.bet365Seed.distributedCatalogueProbe,true);
  assert.equal(result.raw.discovery.bet365Seed.stopsAfterFirstVerifiedConsensus,true);
  assert.equal(result.raw.discovery.bet365Seed.minimumBookmakersRequired,1);
  assert.equal(result.raw.discovery.bet365Seed.bet365Mandatory,true);
  assert.equal(result.raw.discovery.bet365Seed.pricingPolicy,'BET365_ONLY');
  assert.equal(result.raw.discovery.bet365Seed.candidatesExamined,2);
  assert.equal(requested.length,1);
  assert.deepEqual(requested[0].slice(0,2),['e1','e19']);
});