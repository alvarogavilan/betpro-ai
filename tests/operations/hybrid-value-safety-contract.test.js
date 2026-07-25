const test=require('node:test');
const assert=require('node:assert/strict');
const model=require('../../src/intelligence/sporting-probability-model.js');

test('sporting probability requires evidence and remains bounded',()=>{
  assert.equal(model.sportingProbability({selection:'home'}),null);
  const probability=model.sportingProbability({selection:'home',historicalContext:{headToHead:{matches:10,homeTeamWins:10,draws:0,awayTeamWins:0}},sportingAnalysis:{homeForm:{matches:5,wins:5,draws:0,losses:0},awayForm:{matches:5,wins:0,draws:0,losses:5}}});
  assert.equal(probability<=0.72,true);
});
