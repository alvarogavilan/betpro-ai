const test=require('node:test');
const assert=require('node:assert/strict');
const taxonomy=require('../../src/ingestion/prematch-market-taxonomy.js');

test('automatic prematch candidates cover full match and first half only',()=>{
  assert.deepEqual([...taxonomy.AUTO_ELIGIBLE_PERIODS].sort(),['first_half','full_match']);
  assert.equal(taxonomy.autoEligibleMarketQuote({market:'total_corners',period:'first_half',line:4.5}),true);
  assert.equal(taxonomy.autoEligibleMarketQuote({market:'total_cards',period:'second_half',line:2.5}),false);
});
