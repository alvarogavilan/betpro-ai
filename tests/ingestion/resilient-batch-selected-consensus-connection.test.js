const test=require('node:test');
const assert=require('node:assert/strict');
const resilient=require('../../src/ingestion/odds-api-io-bet365-resilient-adapter');
const selected=require('../../src/ingestion/odds-api-io-selected-consensus');

test('resilient batch path is connected to Bet365-only acquisition',()=>{
  assert.deepEqual(resilient.consensusBookmakers({BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR'}),['Bet365']);
  assert.equal(resilient.consensusRequestMode({odds:[{bookmaker:'Unibet'}]}),'bet365_reference_only');
  assert.equal(resilient.lineAwarePeerBookmakerCount([{bookmaker:'Pinnacle'}]),0);
  assert.equal(selected.apiFootballThirdSourceAttemptLimit({BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS:'12'}),0);
});
