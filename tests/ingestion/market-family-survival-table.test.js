const test = require('node:test');
const assert = require('node:assert/strict');
const { marketFamilySurvivalTable } = require('../../src/ingestion/feed-pipeline');

// OBJETIVO 5 / FASE 6: the survival table must reflect exactly what this scan's own
// rejected/accepted/picks arrays contain -- real per-family counts through each real
// pipeline stage, never estimated or backfilled for a family that had no real data.
function rejectedEntry(reason, item) { return { reason, item }; }

test('reports real per-family requested/normalized/eligible counts, never fabricated', () => {
  const rejected = [
    rejectedEntry('insufficient_bookmakers', { family: 'total_goals', line: 2.5 }),
    rejectedEntry('insufficient_bookmakers', { family: 'total_goals', line: 2.5 }),
    rejectedEntry('non_bet365_line_skipped', { family: 'total_goals', line: 2.25 }),
    rejectedEntry('missing_required_fields', { event: {}, quote: {} })
  ];
  const accepted = [
    { family: 'match_winner', consensusTrace: { validBookmakers: 3 }, bet365Reference: { bookmaker: 'Bet365', decimalOdd: 3.7, quoteTimestamp: new Date(Date.now() - 120_000).toISOString() }, radarState: 'ANALYZE', ruleStatus: 'PASSED' },
    { family: 'btts', consensusTrace: { validBookmakers: 2 }, radarState: 'BLOCKED', ruleStatus: 'BLOCKED' }
  ];
  const picks = [{ market: { family: 'match_winner' } }];
  const table = marketFamilySurvivalTable({ rejected, accepted, picks });
  const byFamily = Object.fromEntries(table.map(row => [row.family, row]));

  assert.equal(byFamily.total_goals.requested, 3);
  assert.equal(byFamily.total_goals.normalized, 0, 'none of the total_goals quotes made it past consensus in this scan');
  assert.equal(byFamily.total_goals.rejectionReasons.insufficient_bookmakers, 2);
  assert.equal(byFamily.total_goals.rejectionReasons.non_bet365_line_skipped, 1);

  assert.equal(byFamily.match_winner.requested, 1);
  assert.equal(byFamily.match_winner.normalized, 1);
  assert.equal(byFamily.match_winner.threeOrMoreBookmakers, 1);
  assert.equal(byFamily.match_winner.bet365Verified, 1);
  assert.equal(byFamily.match_winner.positiveValue, 1);
  assert.equal(byFamily.match_winner.committeeApproved, 1);
  assert.equal(byFamily.match_winner.eligibleForReview, 1);

  // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): this field checks
  // validBookmakers>=MIN_VALID_BOOKMAKERS, which is now 1 (not a literal >=3 bar) -- 2 valid
  // bookmakers clears that real threshold, even though this candidate is still correctly BLOCKED
  // for an unrelated reason (no positive value / no committee approval).
  assert.equal(byFamily.btts.requested, 1);
  assert.equal(byFamily.btts.normalized, 1);
  assert.equal(byFamily.btts.threeOrMoreBookmakers, 1, '2 valid bookmakers clears MIN_VALID_BOOKMAKERS=1 under Bet365-only');
  assert.equal(byFamily.btts.positiveValue, 0);
  assert.equal(byFamily.btts.committeeApproved, 0);

  // A rejection whose market identity could never be determined (malformed payload) is
  // honestly bucketed as unclassified, never guessed into a real family.
  assert.equal(byFamily.sin_identidad_de_mercado_determinable.requested, 1);
});

test('an empty scan produces an empty table, never a fabricated family row', () => {
  assert.deepEqual(marketFamilySurvivalTable({ rejected: [], accepted: [], picks: [] }), []);
});
