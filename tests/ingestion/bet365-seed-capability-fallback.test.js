const assert = require('node:assert/strict');
const test = require('node:test');
const { fetchBet365SeedFeed } = require('../../src/ingestion/bet365-seed-feed');
const { activeDiscoveryFeed, activeDiscoveryFailure } = require('../../src/ingestion/provider-orchestrator');

function response(payload,status=200){
  return {
    ok:status>=200&&status<300,
    status,
    headers:{get:()=>null},
    json:async()=>payload
  };
}
function ml(updatedAt){ return [{name:'ML',updatedAt,odds:[{home:2.4,draw:3.1,away:2.8}]}]; }
function event(now){ return {id:'event-1',startsAt:new Date(now+60*60*1000).toISOString(),homeTeam:'Home',awayTeam:'Away'}; }

test('uses the proven Bet365-only fallback when multi-bookmaker capability is denied',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z'),fresh='2026-07-20T18:59:00.000Z';
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push(bookmakers);
    if(bookmakers!=='Bet365') return response({message:'plan does not allow requested bookmaker bundle'},403);
    return response({updatedAt:fresh,bookmakers:{Bet365:ml(fresh)}});
  };
  const result=await fetchBet365SeedFeed({BETPRO_ODDS_API_IO_KEY:'test'},fetchImpl,now,[event(now)]);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].evidenceRole,'BET365_REFERENCE_SEED');
  assert.equal(result.discovery.mode,'bet365_reference_seed_after_consensus_capability_blocked');
  assert.equal(result.discovery.consensusCapabilityBlocked,true);
  assert.equal(result.discovery.referenceFallbackAllowed,true);
  assert.deepEqual(calls,['Bet365,SingBet,Unibet,William Hill,Betway','Bet365']);
});

test('still stops all further requests after a consensus rate limit',async()=>{
  const now=Date.parse('2026-07-20T19:00:00.000Z');
  let calls=0;
  const result=await fetchBet365SeedFeed(
    {BETPRO_ODDS_API_IO_KEY:'test'},
    async()=>{ calls+=1; return response({message:'rate limited'},429); },
    now,
    [event(now)]
  );
  assert.equal(calls,1);
  assert.equal(result.events.length,0);
  assert.equal(result.discovery.mode,'bet365_catalog_bounded_consensus_rate_limited');
});

test('preserves exact seed diagnostics when discovery remains empty',()=>{
  const error=activeDiscoveryFailure({
    discovery:{
      mode:'active_football_no_events',
      bet365Seed:{
        mode:'bet365_reference_seed_after_consensus_capability_blocked',
        eventsAccepted:0,
        consensus:{capabilityBlocked:true,rateLimited:false}
      }
    },
    bet365ReferenceCatalog:{events:174,error:null}
  });
  assert.equal(error.message,'odds_api_io_http_403');
  assert.equal(error.runtimeDiagnostics.discovery.bet365Seed.consensus.capabilityBlocked,true);
  assert.equal(error.bet365ReferenceCatalog.events,174);
});