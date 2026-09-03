const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {
  shouldAttemptSelectedConsensusRecovery,
  RECOVERABLE_CONSENSUS_FAILURES
}=require('../../src/ingestion/odds-api-io-selected-consensus');

test('insufficient peer depth never triggers recovery when Bet365 already exists',()=>{
  const feed={
    events:[],
    discovery:{
      capabilityBlocked:false,
      failures:[{eventId:'event-1',reason:'insufficient_bookmakers',bookmakersAvailable:['Bet365']}]
    }
  };
  assert.equal(RECOVERABLE_CONSENSUS_FAILURES.has('insufficient_bookmakers'),false);
  assert.equal(RECOVERABLE_CONSENSUS_FAILURES.has('THIRD_BOOKMAKER_UNAVAILABLE'),false);
  assert.equal(shouldAttemptSelectedConsensusRecovery(feed),false);
});

test('only an explicit missing-Bet365 failure can trigger Bet365 recovery',()=>{
  assert.equal(shouldAttemptSelectedConsensusRecovery({
    events:[],
    discovery:{failures:[{reason:'bet365_missing'}]}
  }),true);
  assert.equal(shouldAttemptSelectedConsensusRecovery({
    events:[],
    discovery:{failures:[{reason:'BET365_VERIFICATION_REQUIRED'}]}
  }),true);
});

test('recovery is skipped when a complete Bet365 event already exists',()=>{
  assert.equal(shouldAttemptSelectedConsensusRecovery({events:[{id:'complete'}],discovery:{failures:[]}}),false);
});

test('unrelated empty responses do not consume Bet365 quota',()=>{
  assert.equal(shouldAttemptSelectedConsensusRecovery({events:[],discovery:{capabilityBlocked:false,failures:[{reason:'market_incomplete'}]}}),false);
});

test('third-bookmaker recovery is permanently disabled in executable source',()=>{
  const adapter=fs.readFileSync('src/ingestion/odds-api-io-bet365-adapter.js','utf8');
  const recovery=fs.readFileSync('src/ingestion/odds-api-io-selected-consensus.js','utf8');
  assert.doesNotMatch(adapter,/books\.size\s*>=\s*3/);
  assert.doesNotMatch(recovery,/matchWinnerBooks\.size\s*<\s*3/);
  assert.match(recovery,/MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS=0/);
  assert.match(recovery,/ACCOUNT_SELECTED_PEER_ALLOWLIST=Object\.freeze\(\[\]\)/);
});
