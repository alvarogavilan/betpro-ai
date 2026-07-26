import assert from 'node:assert/strict';
import test from 'node:test';
import { validateSummary } from '../scripts/validate-public-production-status-summary.mjs';

test('validation passes only when there are no recorded reasons', () => {
  assert.deepEqual(validateSummary({ validation: { reasons: [] } }), { ok: true, reasons: [] });
  assert.deepEqual(validateSummary({}), { ok: true, reasons: [] });
});

test('validation fails when the observability schema or pick-status readability is missing', () => {
  const missingSchema = validateSummary({ validation: { reasons: ['OBSERVABILITY_SCHEMA_VERSION_MISSING'] } });
  assert.equal(missingSchema.ok, false);
  assert.deepEqual(missingSchema.reasons, ['OBSERVABILITY_SCHEMA_VERSION_MISSING']);

  const unreadable = validateSummary({ validation: { reasons: ['PICK_STATUS_UNREADABLE'] } });
  assert.equal(unreadable.ok, false);
});
