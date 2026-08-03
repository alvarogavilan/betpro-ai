import test from 'node:test';
import assert from 'node:assert/strict';
import {rankPrematchMarketCandidates,validatePrematchMarketCandidate} from '../src/decision/prematch-multimarket-candidate-engine.js';

const context={observedAt:'2026-07-18T10:00:00Z',kickoffAt:'2026-07-18T18:00:00Z'};
function candidate(overrides={}){
  return {
    fixtureId:'fixture-77',kickoffAt:context.kickoffAt,observedAt:context.observedAt,
    bookmaker:'Bet365',bet365Verified:true,marketFamily:'match_winner',selection:'away',bet365Odds:2.25,
    modelProbability:0.50,evidenceQuality:0.72,marketStability:0.70,riskPenalty:0.45,
    evidence:{historical:{sampleSize:20,recentSample:{homeMatches:10,awayMatches:10}},marketSpecific:{metric:'exact-market'},sporting:{form:'stable'},market:{bookmakers:8},statistical:{sampleSize:20}},committeeApproved:true,vetoes:[],...overrides
  };
}

test('ranks a stronger totals opportunity after comparing three governed families',()=>{
  const result=rankPrematchMarketCandidates([
    candidate(),
    candidate({marketFamily:'totals',selection:'over',line:2.5,bet365Odds:2.10,modelProbability:0.58,evidenceQuality:0.88,marketStability:0.82,riskPenalty:0.35}),
    candidate({marketFamily:'btts',selection:'yes',bet365Odds:2.05,modelProbability:0.52,evidenceQuality:0.75,marketStability:0.74,riskPenalty:0.42})
  ],context);
  assert.equal(result.ok,true);
  assert.equal(result.selected.marketFamily,'totals');
  assert.deepEqual(result.marketFamiliesCompared,['match_winner','totals','btts']);
  assert.equal(result.comparison.complete,true);
  assert.equal(result.safety.humanReviewRequired,true);
  assert.equal(result.safety.automaticPublication,false);
});

test('rejects unsupported or unverified markets instead of inventing probability or evidence',()=>{
  const result=rankPrematchMarketCandidates([
    candidate({marketFamily:'unsupported_market',modelProbability:null}),
    candidate({marketFamily:'cards',line:4.5,bet365Verified:false,bookmaker:'Other'}),
    candidate({marketFamily:'shots',line:8.5,evidence:{historical:{sampleSize:20},marketSpecific:true,sporting:true,market:true}})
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