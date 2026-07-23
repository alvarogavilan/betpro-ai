const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {
  shouldAttemptSelectedConsensusRecovery,
  RECOVERABLE_CONSENSUS_FAILURES
}=require('../../src/ingestion/odds-api-io-selected-consensus');

test('a successful response with insufficient bookmakers triggers governed recovery',()=>{
  const feed={
    events:[],
    discovery:{
      capabilityBlocked:false,
      failures:[{eventId:'event-1',reason:'insufficient_bookmakers',bookmakersAvailable:['Bet365']}]
    }
  };
  assert.equal(RECOVERABLE_CONSENSUS_FAILURES.has('insufficient_bookmakers'),true);
  assert.equal(shouldAttemptSelectedConsensusRecovery(feed),true);
});

test('recovery is skipped when a complete three-bookmaker event already exists',()=>{
  assert.equal(shouldAttemptSelectedConsensusRecovery({events:[{id:'complete'}],discovery:{failures:[]}}),false);
});

test('unrelated empty responses do not consume selected-bookmaker or API-Football quota',()=>{
  assert.equal(shouldAttemptSelectedConsensusRecovery({events:[],discovery:{capabilityBlocked:false,failures:[{reason:'market_incomplete'}]}}),false);
});

test('prematch API-Football completion uses the shared backpressure implementation',()=>{
  const source=fs.readFileSync('src/ingestion/api-football-third-bookmaker.js','utf8');
  assert.match(source,/requestApiFootballRows/);
  assert.match(source,/backpressure:true/);
  assert.doesNotMatch(source,/fetchImpl\(url,\{headers:\{accept:'application\/json','x-apisports-key':apiKey\}\}\)/);
});

test('minimum three-bookmaker and Bet365 gates remain unchanged for one complete governed market',()=>{
  const adapter=fs.readFileSync('src/ingestion/odds-api-io-bet365-adapter.js','utf8');
  const recovery=fs.readFileSync('src/ingestion/odds-api-io-selected-consensus.js','utf8');
  assert.match(adapter,/books\.has\('bet365'\) && books\.size >= 3/);
  assert.match(adapter,/completeBookmakersForMarket/);
  assert.match(recovery,/governedConsensusMarket/);
  assert.match(recovery,/matchWinnerBooks\.has\('bet365'\)&&matchWinnerBooks\.size<3/);
});
