const test=require('node:test');
const assert=require('node:assert/strict');
const {buildExpectedValueDecomposition,orchestratePickPipeline}=require('../../src/orchestration/pick-pipeline-orchestrator');

function row({family,selection,line=null,period='full_match',probability,odd,ev=-1,blockedReasons=['NON_POSITIVE_EXPECTED_VALUE']}){
  return {
    event:{family,selection,line,period,competition:'Synthetic League',sport:'football',valueLane:'BET365_INDEPENDENT'},
    opportunity:{market:family,selection,line,modelProbabilityPct:probability,odd,expectedValue:ev,expectedEdge:probability-(100/odd),blockedReasons}
  };
}

test('EV decomposition separates BTTS yes/no instead of hiding signal in a 50 percent family average',()=>{
  const result=buildExpectedValueDecomposition([
    row({family:'btts',selection:'yes',probability:72,odd:1.5,ev:8,blockedReasons:[]}),
    row({family:'btts',selection:'no',probability:28,odd:2.5,ev:-30})
  ]);
  assert.equal(result.byFamily[0].avgBetProProbabilityPct,50);
  const yes=result.byMarketSelection.find(item=>item.family==='btts'&&item.selection==='yes');
  const no=result.byMarketSelection.find(item=>item.family==='btts'&&item.selection==='no');
  assert.equal(yes.avgBetProProbabilityPct,72);
  assert.equal(yes.positiveEvCount,1);
  assert.equal(no.avgBetProProbabilityPct,28);
  assert.equal(no.positiveEvCount,0);
});

test('EV decomposition separates totals by exact line and period',()=>{
  const result=buildExpectedValueDecomposition([
    row({family:'total_goals',selection:'over',line:2.5,probability:61,odd:1.8,ev:9.8,blockedReasons:[]}),
    row({family:'total_goals',selection:'under',line:2.5,probability:39,odd:2.05,ev:-20}),
    row({family:'total_goals',selection:'over',line:0.5,period:'first_half',probability:74,odd:1.5,ev:11,blockedReasons:[]})
  ]);
  const firstHalf=result.byMarketSelection.find(item=>item.selection==='over'&&item.line===0.5&&item.period==='first_half');
  assert.equal(firstHalf.avgBetProProbabilityPct,74);
  assert.equal(firstHalf.positiveEvCount,1);
  assert.ok(result.byMarketSelection.some(item=>item.selection==='under'&&item.line===2.5&&item.period==='full_match'));
});

test('EV decomposition separates 1X2 selections instead of reducing them to one third',()=>{
  const result=buildExpectedValueDecomposition([
    row({family:'match_winner',selection:'home',probability:58,odd:2,ev:16,blockedReasons:[]}),
    row({family:'match_winner',selection:'draw',probability:24,odd:3.4,ev:-18}),
    row({family:'match_winner',selection:'away',probability:18,odd:4.8,ev:-14})
  ]);
  assert.ok(Math.abs(result.byFamily[0].avgBetProProbabilityPct-33.33)<0.01);
  assert.equal(result.byMarketSelection.find(item=>item.selection==='home').avgBetProProbabilityPct,58);
  assert.equal(result.byMarketSelection.find(item=>item.selection==='draw').avgBetProProbabilityPct,24);
  assert.equal(result.byMarketSelection.find(item=>item.selection==='away').avgBetProProbabilityPct,18);
});

test('selection-level aggregate preserves null line and exposes no candidate identity or raw odds',()=>{
  const result=buildExpectedValueDecomposition([row({family:'btts',selection:'yes',probability:70,odd:1.6,ev:12,blockedReasons:[]})]);
  const item=result.byMarketSelection[0];
  assert.equal(item.line,null);
  assert.equal(result.selectionLevelAggregateNoCandidateIdentity,true);
  const serialized=JSON.stringify(result.byMarketSelection);
  assert.equal(serialized.includes('eventId'),false);
  assert.equal(serialized.includes('homeTeam'),false);
  assert.equal(serialized.includes('awayTeam'),false);
  assert.equal(serialized.includes('"odd"'),false);
});

test('orchestrator excludes upstream-blocked rows from EV decomposition but keeps them discarded',async()=>{
  const blocked={
    opportunityId:'blocked-upstream',eventId:'evt-blocked',sport:'football',competition:'Synthetic League',
    market:'btts',family:'btts',selection:'yes',period:'full_match',odd:1.8,modelProbabilityPct:80,
    expectedValue:44,expectedEdge:24.44,confidence:90,dataQuality:90,risk:10,
    radarState:'BLOCKED',ruleStatus:'BLOCKED',blocked:true,reasonCodes:['MARKET_INCOMPLETE'],blockedReasons:['MARKET_INCOMPLETE']
  };
  const candidate={
    opportunityId:'candidate-live',eventId:'evt-live',sport:'football',competition:'Synthetic League',
    market:'btts',family:'btts',selection:'no',period:'full_match',odd:2.0,modelProbabilityPct:45,
    expectedValue:-10,expectedEdge:-5,confidence:60,dataQuality:70,risk:40,
    radarState:'ANALYZE',ruleStatus:'PASSED',reasonCodes:[],blockedReasons:[]
  };
  const result=await orchestratePickPipeline([blocked,candidate]);
  const btts=result.expectedValueDecomposition.byFamily.find(item=>item.family==='btts');
  assert.equal(btts.sampleSize,1);
  assert.equal(btts.avgBetProProbabilityPct,45);
  assert.equal(result.metrics.upstreamBlockedExcludedFromCandidateEvaluation,1);
  assert.ok(result.discarded.some(item=>item.eventId==='evt-blocked'));
});
