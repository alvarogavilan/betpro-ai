const test=require('node:test');
const assert=require('node:assert/strict');
const taxonomy=require('../../src/ingestion/prematch-market-taxonomy.js');

test('complete prematch catalogue includes requested market families',()=>{
  for(const family of ['double_chance','asian_handicap','european_handicap','total_corners','asian_corners','team_corners','total_cards','asian_cards','team_cards','draw_no_bet','team_total_goals']) assert.equal(taxonomy.ANALYZED_PREMATCH_MARKET_FAMILIES.has(family),true,family);
});
