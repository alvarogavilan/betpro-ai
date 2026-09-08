const test = require('node:test');
const assert = require('node:assert/strict');
const { finiteLine, canonicalMarketLine, autoEligibleMarketQuote } = require('../../src/ingestion/prematch-market-taxonomy.js');

test('finiteLine treats a genuinely missing line (null/undefined/empty) as null, never as the numeric value 0', () => {
  // Number(null)===0 and Number.isFinite(0)===true -- a naive `Number(value)` implementation
  // silently turns "no real line was ever reported" into a fabricated line of 0.0, which is a
  // real, valid-looking line value, not an absence signal. Confirmed real bug, fixed here.
  assert.equal(finiteLine(null), null);
  assert.equal(finiteLine(undefined), null);
  assert.equal(finiteLine(''), null);
  assert.equal(finiteLine('not a number'), null);
  assert.equal(finiteLine(0), 0);
  assert.equal(finiteLine('2.5'), 2.5);
  assert.equal(finiteLine(22.5), 22.5);
});

test('a line-required family with a null raw line correctly fails auto-eligibility instead of silently resolving to line 0', () => {
  const withNullLine = autoEligibleMarketQuote({ family: 'total_goals', period: 'full_match', line: null, selection: 'over' });
  assert.equal(withNullLine, false);
  const withRealLine = autoEligibleMarketQuote({ family: 'total_goals', period: 'full_match', line: 2.5, selection: 'over' });
  assert.equal(withRealLine, true);
  // A genuine real line of exactly 0 (e.g. a 0.5 asian handicap resolving to 0 pre-normalization)
  // must still be preserved as a real value, not conflated with "missing".
  assert.equal(canonicalMarketLine('total_goals', 0, 'over'), 0);
  assert.equal(canonicalMarketLine('total_goals', null, 'over'), null);
});
