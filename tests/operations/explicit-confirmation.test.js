import test from 'node:test';
import assert from 'node:assert/strict';
import readinessService from '../../src/operations/readiness-service.js';

const { explicitConfirmation } = readinessService;

test('accepts only explicit remote confirmation values', () => {
  assert.equal(explicitConfirmation(true), true);
  assert.equal(explicitConfirmation('true'), true);
  assert.equal(explicitConfirmation(' TRUE '), true);
  assert.equal(explicitConfirmation(1), true);

  assert.equal(explicitConfirmation(false), false);
  assert.equal(explicitConfirmation('false'), false);
  assert.equal(explicitConfirmation('yes'), false);
  assert.equal(explicitConfirmation(0), false);
  assert.equal(explicitConfirmation(undefined), false);
  assert.equal(explicitConfirmation(null), false);
});