import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnoseFirstPickWatch } from '../../src/operations/first-pick-watch-diagnostics.js';

test('reports readiness blockers first', () => {
  const result = diagnoseFirstPickWatch({ readiness: { ready: false, blockers: ['PROVIDER_NOT_READY'] } });
  assert.equal(result.ready, false);
  assert.equal(result.stage, 'READINESS');
  assert.equal(result.blocker, 'PROVIDER_NOT_READY');
});

test('reports missing Bet365 verified candidates', () => {
  const result = diagnoseFirstPickWatch({ readiness: { ready: true, blockers: [] }, scan: { verifiedCandidates: [] } });
  assert.equal(result.stage, 'BET365_RADAR');
  assert.equal(result.blocker, 'NO_BET365_VERIFIED_CANDIDATE');
});

test('surfaces contextual evidence blockers', () => {
  const result = diagnoseFirstPickWatch({
    readiness: { ready: true, blockers: [] },
    scan: { verifiedCandidates: [{ fixtureId: '1' }] },
    proposal: { ok: false, blockers: ['MISSING_HISTORICAL_EVIDENCE'] }
  });
  assert.equal(result.stage, 'CONTEXTUAL_PROPOSAL');
  assert.equal(result.blocker, 'MISSING_HISTORICAL_EVIDENCE');
});

test('reports shadow persistence failures', () => {
  const result = diagnoseFirstPickWatch({
    readiness: { ready: true, blockers: [] },
    scan: { verifiedCandidates: [{ fixtureId: '1' }] },
    proposal: { ok: true, proposal: { status: 'PENDING_HUMAN_REVIEW' } },
    ledger: { ok: false, error: 'KV_WRITE_FAILED' }
  });
  assert.equal(result.stage, 'SHADOW_LEDGER');
  assert.equal(result.blocker, 'KV_WRITE_FAILED');
});

test('marks a persisted candidate ready for human review', () => {
  const result = diagnoseFirstPickWatch({
    readiness: { ready: true, blockers: [] },
    scan: { verifiedCandidates: [{ fixtureId: '1' }] },
    proposal: { ok: true, proposal: { status: 'PENDING_HUMAN_REVIEW' } },
    ledger: { ok: true, state: 'SHADOW_PENDING_HUMAN_REVIEW' }
  });
  assert.equal(result.ready, true);
  assert.equal(result.stage, 'READY_FOR_HUMAN_REVIEW');
  assert.equal(result.blocker, null);
});
