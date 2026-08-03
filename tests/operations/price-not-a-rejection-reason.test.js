const test=require('node:test');
const assert=require('node:assert/strict');
const {applySportingProbabilityModel}=require('../../src/intelligence/sporting-probability-model.js');

test('a Bet365 price of 1.80 passes when independent probability creates positive value',()=>{
  const candidate={odd:1.8,entryOdd:1.8,currentOdd:1.8,bet365Reference:{decimalOdd:1.8},modelProbabilityPct:54,expectedValue:-2.8,expectedEdge:-1.56,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:['NON_POSITIVE_EXPECTED_VALUE','NON_POSITIVE_EDGE'],blockedReasons:['NON_POSITIVE_EXPECTED_VALUE','NON_POSITIVE_EDGE'],intelligenceEvidence:{joined:true},historicalContext:{headToHead:{matches:6,homeTeamWins:4,draws:1,awayTeamWins:1,averageTotalGoals:2.5}},sportingAnalysis:{homeForm:{matches:5,wins:4,draws:1,losses:0,averageGoalsFor:2,averageGoalsAgainst:0.7},awayForm:{matches:5,wins:1,draws:1,losses:3,averageGoalsFor:0.8,averageGoalsAgainst:1.8}},selection:'home',family:'match_winner',period:'full_match'};
  const result=applySportingProbabilityModel(candidate);
  assert.equal(result.odd,1.8);
  assert.equal(result.expectedValue>0,true);
  assert.equal(result.expectedEdge>0,true);
  assert.equal(result.ruleStatus,'PASSED');
  assert.equal(result.blockedReasons.includes('ODD_TOO_LOW'),false);
});
