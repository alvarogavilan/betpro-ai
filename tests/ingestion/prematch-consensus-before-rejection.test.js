const test=require('node:test');
const assert=require('node:assert/strict');

const adapter=require('../../src/ingestion/odds-api-io-bet365-adapter');
const pipeline=require('../../src/ingestion/feed-pipeline');

function event(odds){
  return {
    id:'event-1',
    sport:'football',
    competition:'Test League',
    startsAt:new Date(Date.now()+60*60*1000).toISOString(),
    homeTeam:'Home FC',
    awayTeam:'Away FC',
    status:'scheduled',
    odds
  };
}

function moneyline(bookmaker,home,draw,away,timestamp){
  return [
    {market:'match_winner',period:'full_match',selection:'home',decimalOdd:home,bookmaker,timestamp},
    {market:'match_winner',period:'full_match',selection:'draw',decimalOdd:draw,bookmaker,timestamp},
    {market:'match_winner',period:'full_match',selection:'away',decimalOdd:away,bookmaker,timestamp}
  ];
}

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): the recovered peers ('Peer One',
// 'Peer Two') are merged into raw odds as before, but normalizeFeed's buildMarketConsensus now
// discards every non-Bet365 row before grouping (PR #1324) -- only the 3 Bet365 selection rows
// (home/draw/away) survive, each priced solely off Bet365 with validBookmakers===1, never 3.
// Verified empirically.
test('real multi-bookmaker recovery is merged before normalizeFeed applies the Bet365-only gate',async()=>{
  const timestamp=new Date().toISOString();
  const raw={source:'the-odds-api',fetchedAt:timestamp,events:[event(moneyline('Peer One',2.1,3.2,3.4,timestamp))]};
  const original=adapter.fetchOddsApiIoConsensusBatch;
  adapter.fetchOddsApiIoConsensusBatch=async()=>({
    events:[event([
      ...moneyline('Peer One',2.1,3.2,3.4,timestamp),
      ...moneyline('Peer Two',2.12,3.18,3.38,timestamp),
      ...moneyline('Bet365',2.15,3.15,3.35,timestamp)
    ])],
    discovery:{mode:'batch_multi_bookmaker_consensus',eventsAccepted:1}
  });
  try{
    const recovered=await pipeline.enrichRawWithConsensus({
      raw,
      env:{BETPRO_ODDS_API_IO_KEY:'test-key'},
      source:'remote',
      selectedProvider:'the-odds-api',
      fetchImpl:async()=>{throw new Error('mocked adapter should own requests');}
    });
    assert.equal(recovered.metrics.requested,true);
    assert.equal(recovered.metrics.enriched,1);
    const normalized=pipeline.normalizeFeed(recovered.raw,{requireRealMetrics:true});
    assert.equal(normalized.rejected.some(row=>row.reason==='insufficient_bookmakers'),false);
    assert.equal(normalized.accepted.length,3);
    assert.equal(normalized.accepted.every(row=>row.bookmaker==='Bet365'),true,'Peer One/Peer Two never survive under Bet365-only');
    assert.equal(normalized.accepted.every(row=>row.consensusTrace?.validBookmakers===1),true);
  }finally{
    adapter.fetchOddsApiIoConsensusBatch=original;
  }
});

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): with recovery failed/empty, the raw
// event still has zero Bet365 rows (only 'Peer One') -- buildMarketConsensus's first loop discards
// every non-Bet365 row before it ever reaches the rejected/accepted accounting stage (PR #1324), so
// this now produces genuine silence: no 'insufficient_bookmakers' rejection, no BLOCKED accepted
// rows, just nothing. This mirrors the same class of change already verified in
// tests/ingestion/inline-bet365-consensus-reference.test.js. Fails closed, never fabricates a pick.
test('failed or empty recovery stays fail-closed: with no Bet365 row present, the event is silently discarded',async()=>{
  const timestamp=new Date().toISOString();
  const raw={source:'the-odds-api',fetchedAt:timestamp,events:[event(moneyline('Peer One',2.1,3.2,3.4,timestamp))]};
  const original=adapter.fetchOddsApiIoConsensusBatch;
  adapter.fetchOddsApiIoConsensusBatch=async()=>({events:[],discovery:{failures:[{reason:'odds_api_io_http_429'}],rateLimited:true}});
  try{
    const recovered=await pipeline.enrichRawWithConsensus({raw,env:{BETPRO_ODDS_API_IO_KEY:'test-key'},source:'remote',selectedProvider:'the-odds-api'});
    assert.equal(recovered.metrics.enriched,0);
    const normalized=pipeline.normalizeFeed(recovered.raw,{requireRealMetrics:true});
    assert.equal(normalized.rejected.length,0,'non-Bet365 rows are filtered before ever reaching the reject/accept accounting stage');
    assert.equal(normalized.accepted.length,0,'no Bet365 row exists, so nothing is produced at all -- fails closed');
  }finally{
    adapter.fetchOddsApiIoConsensusBatch=original;
  }
});

test('recovery is not attempted outside the governed remote The Odds API path',async()=>{
  let called=false;
  const original=adapter.fetchOddsApiIoConsensusBatch;
  adapter.fetchOddsApiIoConsensusBatch=async()=>{called=true;return{events:[]};};
  try{
    const raw={source:'fixture',events:[]};
    const result=await pipeline.enrichRawWithConsensus({raw,env:{BETPRO_ODDS_API_IO_KEY:'test-key'},source:'fixture',selectedProvider:'fixture'});
    assert.equal(called,false);
    assert.equal(result.metrics.requested,false);
  }finally{
    adapter.fetchOddsApiIoConsensusBatch=original;
  }
});