import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildKnowledgeWatchDigest,
  knowledgeDistributionPlan,
  registerKnowledgeSource,
  validateKnowledgeSource
} from '../../src/research/knowledge-registry.js';

function validSource(overrides = {}) {
  return {
    id: 'paper-calibration-001',
    title: 'Calibration in probabilistic forecasting',
    authors: ['Research Team'],
    year: 2025,
    type: 'paper',
    language: 'en',
    licenseStatus: 'OPEN_ACCESS',
    state: 'VALIDATED',
    discoveredAt: '2026-07-16T00:00:00.000Z',
    reviewDueAt: '2026-10-16T00:00:00.000Z',
    domains: ['probability', 'calibration'],
    references: ['https://example.test/paper'],
    originalSummary: 'Original internal summary of the validated method.',
    hypotheses: ['Calibration monitoring improves probability reliability.'],
    requiredData: ['predicted_probability', 'outcome'],
    validationPlan: ['Run an out-of-sample reliability test.'],
    validationEvidence: ['experiment:calibration-001'],
    targetDepartments: ['Performance & Calibration', 'Committee & Risk'],
    integrationRefs: [],
    ...overrides
  };
}

test('validated knowledge requires traceable summary, hypothesis and evidence', () => {
  const result = validateKnowledgeSource(validSource({
    originalSummary: '',
    hypotheses: [],
    validationEvidence: []
  }));

  assert.equal(result.ok, false);
  assert.deepEqual(result.errors, [
    'ORIGINAL_SUMMARY_REQUIRED',
    'HYPOTHESIS_REQUIRED',
    'VALIDATION_EVIDENCE_REQUIRED'
  ]);
});

test('unknown licensing blocks validated adoption', () => {
  const result = validateKnowledgeSource(validSource({ licenseStatus: 'UNKNOWN' }));
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes('LICENSE_MUST_BE_RESOLVED'));
});

test('registry rejects duplicate source ids', () => {
  const first = registerKnowledgeSource([], validSource());
  assert.equal(first.ok, true);
  const duplicate = registerKnowledgeSource(first.registry, validSource());
  assert.equal(duplicate.ok, false);
  assert.deepEqual(duplicate.errors, ['SOURCE_ID_DUPLICATE']);
});

test('only validated or integrated knowledge is distributed', () => {
  const blocked = knowledgeDistributionPlan(validSource({ state: 'IN_REVIEW', validationEvidence: [] }));
  assert.equal(blocked.distributable, false);
  assert.ok(blocked.blockers.includes('SOURCE_NOT_VALIDATED'));

  const approved = knowledgeDistributionPlan(validSource());
  assert.equal(approved.distributable, true);
  assert.equal(approved.deliveries.length, 2);
  assert.equal(approved.deliveries[0].sourceId, 'paper-calibration-001');
});

test('knowledge watch digest exposes pending and overdue work', () => {
  const registry = [
    validSource({ id: 'pending-1', state: 'IN_REVIEW', validationEvidence: [], reviewDueAt: '2026-07-01T00:00:00.000Z' }),
    validSource({ id: 'validated-1' }),
    validSource({ id: 'integrated-1', state: 'INTEGRATED', integrationRefs: ['src/models/calibration.js'] })
  ];

  const digest = buildKnowledgeWatchDigest(registry, new Date('2026-07-16T00:00:00.000Z'));
  assert.deepEqual(digest.pendingReview, ['pending-1']);
  assert.deepEqual(digest.overdueReview, ['pending-1']);
  assert.deepEqual(digest.validated, ['validated-1']);
  assert.deepEqual(digest.integrated, ['integrated-1']);
});
