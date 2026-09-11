import test from 'node:test';
import assert from 'node:assert/strict';
import {eligibleBaseCandidate} from '../../src/intelligence/rapid-sports-opportunity-orchestrator.js';

const base={sport:'table_tennis',home:{name:'Player A'},away:{name:'Player B'},evidence:{evidenceReady:true}};

test('admits TT derived total points with Over/Under selection',()=>{
  assert.equal(eligibleBaseCandidate({...base,marketKind:'TOTAL_POINTS',selection:'Over',evidence:{...base.evidence,scope:'TT_FAMILY_PARTICIPANTS_DERIVATIVE',marketKind:'TOTAL_POINTS'}}),true);
  assert.equal(eligibleBaseCandidate({...base,marketKind:'TOTAL_POINTS',selection:'Under 74.5',evidence:{...base.evidence,scope:'COMPETITION_PARTICIPANTS_DERIVATIVE',marketKind:'TOTAL_POINTS'}}),true);
});

test('admits TT derived set handicap only with exact participant selection',()=>{
  assert.equal(eligibleBaseCandidate({...base,marketKind:'SET_HANDICAP',selection:'Player A',evidence:{...base.evidence,scope:'TT_FAMILY_PARTICIPANTS_DERIVATIVE',marketKind:'SET_HANDICAP'}}),true);
  assert.equal(eligibleBaseCandidate({...base,marketKind:'SET_HANDICAP',selection:'Unknown Player',evidence:{...base.evidence,scope:'TT_FAMILY_PARTICIPANTS_DERIVATIVE',marketKind:'SET_HANDICAP'}}),false);
});

test('rejects legacy/unvalidated scopes and TT moneyline',()=>{
  assert.equal(eligibleBaseCandidate({...base,marketKind:'TOTAL_POINTS',selection:'Over',evidence:{...base.evidence,scope:'COMPETITION_PLAYER',marketKind:'TOTAL_POINTS'}}),false);
  assert.equal(eligibleBaseCandidate({...base,marketKind:'MONEYLINE',selection:'Player A',evidence:{...base.evidence,scope:'COMPETITION_PARTICIPANTS_DERIVATIVE',marketKind:'MONEYLINE'}}),false);
});

test('does not change esports admission',()=>{
  assert.equal(eligibleBaseCandidate({sport:'esports',marketKind:'TOTAL_MAPS',selection:'Over',evidence:{scope:'COMPETITION_DERIVATIVE'}}),true);
});
