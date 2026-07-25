const test=require('node:test');
const assert=require('node:assert/strict');
const {applySportingProbability}=require('../../src/intelligence/sporting-probability-model.js');

test('a Bet365 price of 1.80 passes when independent probability creates positive value',()=>{
  const candidate={odd:1.8,entryOdd:1.8,currentOdd:1.8,modelProbabilityPct:54,expectedValue:-2.8,expectedEdge:-1.56,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:['NON_POSITIVE_EXPECTED_VALUE','NON_POSITIVE_EDGE'],blockedReasons:['NON_POSITIVE_EXPECTED_VALUE','NON_POSITIVE_EDGE'],historicalContext:{headToHead:{matches:6,homeTeamWins:4,draws:1,awayTeamWins:1}},sportingAnalysis:{homeForm:{matches:5,wins:4,draws:1,losses:0},awayForm:{matches:5,wins:1,draws:1,losses:3}},selection:'home',family:'match_winner'};
  const result=applySportingProbability(candidate);
  assert.equal(result.odd,1.8);
  assert.equal(result.expectedValue>0,true);
  assert.equal(result.expectedEdge>0,true);
  assert.equal(result.ruleStatus,'PASSED');
  assert.equal(result.blockedReasons.includes('ODD_TOO_LOW'),false);
});
