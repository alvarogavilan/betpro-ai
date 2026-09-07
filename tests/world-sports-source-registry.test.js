const test=require('node:test');
const assert=require('node:assert/strict');
const {sourceById,replayEligibleSources,productionPricingSources}=require('../src/intelligence/world-sports-source-registry');

test('historical/open sports truth never becomes production bookmaker pricing by accident',()=>{
  for(const id of ['football-data-co-uk','statsbomb-open','retrosheet','nflverse']){
    const source=sourceById(id);
    assert.ok(source,id);
    assert.equal(source.enabledForProductionPricing,false,id);
  }
});

test('non-commercial tennis source is excluded from governed replay by default',()=>{
  const source=sourceById('sackmann-tennis');
  assert.equal(source.commercialStatus,'NONCOMMERCIAL_ONLY');
  assert.equal(source.enabledForReplay,false);
  assert.equal(replayEligibleSources('tennis').some(item=>item.id==='sackmann-tennis'),false);
});

test('only authorized provider sources can supply production pricing',()=>{
  assert.deepEqual(productionPricingSources('soccer').map(item=>item.id).sort(),['odds-api-io','the-odds-api']);
  assert.deepEqual(productionPricingSources('baseball').map(item=>item.id).sort(),['odds-api-io','the-odds-api']);
});

test('free baseball and NFL archives are replay evidence sources',()=>{
  assert.equal(replayEligibleSources('baseball').some(item=>item.id==='retrosheet'),true);
  assert.equal(replayEligibleSources('american_football').some(item=>item.id==='nflverse'),true);
});
