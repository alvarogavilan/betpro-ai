import test from 'node:test';
import assert from 'node:assert/strict';
import { teamMetrics } from '../../src/intelligence/live-historical-context.js';

test('historical team metrics expose handicap-relevant goal margins without fabricating settlement EV',()=>{
  const metrics=teamMetrics([
    {result:'W',forGoals:3,againstGoals:0,goalDifference:3,scored:true,conceded:false,cleanSheet:true,btts:false,totalGoals:3},
    {result:'W',forGoals:2,againstGoals:1,goalDifference:1,scored:true,conceded:true,cleanSheet:false,btts:true,totalGoals:3},
    {result:'D',forGoals:1,againstGoals:1,goalDifference:0,scored:true,conceded:true,cleanSheet:false,btts:true,totalGoals:2},
    {result:'L',forGoals:0,againstGoals:2,goalDifference:-2,scored:false,conceded:true,cleanSheet:false,btts:false,totalGoals:2}
  ]);
  assert.equal(metrics.matches,4);
  assert.equal(metrics.winByOne,1);
  assert.equal(metrics.winByOnePct,25);
  assert.equal(metrics.winByTwoPlus,1);
  assert.equal(metrics.winByTwoPlusPct,25);
  assert.equal(metrics.lossByTwoPlus,1);
  assert.equal(metrics.lossByTwoPlusPct,25);
  assert.equal(metrics.goalDifference,2);
  assert.equal(metrics.goalDifferencePerMatch,0.5);
  assert.equal(Object.hasOwn(metrics,'expectedValue'),false);
  assert.equal(Object.hasOwn(metrics,'asianHandicapProbability'),false);
});
