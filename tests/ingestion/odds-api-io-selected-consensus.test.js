const test=require('node:test');
const assert=require('node:assert/strict');
const selected=require('../../src/ingestion/odds-api-io-selected-consensus');

test('selected bookmaker parsing can read provider payloads without authorizing peers',()=>{
  assert.deepEqual(selected.extractSelectedBookmakers({bookmakers:['Bet365','Unibet','Betway']}),['Bet365','Unibet','Betway']);
  assert.deepEqual(selected.selectedConsensusNames(['Bet365','Unibet'],['Bet365','Unibet']),['Bet365']);
  assert.deepEqual(selected.selectedConsensusNames(['Unibet'],['Unibet']),[]);
});

test('third-bookmaker recovery is disabled globally',()=>{
  assert.equal(selected.MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,0);
  assert.equal(selected.MAX_CONFIGURED_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,0);
  assert.equal(selected.apiFootballThirdSourceAttemptLimit({BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS:'12'}),0);
  assert.deepEqual([...selected.ACCOUNT_SELECTED_PEER_ALLOWLIST],[]);
});

test('bookmaker provenance helpers do not redefine the Bet365-only policy',()=>{
  const odds=[
    {market:'match_winner',selection:'home',bookmaker:'Bet365',sourceProvider:'odds-api-io'},
    {market:'match_winner',selection:'home',bookmaker:'Unibet',sourceProvider:'unexpected'}
  ];
  const byProvider=selected.bookmakersByProviderFromOdds(odds,'match_winner');
  assert.deepEqual(byProvider,{'odds-api-io':['bet365'],unexpected:['unibet']});
  assert.equal(selected.canonicalDistinctBookmakerCount(byProvider),2);
  assert.deepEqual(selected.selectedConsensusNames(Object.values(byProvider).flat(),Object.values(byProvider).flat()),['Bet365']);
});
