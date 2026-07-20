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

function bookmakerPayload(bookmaker,now){
  return {bookmakers:{[bookmaker]:[{name:'ML',updatedAt:new Date(now-60*1000).toISOString(),odds:[{home:2,draw:3.2,away:3.6}]}]}};
}

test('does not return ALL_PROVIDERS_FAILED when Bet365 exists beyond the first three catalogue entries',async()=>{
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
      return response(bookmakerPayload(eventId==='e19'?'Bet365':'Unibet',now));
    }
    throw new Error(`unexpected_url:${url}`);
  };

  const result=await orchestrateProviderFetch({env,requestedProvider:'the-odds-api',allowRemote:true,fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.blocked,false);
  assert.equal(result.selectedProvider,'the-odds-api');
  assert.equal(result.raw.events.length,1);
  assert.equal(result.raw.events[0].id,'e19');
  assert.equal(result.raw.events[0].evidenceRole,'BET365_REFERENCE_SEED');
  assert.equal(result.raw.discovery.mode,'bet365_reference_seed_after_empty_contextual_discovery');
  assert.equal(result.raw.discovery.bet365Seed.distributedCatalogueProbe,true);
  assert.equal(result.raw.discovery.bet365Seed.candidatesExamined,2);
  assert.deepEqual(oddsRequests,['e1','e19']);
});