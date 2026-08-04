const test=require('node:test');
const assert=require('node:assert/strict');
const model=require('../../src/intelligence/sporting-probability-model.js');

test('sporting probability requires evidence and remains bounded',()=>{
  assert.equal(model.deriveLambdas({selection:'home'}),null);
  const event={
    family:'match_winner',
    selection:'home',
    historicalContext:{headToHead:{matches:10,averageTotalGoals:3.2}},
    sportingAnalysis:{
      homeForm:{matches:5,averageGoalsFor:3,averageGoalsAgainst:0.6},
      awayForm:{matches:5,averageGoalsFor:0.7,averageGoalsAgainst:2.8}
    }
  };
  const lambdas=model.deriveLambdas(event);
  assert.ok(lambdas);
  const probability=model.probabilityFromGrid(event,model.scoreGrid(lambdas.homeLambda,lambdas.awayLambda));
  assert.equal(Number.isFinite(probability),true);
  assert.equal(probability>=0&&probability<=1,true);
});
