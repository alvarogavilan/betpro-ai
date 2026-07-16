import test from 'node:test';
import assert from 'node:assert/strict';
import { buildShadowLedgerRequest } from '../../scripts/first-pick-watch-normalize.mjs';

function canonicalPick() {
  return {
    id: 'pick-1',
    eventId: 'fixture-123',
    fixture: { home: 'Home FC', away: 'Away FC' },
    market: { name: 'total_goals_over_2_5', selection: 'Más de 2.5 goles' },
    odds: {
      referenceBookmaker: 'Bet365',
      referenceBookmakerOdd: 1.91,
      referenceBookmakerVerified: true
    },
    dossier: {
      eventId: 'fixture-123',
      homeTeam: 'Home FC',
      awayTeam: 'Away FC',
      market: 'total_goals_over_2_5',
      selection: 'over',
      evidence: {
        historical: { sampleSize: 8 },
        sporting: { homeForm: { matches: 5 }, awayForm: { matches: 5 } },
        market: { market: 'total_goals_over_2_5', selection: 'over', bet365Reference: { decimalOdd: 1.91 } }
      },
      committee: {
        approved: true,
        thesis: 'La selección over está respaldada por forma, ritmo y producción ofensiva reciente.',
        risks: ['La eficacia rematadora puede caer durante el partido.'],
        vetoes: [],
        missingEvidence: []
      }
    }
  };
}

test('maps canonical bestPick into a safe Shadow Ledger request', () => {
  const result = buildShadowLedgerRequest({ ready: true, blockers: [], bestPick: canonicalPick() }, '2026-07-16T02:00:00.000Z');
  assert.equal(result.ready, true);
  assert.equal(result.request.proposal.status, 'PENDING_HUMAN_REVIEW');
  assert.equal(result.request.proposal.candidate.fixtureId, 'fixture-123');
  assert.equal(result.request.proposal.candidate.market, 'total_goals_over_2_5');
  assert.equal(result.request.proposal.candidate.selection, 'over');
  assert.equal(result.request.proposal.candidate.bet365Verified, true);
  assert.equal(result.request.proposal.committee.approved, true);
  assert.equal(result.request.humanReviewApproved, false);
  assert.equal(result.request.proposal.externalEffectsExecuted, false);
  assert.match(result.request.evidenceHash, /^sha256:[a-f0-9]{64}$/);
});

test('blocks a canonical pick without committee approval', () => {
  const pick = canonicalPick();
  pick.dossier.committee.approved = false;
  const result = buildShadowLedgerRequest({ ready: true, blockers: [], bestPick: pick });
  assert.equal(result.ready, false);
  assert.equal(result.diagnostic.stage, 'CANONICAL_PICK_NORMALIZATION');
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
