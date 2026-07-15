import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTeamDna,compareMatchDna } from '../../src/intelligence/match-dna-engine.js';

const features={
  tempo:0.8,pressingIntensity:0.7,transitionSpeed:0.85,widthUsage:0.75,setPieceThreat:0.6,
  cornerPressure:0.8,cardRisk:0.55,lateGoalTendency:0.7,leadProtection:0.65,comebackAbility:0.6,
  defensiveLineHeight:0.7,shotVolume:0.82,shotQuality:0.72,possessionControl:0.68,
  counterAttackThreat:0.78,fatigueResistance:0.66
};

function team(teamId,overrides={}){
  return {teamId,competitionId:'laliga',season:'2026',observedAt:'2026-07-16T12:00:00Z',sampleSize:20,sourceRef:`source:${teamId}`,provider:'certified-provider',features:{...features},...overrides};
}

test('rejects incomplete or statistically weak DNA',()=>{
  const result=normalizeTeamDna(team('home',{sampleSize:2,sourceRef:''}));
  assert.equal(result.valid,false);
  assert.ok(result.blockers.includes('INSUFFICIENT_MATCH_SAMPLE'));
  assert.ok(result.blockers.includes('SOURCE_REFERENCE_REQUIRED'));
});

test('builds explainable tactical evidence without approval power',()=>{
  const result=compareMatchDna({home:team('home'),away:team('away',{features:{...features,tempo:0.6,cornerPressure:0.5}})});
  assert.equal(result.ok,true);
  assert.equal(result.evidence.length,7);
  assert.equal(result.safety.canApprovePick,false);
  assert.equal(result.independence.tacticalEvidenceCannotApprove,true);
  assert.ok(result.strongestSignals.length===3);
});

test('fails closed across mismatched competition contexts',()=>{
  const result=compareMatchDna({home:team('home'),away:team('away',{competitionId:'premier-league'})});
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('COMPETITION_MISMATCH'));
});
