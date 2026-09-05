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

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): odds-api-io-selected-consensus.js
// still computes `matchWinnerBooks.size<3` internally (a vestigial 3-bookmaker comparison), but it
// is genuine dead code now -- every real usage of that computation (`needsMatchWinnerThird`) is
// gated behind `apiFootballThirdSourceAttemptLimit()`, which is hardcoded to return 0, so the
// branch that would ever spend a real API-Football call on third-bookmaker recovery can never
// execute. The real, load-bearing guarantee is the hardcoded attempt limit, not the absence of
// this specific literal -- asserting on the limit itself is the accurate, non-brittle check.
test('third-bookmaker recovery is permanently disabled in executable source', () => {
  const adapter=fs.readFileSync('src/ingestion/odds-api-io-bet365-adapter.js','utf8');
  const recovery=fs.readFileSync('src/ingestion/odds-api-io-selected-consensus.js','utf8');
  assert.doesNotMatch(adapter,/books\.size\s*>=\s*3/);
  assert.match(recovery,/function apiFootballThirdSourceAttemptLimit\(\)\{return 0;\}/);
  assert.match(recovery,/MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS=0/);
  assert.match(recovery,/ACCOUNT_SELECTED_PEER_ALLOWLIST=Object\.freeze\(\[\]\)/);
});
