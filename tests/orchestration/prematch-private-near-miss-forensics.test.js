const test=require('node:test');
const assert=require('node:assert/strict');
const {buildExpectedValueDecomposition}=require('../../src/orchestration/pick-pipeline-orchestrator');

test('raw prematch decomposition retains named near misses while aggregate lanes stay identity-free',()=>{
  const processed=[{
    event:{eventId:'evt-1',homeTeam:'Alpha',awayTeam:'Beta',kickoff:'2026-09-06T18:00:00Z',family:'total_corners',selection:'over',line:9.5,period:'full_match',competition:'League X',valueLane:'BET365_INDEPENDENT'},
    opportunity:{eventId:'evt-1',market:'total_corners',selection:'over',line:9.5,odd:2.05,modelProbabilityPct:51.5,expectedValue:5.58,expectedEdge:2.72,blockedReasons:['INDEPENDENT_SAMPLE_TOO_SMALL']}
  },{
    event:{eventId:'evt-2',homeTeam:'Gamma',awayTeam:'Delta',kickoff:'2026-09-06T19:00:00Z',family:'match_winner',selection:'home',competition:'League Y'},
    opportunity:{eventId:'evt-2',market:'match_winner',selection:'home',odd:1.9,modelProbabilityPct:45,expectedValue:-14.5,expectedEdge:-7.63,blockedReasons:['NON_POSITIVE_EXPECTED_VALUE']}
  }];
  const result=buildExpectedValueDecomposition(processed);
  assert.equal(result.privateCandidateIdentityRetainedForCeoForensics,true);
  assert.equal(result.privateCandidateNearMisses[0].fixture,'Alpha vs Beta');
  assert.deepEqual(result.privateCandidateNearMisses[0].blockers,['INDEPENDENT_SAMPLE_TOO_SMALL']);
  assert.equal(result.byMarketSelection[0].homeTeam,undefined);
  assert.equal(result.byMarketSelection[0].awayTeam,undefined);
});
