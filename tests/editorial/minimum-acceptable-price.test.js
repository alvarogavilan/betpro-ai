const test=require('node:test');
const assert=require('node:assert/strict');
const {computeMinimumAcceptableOdd,hasSufficientMargin}=require('../../src/editorial/minimum-acceptable-price');

test('never returns 0 or a floor <= 1, even with no fair odds supplied',()=>{
  assert.equal(computeMinimumAcceptableOdd({}),null);
  assert.equal(computeMinimumAcceptableOdd({fairOdds:1}),null);
  assert.equal(computeMinimumAcceptableOdd({fairOdds:0}),null);
});

test('requires a larger margin above fair odds for low data quality and high risk',()=>{
  const highQuality=computeMinimumAcceptableOdd({fairOdds:3.58,dataQuality:90,risk:10});
  const lowQuality=computeMinimumAcceptableOdd({fairOdds:3.58,dataQuality:20,risk:80});
  assert.ok(highQuality>3.58);
  assert.ok(lowQuality>highQuality);
});

test('a thin sample (5 games, no comparison) demands enough margin that Bet365 3.70 vs fair 3.58 is insufficient',()=>{
  const floor=computeMinimumAcceptableOdd({fairOdds:3.58,dataQuality:35,risk:55});
  assert.ok(floor>3.70,`expected floor above 3.70 for a thin sample, got ${floor}`);
  assert.equal(hasSufficientMargin(3.70,floor),false);
});

test('hasSufficientMargin is null (not fabricated true/false) when either input is missing',()=>{
  assert.equal(hasSufficientMargin(null,3.9),null);
  assert.equal(hasSufficientMargin(3.7,null),null);
});
