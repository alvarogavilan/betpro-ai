import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShadowLedgerRequest } from '../../scripts/first-pick-watch-normalize.mjs';

const NOW = '2026-07-16T02:00:00.000Z';
const KICKOFF = '2026-07-16T18:00:00.000Z';

function evidence() {
  return {
    historical: { sampleSize: 20, recentSample: { homeMatches: 10, awayMatches: 10 } },
    sporting: { homeForm: { matches: 10 }, awayForm: { matches: 10 } },
    market: { bookmakers: 5, referenceBookmaker: 'Bet365' },
    marketSpecific: { source: 'governed-test-evidence' }
  };
}

function candidate(overrides = {}) {
  const committee = {
    approved: true,
    thesis: 'La selección está respaldada por forma, ritmo y producción ofensiva reciente.',
    risks: ['La eficacia rematadora puede caer durante el partido.'],
    vetoes: [],
    missingEvidence: []
  };
  return {
    id: 'pick-1',
    eventId: 'fixture-123',
    fixtureId: 'fixture-123',
    homeTeam: 'Home FC',
    awayTeam: 'Away FC',
    fixture: { home: 'Home FC', away: 'Away FC', kickoff: KICKOFF },
    kickoffAt: KICKOFF,
    observedAt: NOW,
    marketFamily: 'totals',
    market: 'totals',
    selection: 'over',
    line: 2.5,
    bet365Odds: 1.91,
    modelProbability: 0.59,
    bet365Verified: true,
    live: false,
    evidence: evidence(),
    historicalContext: evidence().historical,
    sportingAnalysis: evidence().sporting,
    marketAnalysis: evidence().market,
    sportsThesis: committee.thesis,
    committee,
    ...overrides
  };
}

function readiness(primary = candidate()) {
  return {
    ready: true,
    blockers: [],
    bestPick: primary,
    prematchMarketCandidates: [
      candidate({ marketFamily: 'match_winner', market: 'match_winner', selection: 'home', line: null, bet365Odds: 2.2, modelProbability: 0.49 }),
      primary,
      candidate({ marketFamily: 'both_teams_to_score', market: 'both_teams_to_score', selection: 'yes', line: null, bet365Odds: 1.95, modelProbability: 0.55 })
    ]
  };
}

test('maps the best governed multimarket candidate into a safe Shadow Ledger request', () => {
  const result = buildShadowLedgerRequest(readiness(), NOW);
  assert.equal(result.ready, true);
  assert.equal(result.request.proposal.status, 'PENDING_HUMAN_REVIEW');
  assert.equal(result.request.proposal.candidate.fixtureId, 'fixture-123');
  assert.equal(result.request.proposal.candidate.market, 'totals');
  assert.equal(result.request.proposal.candidate.selection, 'over');
  assert.equal(result.request.proposal.candidate.bet365Verified, true);
  assert.equal(result.request.proposal.committee.approved, true);
  assert.equal(result.request.humanReviewApproved, false);
  assert.equal(result.request.proposal.externalEffectsExecuted, false);
  assert.equal(result.prematchMultimarketSelection.marketFamiliesCompared.length, 3);
  assert.match(result.request.evidenceHash, /^sha256:[a-f0-9]{64}$/);
});

test('blocks the governed market universe without committee approval', () => {
  const rejectedCommittee = { ...candidate().committee, approved: false };
  const primary = candidate({ committee: rejectedCommittee });
  const input = readiness(primary);
  input.prematchMarketCandidates = input.prematchMarketCandidates.map(item => ({ ...item, committee: rejectedCommittee }));
  const result = buildShadowLedgerRequest(input, NOW);
  assert.equal(result.ready, false);
  assert.equal(result.diagnostic.stage, 'CONTEXTUAL_PROPOSAL');
  assert.ok(result.diagnostic.blockers.includes('COMMITTEE_APPROVAL_REQUIRED'));
});

test('preserves upstream readiness blockers and diagnostics', () => {
  const result = buildShadowLedgerRequest({
    ready: false,
    blockers: ['NO_VALID_OPPORTUNITIES'],
    bestPick: null,
    normalization: { consensus: { bet365Reference: { joined: 0 }, intelligenceEvidence: { joined: 0 } } }
  });
  assert.equal(result.ready, false);
  assert.deepEqual(result.diagnostic.blockers, ['NO_VALID_OPPORTUNITIES']);
  assert.deepEqual(result.diagnostic.bet365Reference, { joined: 0 });
  assert.deepEqual(result.diagnostic.intelligenceEvidence, { joined: 0 });
});
