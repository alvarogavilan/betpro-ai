import test from 'node:test';
import assert from 'node:assert/strict';
import { selectXDraftsForHumanReview } from '../../src/marketing/x-draft-selector.js';

test('ranks eligible X drafts while keeping manual review mandatory', () => {
  const result = selectXDraftsForHumanReview([
    { id: 'x-1', content: 'Análisis con datos, contexto y revisión humana.', sourcePackId: 'pack-1', campaignObjective: 'growth', evidenceStrength: 0.7 },
    { id: 'x-2', content: 'BetPro AI descarta más señales de las que acepta para proteger la calidad.', sourcePackId: 'pack-2', campaignObjective: 'trust', evidenceStrength: 0.9 }
  ], 1, '2026-07-16T06:45:00.000Z');

  assert.equal(result.ok, true);
  assert.equal(result.selected.length, 1);
  assert.equal(result.selected[0].id, 'x-2');
  assert.equal(result.selected[0].state, 'PENDING_HUMAN_REVIEW');
  assert.equal(result.selected[0].humanReviewApproved, false);
  assert.equal(result.selected[0].externalEffectsExecuted, false);
  assert.equal(result.safety.xAutomaticPublishing, false);
});

test('blocks untraceable, weak or oversized drafts', () => {
  const result = selectXDraftsForHumanReview([
    { content: 'x'.repeat(281), campaignObjective: '', evidenceStrength: 0.2 }
  ]);

  assert.equal(result.ok, false);
  assert.ok(result.blocked[0].blockers.includes('X_CHARACTER_LIMIT_EXCEEDED'));
  assert.ok(result.blocked[0].blockers.includes('SOURCE_PACK_REQUIRED'));
  assert.ok(result.blocked[0].blockers.includes('CAMPAIGN_OBJECTIVE_REQUIRED'));
  assert.ok(result.blocked[0].blockers.includes('EVIDENCE_STRENGTH_TOO_LOW'));
});

test('blocks every automatic publishing request', () => {
  const result = selectXDraftsForHumanReview([
    { content: 'Borrador trazable.', sourcePackId: 'pack-3', campaignObjective: 'growth', evidenceStrength: 0.8, autoPublish: true }
  ]);

  assert.equal(result.ok, false);
  assert.ok(result.blocked[0].blockers.includes('X_AUTOMATIC_PUBLISHING_DISABLED'));
});
