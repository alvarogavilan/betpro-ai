import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShadowLedgerRequest } from '../../scripts/first-pick-watch-normalize.mjs';

const evidence={
  historical:{sampleSize:20,recentSample:{homeMatches:10,awayMatches:10}},
  sporting:{homeForm:{matches:10},awayForm:{matches:10}},
  market:{bookmakers:8},
  marketSpecific:{metric:'market-specific'}
};
const committee={approved:true,thesis:'La selección está respaldada por forma, ritmo y producción ofensiva reciente.',risks:['La eficacia rematadora puede caer durante el partido.'],vetoes:[]};

function canonicalPick() {
  return {
    id:'pick-1',eventId:'fixture-123',fixture:{home:'Home FC',away:'Away FC',kickoff:'2026-07-16T12:00:00.000Z'},
    marketFamily:'totals',market:'totals',selection:'over',line:2.5,bet365Odds:2.02,modelProbability:0.58,
    observedAt:'2026-07-16T02:00:00.000Z',live:false,bet365Verified:true,evidence,committee,
    sportsThesis:committee.thesis,historicalContext:evidence.historical,sportingAnalysis:evidence.sporting,marketAnalysis:evidence.market
  };
}

function marketUniverse(pick){
  return [
    {...pick,id:'pick-h2h',marketFamily:'match_winner',market:'match_winner',selection:'home',line:null,bet365Odds:2.05,modelProbability:0.56},
    pick,
    {...pick,id:'pick-btts',marketFamily:'btts',market:'btts',selection:'yes',line:null,bet365Odds:1.95,modelProbability:0.57}
  ];
}

test('maps canonical multimarket bestPick into a safe Shadow Ledger request', () => {
  const pick=canonicalPick();
  const result=buildShadowLedgerRequest({ready:true,blockers:[],bestPick:pick,prematchMarketCandidates:marketUniverse(pick)},'2026-07-16T02:00:00.000Z');
  assert.equal(result.ready,true);
  assert.equal(result.request.proposal.status,'PENDING_HUMAN_REVIEW');
  assert.equal(result.request.proposal.candidate.fixtureId,'fixture-123');
  assert.equal(result.request.proposal.candidate.market,'totals');
  assert.equal(result.request.proposal.candidate.selection,'over');
  assert.equal(result.request.proposal.candidate.bet365Verified,true);
  assert.equal(result.request.proposal.committee.approved,true);
  assert.equal(result.request.humanReviewApproved,false);
  assert.equal(result.request.proposal.externalEffectsExecuted,false);
  assert.match(result.request.evidenceHash,/^sha256:[a-f0-9]{64}$/);
});

test('blocks a canonical market universe without committee approval', () => {
  const pick={...canonicalPick(),committee:{...committee,approved:false}};
  const result=buildShadowLedgerRequest({ready:true,blockers:[],bestPick:pick,prematchMarketCandidates:marketUniverse(pick)},'2026-07-16T02:00:00.000Z');
  assert.equal(result.ready,false);
  assert.equal(result.diagnostic.stage,'CONTEXTUAL_PROPOSAL');
  assert.ok(result.diagnostic.blockers.includes('COMMITTEE_APPROVAL_REQUIRED'));
});

test('preserves upstream readiness blockers and diagnostics', () => {
  const result=buildShadowLedgerRequest({ready:false,blockers:['NO_VALID_OPPORTUNITIES'],bestPick:null,normalization:{consensus:{bet365Reference:{joined:0},intelligenceEvidence:{joined:0}}}});
  assert.equal(result.ready,false);
  assert.deepEqual(result.diagnostic.blockers,['NO_VALID_OPPORTUNITIES']);
  assert.deepEqual(result.diagnostic.bet365Reference,{joined:0});
  assert.deepEqual(result.diagnostic.intelligenceEvidence,{joined:0});
});
