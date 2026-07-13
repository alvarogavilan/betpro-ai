import test from 'node:test';
import assert from 'node:assert/strict';
import readinessService from '../../src/operations/readiness-service.js';

const { summarizeBlocked } = readinessService;

test('summarizes repeated blocked candidate reasons and identifies Bet365 source gap', () => {
  const result = summarizeBlocked({
    selectedProvider: 'the-odds-api',
    blocked: [
      { reasonCodes: ['REFERENCE_BOOKMAKER_ODD_MISSING','OUTSIDE_SAME_DAY_WINDOW'] },
      { blockedReasons: ['REFERENCE_BOOKMAKER_ODD_MISSING','MISSING_SPORTING_EVIDENCE'] },
      { blockers: ['REFERENCE_BOOKMAKER_ODD_MISSING'] }
    ]
  });

  assert.equal(result.blockedCandidates, 3);
  assert.equal(result.rootCause, 'BET365_REFERENCE_SOURCE_REQUIRED');
  assert.equal(result.providerCapability, 'CONSENSUS_ONLY_NO_BET365_REFERENCE');
  assert.deepEqual(result.reasons[0], { code:'REFERENCE_BOOKMAKER_ODD_MISSING', count:3 });
});

test('returns an empty safe summary when no candidates are blocked', () => {
  assert.deepEqual(summarizeBlocked({ selectedProvider:'api-football', blocked:[] }), {
    blockedCandidates:0,
    uniqueReasonCodes:0,
    rootCause:null,
    providerCapability:'UNKNOWN_OR_COMPATIBLE',
    reasons:[]
  });
});
