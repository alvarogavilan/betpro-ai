const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyRejectedRow, buildPrematchMarketFunnel } = require('../../src/ingestion/prematch-market-funnel.js');

test('distinguishes a genuinely unknown raw market from a recognized-but-analysis-only one, never conflating the two', () => {
  const unknownRow = classifyRejectedRow({ reason: 'market_exploratory_only', item: { eventId: 'e1', market: 'some_brand_new_exotic_market', dimensions: { family: 'some_brand_new_exotic_market', period: 'full_match', line: null, team: null, player: null } } });
  assert.equal(unknownRow.state, 'UNKNOWN_RAW_MARKET');

  const analysisOnlyRow = classifyRejectedRow({ reason: 'market_exploratory_only', item: { eventId: 'e2', market: 'player_shots', dimensions: { family: 'player_shots', period: 'full_match', line: 1.5, team: null, player: 'Player X' } } });
  assert.equal(analysisOnlyRow.state, 'NORMALIZED_ANALYSIS_ONLY');
});

test('an auto-eligible family rejected for a real operational reason (stale quote, incomplete market) is never mislabeled as exploratory', () => {
  const staleRow = classifyRejectedRow({ reason: 'stale_quote', item: { eventId: 'e3', market: 'total_shots', dimensions: { family: 'total_shots', period: 'full_match', line: 22.5, team: null, player: null } } });
  assert.equal(staleRow.state, 'AUTO_ELIGIBLE_BUT_STALE_QUOTE');
  const incompleteRow = classifyRejectedRow({ reason: 'market_incomplete', item: { eventId: 'e4', market: 'total_corners', dimensions: { family: 'total_corners', period: 'full_match', line: 9.5, team: null, player: null } } });
  assert.equal(incompleteRow.state, 'AUTO_ELIGIBLE_BUT_MARKET_INCOMPLETE');
});

test('a line-required family with a missing/unparseable line is correctly classified as analysis-only (fails the line-required auto-eligible check), not exploratory-by-accident', () => {
  const row = classifyRejectedRow({ reason: 'market_exploratory_only', item: { eventId: 'e5', market: 'total_goals', dimensions: { family: 'total_goals', period: 'full_match', line: null, team: null, player: null } } });
  assert.equal(row.state, 'NORMALIZED_ANALYSIS_ONLY');
  assert.equal(row.hasLine, false);
});

test('buildPrematchMarketFunnel aggregates top raw markets per real state with real per-event samples, and totals reconcile', () => {
  const rejected = [
    { reason: 'market_exploratory_only', item: { eventId: 'e1', market: 'player_shots', dimensions: { family: 'player_shots', period: 'full_match', line: 1.5 } } },
    { reason: 'market_exploratory_only', item: { eventId: 'e2', market: 'player_shots', dimensions: { family: 'player_shots', period: 'full_match', line: 1.5 } } },
    { reason: 'stale_quote', item: { eventId: 'e3', market: 'total_shots', dimensions: { family: 'total_shots', period: 'full_match', line: 22.5 } } },
    { reason: 'market_exploratory_only', item: { eventId: 'e4', market: 'some_unmapped_market', dimensions: { family: 'some_unmapped_market', period: 'full_match', line: null } } }
  ];
  const accepted = [{ family: 'match_winner' }];
  const picks = [{ family: 'total_corners', valueLane: 'BET365_INDEPENDENT', expectedValuePct: 5, expectedEdgePct: 3 }];
  const discarded = [{ family: 'total_shots', valueLane: 'BET365_INDEPENDENT', expectedValuePct: 0, expectedEdgePct: 0 }];
  const funnel = buildPrematchMarketFunnel({ eventsReceived: 4, accepted, rejected, picks, discarded });

  assert.equal(funnel.totals.eventsReceived, 4);
  assert.equal(funnel.totals.rawMarketRowsRejected, 4);
  assert.equal(funnel.totals.unknownRawMarkets, 1);
  assert.equal(funnel.totals.normalizedAnalysisOnly, 2);
  assert.equal(funnel.totals.autoEligibleButBlocked, 1);
  assert.equal(funnel.totals.modelEvaluated, 2);
  assert.equal(funnel.totals.positiveEV, 1);
  assert.equal(funnel.totals.pendingHumanReview, 1);

  const topAnalysisOnly = funnel.topAnalysisOnlyMarkets[0];
  assert.equal(topAnalysisOnly.rawMarket, 'player_shots');
  assert.equal(topAnalysisOnly.count, 2);
  assert.equal(topAnalysisOnly.events, 2);
  assert.deepEqual(topAnalysisOnly.sampleEventIds.sort(), ['e1', 'e2']);

  assert.equal(funnel.topUnknownRawMarkets[0].rawMarket, 'some_unmapped_market');
  assert.equal(funnel.topAutoEligibleBlockedMarkets[0].rawMarket, 'total_shots');
  assert.equal(funnel.topAutoEligibleBlockedMarkets[0].reasons.stale_quote, 1);
});
