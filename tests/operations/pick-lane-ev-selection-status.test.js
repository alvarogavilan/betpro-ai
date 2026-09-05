const test=require('node:test');
const assert=require('node:assert/strict');

test('selection-level EV status preserves aggregate line signal without candidate identity or raw odds',async()=>{
  const {safeExpectedValueDecomposition}=await import('../../src/operations/pick-lane-operational-status.js');
  const result=safeExpectedValueDecomposition({feedResult:{expectedValueDecomposition:{
    byFamily:[{family:'asian_handicap',sampleSize:2,avgBetProProbabilityPct:55,avgBet365BreakEvenProbabilityPct:52,avgEdgePct:3,avgExpectedValuePct:5,positiveEvCount:1}],
    byLeague:[{league:'Synthetic League',sampleSize:2,avgEdgePct:3,positiveEvCount:1}],
    byMarketSelection:[{
      family:'asian_handicap',selection:'away',line:0.25,period:'full_match',sampleSize:2,
      avgBetProProbabilityPct:55,avgBet365BreakEvenProbabilityPct:52,avgEdgePct:3,avgExpectedValuePct:5,
      positiveEvCount:1,nonPositiveEvCount:1,valueLanes:['BET365_INDEPENDENT'],
      eventId:'MUST_NOT_LEAK',homeTeam:'Home Secret',awayTeam:'Away Secret',odd:1.9,availableOdds:[{bookmaker:'Bet365',decimalOdd:1.9}]
    }]
  }}});
  assert.equal(result.byMarketSelection.length,1);
  assert.deepEqual(result.byMarketSelection[0],{
    family:'asian_handicap',selection:'away',period:'full_match',line:0.25,sampleSize:2,
    avgBetProProbabilityPct:55,avgBet365BreakEvenProbabilityPct:52,avgEdgePct:3,avgExpectedValuePct:5,
    positiveEvCount:1,nonPositiveEvCount:1,modelNotEvaluatedInsufficientDataCount:0,
    modelNotEvaluatedInsufficientDataWithFetchErrorsCount:0,modelNotEvaluatedUnsupportedMarketCount:0,
    modelEvaluatedMarketDisagreementCount:0,modelEvaluatedNonPositiveCount:0,
    valueLanes:['BET365_INDEPENDENT'],distinctHistoricalFetchErrors:[]
  });
  assert.equal(result.selectionLevelAggregateNoCandidateIdentity,true);
  assert.equal(result.rawOddsExcluded,true);
  const serialized=JSON.stringify(result);
  for(const forbidden of ['MUST_NOT_LEAK','Home Secret','Away Secret','availableOdds','"odd"'])assert.equal(serialized.includes(forbidden),false);
});
