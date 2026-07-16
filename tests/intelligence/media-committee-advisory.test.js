import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMediaCommitteeAdvisory } from '../../src/intelligence/media-committee-advisory.js';

function brief(overrides = {}) {
  return {
    ok: true,
    fixtureId: 'fixture-1',
    facts: [{ id: 'fact-1' }],
    reports: [],
    highImpact: [{ evidence: { claimType: 'INJURY', subjectId: 'player-1' } }],
    requiresCommitteeExplanation: true,
    safety: {
      canApprovePick: false,
      humanReviewRequired: true
    },
    ...overrides
  };
}

test('requires explicit explanation for high-impact verified media facts', () => {
  const result = buildMediaCommitteeAdvisory({ mediaBrief: brief(), committeeExplanation: 'Too short' });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('HIGH_IMPACT_MEDIA_EXPLANATION_REQUIRED'));
});

test('accepts a documented reassessment without gaining approval power', () => {
  const result = buildMediaCommitteeAdvisory({
    mediaBrief: brief(),
    committeeExplanation: 'The confirmed absence reduces attacking depth and the original goal-market thesis has been recalculated before human review.'
  });
  assert.equal(result.ok, true);
  assert.equal(result.decisionEffect.mayApprove, false);
  assert.equal(result.safety.canApprovePick, false);
  assert.equal(result.safety.humanReviewRequired, true);
});

test('fails closed when advisory independence is weakened', () => {
  const result = buildMediaCommitteeAdvisory({
    mediaBrief: brief({ safety: { canApprovePick: true, humanReviewRequired: true } }),
    committeeExplanation: 'The committee reviewed the evidence and documented a complete reassessment of the original sporting thesis.'
  });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('MEDIA_INDEPENDENCE_VIOLATION'));
});
