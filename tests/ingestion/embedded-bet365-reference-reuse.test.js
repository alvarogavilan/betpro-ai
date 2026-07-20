const assert = require('node:assert/strict');
const test = require('node:test');
const adapter = require('../../src/ingestion/odds-api-io-bet365-adapter');
const { fetchBet365SeedFeed } = require('../../src/ingestion/bet365-seed-feed');
const {
  REFERENCE_HANDOFF_TTL_MS,
  stageEmbeddedBet365Feed,
  installSelectedConsensusRecovery
} = require('../../src/ingestion/odds-api-io-selected-consensus');

function response(payload,status=200){
  return {ok:status>=200&&status<300,status,headers:{get:()=>null},json:async()=>payload};
}
function event(now,id='event-1'){
  return {
    id,
    sport:'football',
    competition:'Test League',
    startsAt:new Date(now+60*60*1000).toISOString(),
    homeTeam:'Home',
    awayTeam:'Away',
    status:'scheduled'
  };
}
function bet365Event(now,id='event-1'){
  const timestamp=new Date(now-60*1000).toISOString();
  return {...event(now,id),odds:[
    {market:'match_winner',selection:'home',decimalOdd:2.1,bookmaker:'Bet365',timestamp},
    {market:'match_winner',selection:'draw',decimalOdd:3.2,bookmaker:'Bet365',timestamp},
    {market:'match_winner',selection:'away',decimalOdd:3.4,bookmaker:'Bet365',timestamp}
  ]};
}
function bet365Payload(now){
  const updatedAt=new Date(now-60*1000).toISOString();
  return {updatedAt,bookmakers:{Bet365:[{name:'ML',updatedAt,odds:[{home:2.1,draw:3.2,away:3.4}]}]}};
}

test('reuses a staged Bet365 feed once without any network request',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T20:00:00.000Z');
  const env={BETPRO_ODDS_API_IO_KEY:'reuse-test-key'};
  assert.equal(stageEmbeddedBet365Feed(env,[bet365Event(now)],now,'test-embedded-feed'),true);
  let networkCalls=0;
  const feed=await adapter.fetchBet365PrematchFeed(env,async()=>{networkCalls+=1;throw new Error('network_must_not_run');},now+1000);
  assert.equal(networkCalls,0);
  assert.equal(feed.embeddedReferenceReuse,true);
  assert.equal(feed.source,'test-embedded-feed');
  assert.equal(feed.events.length,1);
  assert.equal(feed.events[0].odds.filter(row=>row.bookmaker==='Bet365').length,3);
  await assert.rejects(
    adapter.fetchBet365PrematchFeed(env,async()=>{networkCalls+=1;throw new Error('network_called_after_handoff_consumed');},now+2000),
    /network_called_after_handoff_consumed/
  );
  assert.equal(networkCalls,1);
});

test('does not reuse an expired embedded Bet365 feed',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T20:00:00.000Z');
  const env={BETPRO_ODDS_API_IO_KEY:'expired-reuse-test-key'};
  stageEmbeddedBet365Feed(env,[bet365Event(now,'expired-event')],now,'expired-test-feed');
  await assert.rejects(
    adapter.fetchBet365PrematchFeed(env,async()=>{throw new Error('expired_cache_used_network');},now+REFERENCE_HANDOFF_TTL_MS+1),
    /expired_cache_used_network/
  );
});

test('reference-only seed stages its fresh Bet365 quote for downstream joining',async()=>{
  installSelectedConsensusRecovery(adapter);
  const now=Date.parse('2026-07-20T20:00:00.000Z');
  const env={BETPRO_ODDS_API_IO_KEY:'fallback-reuse-test-key',BETPRO_ODDS_API_IO_SEED_EVENT_LIMIT:'1'};
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url),bookmakers=parsed.searchParams.get('bookmakers');
    calls.push({path:parsed.pathname,bookmakers});
    if(parsed.pathname.endsWith('/bookmakers/selected'))return response({selectedBookmakers:['Bet365']});
    if(bookmakers==='Bet365,SingBet,Unibet,William Hill,Betway')return response({message:'bundle unavailable'},403);
    if(bookmakers==='Bet365')return response(bet365Payload(now));
    throw new Error(`unexpected_request:${url}`);
  };
  const seed=await fetchBet365SeedFeed(env,fetchImpl,now,[event(now)]);
  assert.equal(seed.events.length,1);
  assert.equal(seed.events[0].evidenceRole,'BET365_REFERENCE_SEED');
  assert.deepEqual(calls.map(call=>call.bookmakers),[
    'Bet365,SingBet,Unibet,William Hill,Betway',
    null,
    'Bet365'
  ]);

  let downstreamCalls=0;
  const feed=await adapter.fetchBet365PrematchFeed(env,async()=>{downstreamCalls+=1;throw new Error('duplicate_bet365_request');},now+1000);
  assert.equal(downstreamCalls,0);
  assert.equal(feed.embeddedReferenceReuse,true);
  assert.equal(feed.source,'odds-api-io-reference-fallback');
  assert.equal(feed.events.length,1);
});