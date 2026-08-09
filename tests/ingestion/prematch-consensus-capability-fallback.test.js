const assert = require('node:assert/strict');
const test = require('node:test');
const { fetchBet365SeedFeed } = require('../../src/ingestion/bet365-seed-feed');
const { activeDiscoveryFeed, orchestrateProviderFetch } = require('../../src/ingestion/provider-orchestrator');

class MemoryKV {
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}
function response(data,status=200){
  return {ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>data};
}
function ml(updatedAt){ return [{name:'ML',updatedAt,odds:[{home:2.4,draw:3.1,away:2.8}]}]; }
function env(){
  return {
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_THE_ODDS_API_KEY:'test',
    BETPRO_ODDS_API_IO_KEY:'test',
    // 2026-08-09 (issue #837, CEO architectural directive): production no longer requests this
    // wide bundle by default (a live account diagnostic confirmed this odds-api.io plan only has
    // Bet365 and Winamax FR selected) -- this test still exercises the still-valid, still-real
    // capability-blocked-then-Bet365-only-fallback path by configuring the wide bundle
    // explicitly, decoupled from the (now narrower) production default.
    BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,SingBet,Unibet,William Hill,Betway',
    BETPRO_API_FOOTBALL_KEY:'',
    BETPRO_FEED_PROVIDER_URL:'',
    BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS:'1',
    LIVE_KV:new MemoryKV()
  };
}

function productionShapeFetch(now,calls){
  const kickoff=new Date(now+60*60*1000).toISOString(),fresh=new Date(now-60*1000).toISOString();
  return async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/events')){
      return response([{id:'event-1',date:kickoff,home:'Home',away:'Away',league:{name:'Test League'}}]);
    }
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/')){
      return response([{key:'soccer_test',group:'Soccer',title:'Test League',active:true,has_outrights:false}]);
    }
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/soccer_test/events')){
      return response([{id:'peer-1',sport_key:'soccer_test',sport_title:'Test League',commence_time:kickoff,home_team:'Home',away_team:'Away'}]);
    }
    if(parsed.hostname==='api.the-odds-api.com'&&parsed.pathname.endsWith('/sports/soccer_test/odds/')){
      return response({message:'unauthorized'},401);
    }
    if(parsed.hostname==='api.odds-api.io'&&parsed.pathname.endsWith('/odds')){
      const bookmakers=parsed.searchParams.get('bookmakers');
      calls.push(bookmakers);
      if(bookmakers!=='Bet365') return response({message:'plan does not allow requested bookmaker bundle'},403);
      return response({updatedAt:fresh,bookmakers:{Bet365:ml(fresh)}});
    }
    throw new Error(`unexpected_url:${url}`);
  };
}

test('reuses the matched fixture and makes only one Bet365 fallback after the consensus bundle 403',async()=>{
  const now=Date.now(),calls=[];
  const raw=await activeDiscoveryFeed(env(),productionShapeFetch(now,calls));
  assert.equal(raw.events.length,1);
  assert.equal(raw.events[0].id,'event-1');
  assert.equal(raw.events[0].evidenceRole,'BET365_REFERENCE_SEED');
  assert.equal(raw.discovery.mode,'event_only_bet365_reference_after_consensus_capability_blocked');
  assert.equal(raw.discovery.consensus.capabilityBlocked,true);
  assert.equal(raw.discovery.bet365Seed.consensusSkippedBecauseAlreadyAttempted,true);
  assert.equal(raw.discovery.bet365Seed.referenceFallbackAllowed,true);
  assert.equal(raw.discovery.bet365SeedEventsAdded,1);
  assert.deepEqual(calls,['Bet365,SingBet,Unibet,William Hill,Betway','Bet365']);
});

test('the provider orchestrator advances beyond ALL_PROVIDERS_FAILED with the governed reference event',async()=>{
  const now=Date.now(),calls=[];
  const result=await orchestrateProviderFetch({env:env(),requestedProvider:'the-odds-api',allowRemote:true,fetchImpl:productionShapeFetch(now,calls)});
  assert.equal(result.ok,true);
  assert.equal(result.blocked,false);
  assert.equal(result.selectedProvider,'the-odds-api');
  assert.equal(result.raw.events.length,1);
  assert.equal(result.raw.events[0].evidenceRole,'BET365_REFERENCE_SEED');
  assert.equal(result.raw.runtimeDiagnostics.discovery.consensus.capabilityBlocked,true);
  assert.equal(result.raw.runtimeDiagnostics.discovery.bet365Seed.minimumBookmakersRequired,3);
  assert.deepEqual(calls,['Bet365,SingBet,Unibet,William Hill,Betway','Bet365']);
});

test('never falls back after a rate limit',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),kickoff=new Date(now+60*60*1000).toISOString();
  let calls=0;
  const seed=await fetchBet365SeedFeed(
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async()=>{calls+=1;return response({message:'rate limited'},429);},
    now,
    [{id:'event-1',startsAt:kickoff,homeTeam:'Home',awayTeam:'Away'}]
  );
  assert.equal(calls,1);
  assert.equal(seed.events.length,0);
  assert.equal(seed.discovery.mode,'bet365_catalog_bounded_consensus_rate_limited');
});