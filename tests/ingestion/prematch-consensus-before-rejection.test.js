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

test('real multi-bookmaker recovery is merged before normalizeFeed applies the three-bookmaker gate',async()=>{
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
    assert.equal(normalized.accepted.every(row=>row.consensusTrace?.validBookmakers===3),true);
  }finally{
    adapter.fetchOddsApiIoConsensusBatch=original;
  }
});

test('failed or empty recovery stays fail-closed and leaves insufficient bookmaker rejection intact',async()=>{
  const timestamp=new Date().toISOString();
  const raw={source:'the-odds-api',fetchedAt:timestamp,events:[event(moneyline('Peer One',2.1,3.2,3.4,timestamp))]};
  const original=adapter.fetchOddsApiIoConsensusBatch;
  adapter.fetchOddsApiIoConsensusBatch=async()=>({events:[],discovery:{failures:[{reason:'odds_api_io_http_429'}],rateLimited:true}});
  try{
    const recovered=await pipeline.enrichRawWithConsensus({raw,env:{BETPRO_ODDS_API_IO_KEY:'test-key'},source:'remote',selectedProvider:'the-odds-api'});
    assert.equal(recovered.metrics.enriched,0);
    const normalized=pipeline.normalizeFeed(recovered.raw,{requireRealMetrics:true});
    assert.equal(normalized.rejected.some(row=>row.reason==='insufficient_bookmakers'),true);
    assert.equal(normalized.accepted.every(row=>row.ruleStatus==='BLOCKED'),true);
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