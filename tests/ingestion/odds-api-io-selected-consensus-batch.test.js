const test=require('node:test');
const assert=require('node:assert/strict');
const selected=require('../../src/ingestion/odds-api-io-selected-consensus');

test('selected consensus basket is Bet365-only even when peers are configured and selected',()=>{
  const names=selected.selectedConsensusNames(
    ['Bet365','Winamax FR','Unibet'],
    ['Bet365','Winamax FR','Unibet']
  );
  assert.deepEqual(names,['Bet365']);
});

test('absence of Bet365 never falls back to another selected bookmaker',()=>{
  assert.deepEqual(selected.selectedConsensusNames(['Winamax FR'],['Winamax FR','Unibet']),[]);
});

test('batch recovery cannot allocate a third-bookmaker request',()=>{
  assert.equal(selected.apiFootballThirdSourceAttemptLimit({BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS:'999'}),0);
  assert.equal(selected.MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,0);
});
