// TEMPORARY (one-time duplicate_opportunity source investigation, see
// docs/operations/CURRENT_PRODUCTION_BLOCKER.md). Revert once the Phase 5
// validation scan confirms the real source.
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeFeed } = require('../../src/ingestion/feed-pipeline');

function fixtureWithDuplicateQuote() {
  const now = Date.now();
  const kickoff = new Date(now + 3 * 3600_000).toISOString();
  const quoteTimestamp = new Date(now - 60_000).toISOString();
  // Mirrors an EU/UK region overlap: the same bookmaker's exact same
  // fixture+market+selection+line+period quote appears twice in the raw feed.
  const quote = { bookmaker: 'Pinnacle', market: 'total_goals', family: 'total_goals', period: 'full_match', line: 2.5, selection: 'over', decimalOdd: 1.9, timestamp: quoteTimestamp };
  return {
    source: 'the-odds-api', fetchedAt: new Date(now).toISOString(),
    events: [{ id: 'evt1', sport: 'football', competition: 'Test League', startsAt: kickoff, homeTeam: 'A', awayTeam: 'B', status: 'scheduled', odds: [quote, { ...quote }] }]
  };
}

test('normalizeFeed dedups an exact-duplicate quote (same fixture/market/selection/line/period/bookmaker) by default', () => {
  const result = normalizeFeed(fixtureWithDuplicateQuote(), { requireRealMetrics: false });
  assert.equal(result.accepted.length, 1);
  assert.equal(result.rejected.filter(r => r.reason === 'duplicate_opportunity').length, 1);
});

test('normalizeFeed captures duplicate diagnostics only when duplicateDiagnostics array is passed (backward compatible default)', () => {
  const diagnostics = [];
  normalizeFeed(fixtureWithDuplicateQuote(), { requireRealMetrics: false, duplicateDiagnostics: diagnostics });
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].eventId, 'evt1');
  assert.equal(diagnostics[0].bookmaker, 'Pinnacle');
  assert.equal(diagnostics[0].sameOdd, true);
  assert.equal(diagnostics[0].sameTimestamp, true);

  const withoutDiagnostics = normalizeFeed(fixtureWithDuplicateQuote(), { requireRealMetrics: false });
  assert.equal(withoutDiagnostics.accepted.length, 1, 'passing no diagnostics array must not change accepted/rejected behavior');
});

test('normalizeFeed does NOT deduplicate genuinely distinct opportunities (different line)', () => {
  const now = Date.now();
  const kickoff = new Date(now + 3 * 3600_000).toISOString();
  const quoteTimestamp = new Date(now - 60_000).toISOString();
  const raw = {
    source: 'the-odds-api', fetchedAt: new Date(now).toISOString(),
    events: [{
      id: 'evt2', sport: 'football', competition: 'Test League', startsAt: kickoff, homeTeam: 'A', awayTeam: 'B', status: 'scheduled',
      odds: [
        { bookmaker: 'Pinnacle', market: 'total_goals', family: 'total_goals', period: 'full_match', line: 2.5, selection: 'over', decimalOdd: 1.9, timestamp: quoteTimestamp },
        { bookmaker: 'Pinnacle', market: 'total_goals', family: 'total_goals', period: 'full_match', line: 3, selection: 'over', decimalOdd: 2.4, timestamp: quoteTimestamp }
      ]
    }]
  };
  const result = normalizeFeed(raw, { requireRealMetrics: false });
  assert.equal(result.accepted.length, 2, 'different lines are distinct opportunities, not duplicates');
  assert.equal(result.rejected.filter(r => r.reason === 'duplicate_opportunity').length, 0);
});
