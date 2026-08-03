import test from 'node:test';
import assert from 'node:assert/strict';
import {rankPrematchMarketCandidates,validatePrematchMarketCandidate} from '../src/decision/prematch-multimarket-candidate-engine.js';

const context={observedAt:'2026-07-18T10:00:00Z',kickoffAt:'2026-07-18T18:00:00Z'};
function candidate(overrides={}){
  return {
    fixtureId:'fixture-77',kickoffAt:context.kickoffAt,observedAt:context.observedAt,
    bookmaker:'Bet365',bet365Verified:true,marketFamily:'match_winner',selection:'away',bet365Odds:2.25,
    modelProbability:0.50,evidenceQuality:0.72,marketStability:0.70,riskPenalty:0.45,
    evidence:{marketSpecific:true,sporting:true,market:true,statistical:true},committeeApproved:true,vetoes:[],...overrides
  };
}

test('ranks a stronger totals opportunity ahead of a weaker 1X2 candidate after governed comparison',()=>{
  const result=rankPrematchMarketCandidates([
    candidate(),
    candidate({marketFamily:'totals',selection:'over',line:2.5,bet365Odds:2.10,modelProbability:0.58,evidenceQuality:0.88,marketStability:0.82,riskPenalty:0.35}),
    candidate({marketFamily:'btts',selection:'yes',bet365Odds:1.95,modelProbability:0.54,evidenceQuality:0.76,marketStability:0.75,riskPenalty:0.42})
  ],context);
  assert.equal(result.ok,true);
  assert.equal(result.selected.marketFamily,'totals');
  assert.deepEqual(result.marketFamiliesCompared,['match_winner','totals','btts']);
  assert.equal(result.safety.humanReviewRequired,true);
  assert.equal(result.safety.automaticPublication,false);
});

test('rejects unsupported or unverified markets instead of inventing probability or evidence',()=>{
  const result=rankPrematchMarketCandidates([
    candidate({marketFamily:'corners',line:9.5,modelProbability:null}),
    candidate({marketFamily:'cards',line:4.5,bet365Verified:false,bookmaker:'Other'}),
    candidate({marketFamily:'shots',line:12.5,evidence:{marketSpecific:true,sporting:true,market:true}})
  ],context);
  assert.equal(result.selected,null);
  assert.equal(result.rejected.length,3);
  assert.ok(result.rejected[0].rejectionReasons.includes('MODEL_PROBABILITY_REQUIRED'));
  assert.ok(result.rejected[1].rejectionReasons.includes('BET365_VERIFICATION_REQUIRED'));
  assert.ok(result.rejected[2].rejectionReasons.includes('STATISTICAL_EVIDENCE_REQUIRED'));
});

test('requires player-specific evidence and blocks active committee vetoes',()=>{
  const missingPlayer=validatePrematchMarketCandidate(candidate({marketFamily:'player_props',selection:'player_shots_over_1_5',line:1.5}),context);
  assert.ok(missingPlayer.blockers.includes('PLAYER_SPECIFIC_EVIDENCE_REQUIRED'));
  const vetoed=validatePrematchMarketCandidate(candidate({marketFamily:'btts',selection:'yes',vetoes:['NEWS_CONTRADICTION']}),context);
  assert.ok(vetoed.blockers.includes('ACTIVE_COMMITTEE_VETO'));
});

test('enforces the maximum 24-hour prematch window',()=>{
  const result=validatePrematchMarketCandidate(candidate({kickoffAt:'2026-07-20T18:00:00Z'}),context);
  assert.ok(result.blockers.includes('PREMATCH_WINDOW_24H_REQUIRED'));
});
