const test=require('node:test');
const assert=require('node:assert/strict');
const {resolveDiscoveryLimits}=require('../../src/ingestion/the-odds-api-active-football');

test('unguided discovery respects deployed odds sport breadth up to governed hard cap',()=>{
  const out=resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'20'},[]);
  assert.equal(out.guidedByBet365Catalog,false);
  assert.equal(out.oddsSportLimit,20);
});

test('unguided discovery cannot exceed governed hard cap',()=>{
  const out=resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'999'},[]);
  assert.equal(out.oddsSportLimit,20);
});
