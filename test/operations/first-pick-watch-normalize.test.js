import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShadowLedgerRequest } from '../../scripts/first-pick-watch-normalize.mjs';

const OBSERVED_AT='2026-07-16T02:00:00.000Z';

function canonicalPick() {
  return {
    id:'pick-1',
    eventId:'fixture-123',
    fixture:{home:'Home FC',away:'Away FC',kickoff:'2026-07-16T12:00:00.000Z'},
    market:{name:'total_goals_over_2_5',selection:'over',line:2.5},
    modelProbability:0.58,
    odds:{referenceBookmaker:'Bet365',referenceBookmakerOdd:1.91,referenceBookmakerVerified:true},
    dossier:{
      eventId:'fixture-123',homeTeam:'Home FC',awayTeam:'Away FC',market:'total_goals_over_2_5',selection:'over',
      evidence:{
        historical:{sampleSize:20,recentSample:{homeMatches:10,awayMatches:10}},
        sporting:{homeForm:{matches:10},awayForm:{matches:10}},
        market:{market:'total_goals_over_2_5',selection:'over',bet365Reference:{decimalOdd:1.91}},
        marketSpecific:{line:2.5,metric:'goals-distribution'}
      },
      committee:{approved:true,thesis:'La selección over está respaldada por forma, ritmo y producción ofensiva reciente.',risks:['La eficacia rematadora puede caer durante el partido.'],vetoes:[],missingEvidence:[]}
    }
  };
}

function governedCandidates(pick=canonicalPick()){
  const shared={...pick,marketFamily:'total_goals_over_2_5',market:'total_goals_over_2_5',selection:'over',line:2.5,bet365Odds:1.91,modelProbability:0.58,kickoffAt:'2026-07-16T12:00:00.000Z',observedAt:OBSERVED_AT,bet365Verified:true,committee:pick.dossier.committee,evidence:pick.dossier.evidence};
  return [
    shared,
    {...shared,marketFamily:'match_winner',market:'match_winner',selection:'home',line:undefined,bet365Odds:2.2,modelProbability:0.49,evidence:{...shared.evidence,marketSpecific:{metric:'result-model'}}},
    {...shared,marketFamily:'btts',market:'btts',selection:'yes',line:undefined,bet365Odds:2.05,modelProbability:0.52,evidence:{...shared.evidence,marketSpecific:{metric:'both-score-model'}}}
  ];
}

test('maps a governed three-market universe into a safe Shadow Ledger request',()=>{
  const pick=canonicalPick();
  const result=buildShadowLedgerRequest({ready:true,blockers:[],bestPick:pick,prematchMarketCandidates:governedCandidates(pick)},OBSERVED_AT);
  assert.equal(result.ready,true);
  assert.equal(result.prematchMultimarketSelection.comparison.complete,true);
  assert.equal(result.request.proposal.status,'PENDING_HUMAN_REVIEW');
  assert.equal(result.request.proposal.candidate.fixtureId,'fixture-123');
  assert.equal(result.request.proposal.candidate.bet365Verified,true);
  assert.equal(result.request.proposal.committee.approved,true);
  assert.equal(result.request.humanReviewApproved,false);
  assert.equal(result.request.proposal.externalEffectsExecuted,false);
  assert.match(result.request.evidenceHash,/^sha256:[a-f0-9]{64}$/);
});

test('blocks the governed universe when committee approval is absent',()=>{
  const pick=canonicalPick();
  pick.dossier.committee.approved=false;
  const candidates=governedCandidates(pick).map(candidate=>({...candidate,committee:pick.dossier.committee}));
  const result=buildShadowLedgerRequest({ready:true,blockers:[],bestPick:pick,prematchMarketCandidates:candidates},OBSERVED_AT);
  assert.equal(result.ready,false);
  assert.equal(result.diagnostic.stage,'CONTEXTUAL_PROPOSAL');
  assert.ok(result.diagnostic.blockers.includes('COMMITTEE_APPROVAL_REQUIRED'));
});

test('legacy single bestPick fails closed before canonical normalization',()=>{
  const result=buildShadowLedgerRequest({ready:true,blockers:[],bestPick:canonicalPick()},OBSERVED_AT);
  assert.equal(result.ready,false);
  assert.equal(result.diagnostic.stage,'CONTEXTUAL_PROPOSAL');
  assert.ok(result.diagnostic.blockers.includes('PREMATCH_MARKET_COMPARISON_REQUIRED'));
});

test('preserves upstream readiness blockers and diagnostics',()=>{
  const result=buildShadowLedgerRequest({ready:false,blockers:['NO_VALID_OPPORTUNITIES'],bestPick:null,normalization:{consensus:{bet365Reference:{joined:0},intelligenceEvidence:{joined:0}}}});
  assert.equal(result.ready,false);
  assert.deepEqual(result.diagnostic.blockers,['NO_VALID_OPPORTUNITIES']);
  assert.deepEqual(result.diagnostic.bet365Reference,{joined:0});
  assert.deepEqual(result.diagnostic.intelligenceEvidence,{joined:0});
});