import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePlayerShotProp, buildPlayerPropViewModel } from '../../src/intelligence/player-prop-intelligence.js';

const freshBooks = [
  { bookmaker: 'Bet365', market: 'PLAYER_SHOTS', selection: 'OVER', line: 1.5, odds: 3.25, ageSeconds: 20 },
  { bookmaker: 'Pinnacle', market: 'PLAYER_SHOTS', selection: 'OVER', line: 1.5, odds: 3.10, ageSeconds: 25 },
  { bookmaker: 'Unibet', market: 'PLAYER_SHOTS', selection: 'OVER', line: 1.5, odds: 3.20, ageSeconds: 30 }
];

function base(overrides = {}) {
  return {
    market: 'PLAYER_SHOTS',
    selection: 'OVER',
    line: 1.5,
    recentCounts: [6, 3, 1, 2],
    expectedMinutes: 87.5,
    per90: 3.09,
    startingProbability: 0.9,
    bookmakers: freshBooks,
    historicalEvidenceComplete: true,
    sportingEvidenceComplete: true,
    marketEvidenceComplete: true,
    committeeApproved: true,
    humanReviewRequired: true,
    ...overrides
  };
}

test('raw 3/4-like hit rate is not treated as modeled probability', () => {
  const result = evaluatePlayerShotProp(base());
  assert.equal(result.recent.rawHitRate, 0.75);
  assert.notEqual(result.model.modeledProbability, result.recent.rawHitRate);
  assert.equal(result.model.rawHitRateIsPrediction, false);
});

test('expected minutes changes modeled probability', () => {
  const low = evaluatePlayerShotProp(base({ expectedMinutes: 45 }));
  const high = evaluatePlayerShotProp(base({ expectedMinutes: 90 }));
  assert.ok(high.model.modeledProbability > low.model.modeledProbability);
});

test('larger sample reduces shrinkage toward prior', () => {
  const small = evaluatePlayerShotProp(base({ recentCounts: [2, 2, 2, 0] }));
  const large = evaluatePlayerShotProp(base({ recentCounts: [...Array(15).fill(2), ...Array(5).fill(0)] }));
  assert.ok(Math.abs(large.model.shrunkHitProbability - 0.75) < Math.abs(small.model.shrunkHitProbability - 0.75));
});

test('missing Bet365 blocks recommendation', () => {
  const result = evaluatePlayerShotProp(base({ bookmakers: freshBooks.filter((row) => row.bookmaker !== 'Bet365') }));
  assert.equal(result.recommendationEligible, false);
  assert.ok(result.blockers.includes('BET365_EXACT_FRESH_QUOTE_REQUIRED'));
});

test('fewer than three exact fresh bookmakers blocks recommendation', () => {
  const result = evaluatePlayerShotProp(base({ bookmakers: freshBooks.slice(0, 2) }));
  assert.ok(result.blockers.includes('MIN_THREE_EXACT_FRESH_BOOKMAKERS_REQUIRED'));
});

test('stale quote is rejected', () => {
  const bookmakers = freshBooks.map((row, index) => index === 0 ? { ...row, ageSeconds: 901 } : row);
  const result = evaluatePlayerShotProp(base({ bookmakers }));
  assert.ok(result.blockers.includes('BET365_EXACT_FRESH_QUOTE_REQUIRED'));
  assert.ok(result.blockers.includes('STALE_OR_UNTIMED_QUOTE_PRESENT'));
});

test('market/selection/line mismatch is blocked', () => {
  const bookmakers = freshBooks.map((row) => ({ ...row, line: 2.5 }));
  const result = evaluatePlayerShotProp(base({ bookmakers }));
  assert.ok(result.blockers.includes('EXACT_MARKET_SELECTION_LINE_IDENTITY_REQUIRED'));
});

test('positive-looking price cannot bypass evidence, committee or review invariants', () => {
  const result = evaluatePlayerShotProp(base({
    historicalEvidenceComplete: false,
    sportingEvidenceComplete: false,
    marketEvidenceComplete: false,
    committeeApproved: false,
    humanReviewRequired: false
  }));
  assert.equal(result.recommendationEligible, false);
  assert.ok(result.blockers.includes('HISTORICAL_EVIDENCE_REQUIRED'));
  assert.ok(result.blockers.includes('SPORTING_EVIDENCE_REQUIRED'));
  assert.ok(result.blockers.includes('MARKET_EVIDENCE_REQUIRED'));
  assert.ok(result.blockers.includes('COMMITTEE_APPROVAL_REQUIRED'));
  assert.ok(result.blockers.includes('HUMAN_REVIEW_INVARIANT_REQUIRED'));
});

test('view model separates raw hit rate from modeled probability and exposes line ladder', () => {
  const view = buildPlayerPropViewModel(base({
    displayName: 'Example Player',
    lineLadder: [
      { line: 0.5, bet365Odds: 1.5, ageSeconds: 15 },
      { line: 1.5, bet365Odds: 3.25, ageSeconds: 15 },
      { line: 2.5, bet365Odds: 8, ageSeconds: 15 },
      { line: 3.5, bet365Odds: 21, ageSeconds: 15 }
    ]
  }));
  assert.equal(view.summary.rawHitRateLabel, 'RAW_HIT_RATE_NOT_MODEL_PROBABILITY');
  assert.notEqual(view.summary.rawHitRate, view.summary.modeledProbability);
  assert.equal(view.lines.length, 4);
});
