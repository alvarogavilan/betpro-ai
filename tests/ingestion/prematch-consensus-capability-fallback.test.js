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
    // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): this wide bundle is configured
    // deliberately to prove it is ignored -- the real Bet365-only policy collapses every request to
    // 'Bet365' alone regardless of what a caller configures here, so no capability-blocked 403 (and
    // no fallback) is ever triggered anymore. See the tests below.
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

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): odds-api-io-selected-consensus.js
// now collapses the requested bookmaker basket to ['Bet365'] regardless of what
// BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS configures (PR #1324), so the wide-bundle request this
// test used to exercise -- and the 403-then-narrow-to-Bet365 fallback it triggered -- can no longer
// happen at all: the very first (and only) /odds request already asks for 'Bet365' alone and
// succeeds directly. There is no capability-blocked step, no bet365Seed reference-fallback object,
// and no evidenceRole tag anymore; the event is accepted straight through the ordinary Bet365-only
// consensus path. Verified empirically (single call, capabilityBlocked:false,
// consensus.mode:'active_consensus_plus_bet365_reference', matching the same class of change
// already verified in tests/ingestion/event-only-consensus-fallback.test.js).
test('a wide bookmaker basket configured in env is ignored -- only one Bet365 request is ever made, no capability-blocked fallback needed',async()=>{
  const now=Date.now(),calls=[];
  const raw=await activeDiscoveryFeed(env(),productionShapeFetch(now,calls));
  assert.equal(raw.events.length,1);
  assert.equal(raw.events[0].id,'event-1');
  assert.equal(raw.discovery.consensus.capabilityBlocked,false);
  assert.equal(raw.discovery.consensus.mode,'active_consensus_plus_bet365_reference');
  assert.deepEqual(raw.discovery.consensus.requestedBookmakers,['Bet365']);
  assert.equal(raw.discovery.consensus.multiBookmakerFallbackRequests,0);
  assert.equal(raw.discovery.consensus.bet365ReferenceRequests,1);
  const moneyline=raw.events[0].odds.filter(row=>row.market==='match_winner');
  assert.deepEqual(new Set(moneyline.map(row=>row.bookmaker)),new Set(['Bet365']));
  assert.deepEqual(calls,['Bet365'],'the wide bundle configured in env is never requested under Bet365-only');
});

test('the provider orchestrator advances beyond ALL_PROVIDERS_FAILED with a Bet365-only consensus event',async()=>{
  const now=Date.now(),calls=[];
  const result=await orchestrateProviderFetch({env:env(),requestedProvider:'the-odds-api',allowRemote:true,fetchImpl:productionShapeFetch(now,calls)});
  assert.equal(result.ok,true);
  assert.equal(result.blocked,false);
  assert.equal(result.selectedProvider,'the-odds-api');
  assert.equal(result.raw.events.length,1);
  assert.equal(result.raw.runtimeDiagnostics.discovery.consensus.capabilityBlocked,false);
  assert.equal(result.raw.runtimeDiagnostics.discovery.consensus.mode,'active_consensus_plus_bet365_reference');
  assert.deepEqual(calls,['Bet365'],'the wide bundle configured in env is never requested under Bet365-only');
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