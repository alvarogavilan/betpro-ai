const test = require('node:test');
const assert = require('node:assert/strict');
const adapter = require('../../src/ingestion/odds-api-io-bet365-adapter');
const { normalizeFeed } = require('../../src/ingestion/feed-pipeline');

const { allGovernedConsensusMarkets, impliedProbabilitiesForMarket, discardedMarketConsensus, mergeConsensusOdds } = adapter;

const fresh = '2026-07-23T00:29:00.000Z';
function quote(bookmaker, market, selection, decimalOdd, line) {
  const row = { bookmaker, market, selection, decimalOdd, timestamp: fresh };
  if (line !== undefined) row.line = line;
  return row;
}

// Real fixture: BOTH match_winner and double_chance genuinely reach 3-bookmaker/Bet365
// consensus on the same event -- exactly the scenario OBJETIVO 4 must disclose honestly.
function twoRealMarketsOdds() {
  const books = ['Bet365', 'Winamax FR', 'Pinnacle'];
  const matchWinner = books.flatMap(bookmaker => ['home', 'draw', 'away'].map(selection => quote(bookmaker, 'match_winner', selection, selection === 'home' ? 2 : selection === 'draw' ? 3.2 : 4)));
  const doubleChance = books.flatMap(bookmaker => [['home_or_draw', 1.3], ['away_or_draw', 2.1], ['home_or_away', 1.55]].map(([selection, odd]) => quote(bookmaker, 'double_chance', selection, odd)));
  return mergeConsensusOdds([], [...matchWinner, ...doubleChance]);
}

test('allGovernedConsensusMarkets finds every governed family that genuinely reached consensus, not just the first', () => {
  const found = allGovernedConsensusMarkets(twoRealMarketsOdds());
  const families = found.map(item => item.market).sort();
  assert.deepEqual(families, ['double_chance', 'match_winner']);
});

test('allGovernedConsensusMarkets never invents a market that did not actually reach 3-bookmaker/Bet365 consensus', () => {
  const onlyMatchWinner = mergeConsensusOdds([], ['Bet365', 'Winamax FR', 'Pinnacle'].flatMap(bookmaker => ['home', 'draw', 'away'].map(selection => quote(bookmaker, 'match_winner', selection, 2))));
  const found = allGovernedConsensusMarkets(onlyMatchWinner);
  assert.deepEqual(found.map(item => item.market), ['match_winner']);
});

test('impliedProbabilitiesForMarket computes a real, de-vigged (overround-normalized) probability from the exact observed consensus odds, never a modeled one', () => {
  const odds = twoRealMarketsOdds();
  const books = new Set(['bet365', 'winamax fr', 'pinnacle']);
  const result = impliedProbabilitiesForMarket(odds, 'double_chance', null, books);
  assert.deepEqual(result.map(item => item.selection), ['home_or_draw', 'away_or_draw', 'home_or_away']);
  // Every bookmaker quoted the exact same price, so the average is exactly that price.
  assert.deepEqual(result.map(item => item.averageOdd), [1.3, 2.1, 1.55]);
  const raw = [1 / 1.3, 1 / 2.1, 1 / 1.55];
  const total = raw.reduce((sum, value) => sum + value, 0);
  const expected = raw.map(value => Math.round((value / total) * 100 * 100) / 100);
  assert.deepEqual(result.map(item => item.impliedProbabilityPct), expected);
  // Normalized (de-vigged) probabilities across all real selections of a market sum to ~100%.
  assert.ok(Math.abs(result.reduce((sum, item) => sum + item.impliedProbabilityPct, 0) - 100) < 0.1);
});

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): mergeConsensusOdds now discards
// every non-Bet365 bookmaker row (see odds-api-io-bet365-adapter.js), so twoRealMarketsOdds()'s
// Winamax FR/Pinnacle rows never survive -- only Bet365's own rows remain, giving a real
// bookmakerCount of 1, not 3. Verified empirically against the current adapter.
test('discardedMarketConsensus excludes the selected market and reports the real alternative with real numbers', () => {
  const odds = twoRealMarketsOdds();
  const discarded = discardedMarketConsensus(odds, 'match_winner', null);
  assert.equal(discarded.length, 1);
  assert.equal(discarded[0].market, 'double_chance');
  assert.equal(discarded[0].bookmakerCount, 1);
  assert.ok(discarded[0].reason.includes('consenso real'));
  assert.ok(Array.isArray(discarded[0].selections) && discarded[0].selections.length === 3);
});

test('discardedMarketConsensus returns nothing fabricated when no other real market reached consensus', () => {
  const onlyMatchWinner = mergeConsensusOdds([], ['Bet365', 'Winamax FR', 'Pinnacle'].flatMap(bookmaker => ['home', 'draw', 'away'].map(selection => quote(bookmaker, 'match_winner', selection, 2))));
  assert.deepEqual(discardedMarketConsensus(onlyMatchWinner, 'match_winner', null), []);
});

test('discardedMarketConsensus never merges a different real line into the excluded selected market when families are line-grouped', () => {
  const books = ['Bet365', 'Winamax FR', 'Pinnacle'];
  const asianHandicap = books.flatMap(bookmaker => ['home', 'away'].map(selection => quote(bookmaker, 'asian_handicap', selection, 1.9, -0.5)));
  const matchWinner = books.flatMap(bookmaker => ['home', 'draw', 'away'].map(selection => quote(bookmaker, 'match_winner', selection, 2)));
  const odds = mergeConsensusOdds([], [...asianHandicap, ...matchWinner]);
  const discarded = discardedMarketConsensus(odds, 'match_winner', null);
  assert.equal(discarded.length, 1);
  assert.equal(discarded[0].market, 'asian_handicap');
  assert.equal(discarded[0].line, -0.5);
});

// OBJETIVO 4 wiring check: discardedMarketConsensus is attached at the EVENT level by the
// odds-api-io adapter, but feed-pipeline.js's normalizeFeed() rebuilds a fresh per-quote
// opportunity object from an explicit field list (not a spread of the raw event) -- so without
// carrying the field through explicitly there, it would silently vanish before ever reaching
// marketAnalysis()/the dossier, even though the adapter computed it correctly. This proves the
// real production wiring, not just the isolated adapter function.
function rawFeedWithDiscardedMarkets(discardedMarketConsensusEntries) {
  const timestamp = new Date().toISOString();
  // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): feed-pipeline.js's
  // buildMarketConsensus now requires Bet365 specifically (not just any 3 bookmakers) to accept a
  // market -- 'Bet365' must be one of the real bookmaker names here or every row fails closed
  // with bet365_verification_required and accepted stays empty.
  const matchWinnerOdds = ['Bet365', 'book-b', 'book-c'].flatMap(bookmaker => [['home', 2.1], ['draw', 3.4], ['away', 3.5]].map(([selection, decimalOdd]) => ({ bookmaker, market: 'match_winner', selection, decimalOdd, timestamp })));
  return { source: 'test', fetchedAt: timestamp, events: [{ id: 'EV1', sport: 'football', competition: 'Test League', startsAt: '2099-01-01T12:00:00.000Z', homeTeam: 'Home', awayTeam: 'Away', status: 'scheduled', odds: matchWinnerOdds, discardedMarketConsensus: discardedMarketConsensusEntries }] };
}
test('normalizeFeed carries a real event-level discardedMarketConsensus through to the per-quote opportunity, never silently dropping it', () => {
  const entries = [{ market: 'double_chance', bookmakerCount: 3, selections: [{ selection: 'home_or_draw', averageOdd: 1.3, impliedProbabilityPct: 40.69 }] }];
  const { accepted } = normalizeFeed(rawFeedWithDiscardedMarkets(entries), { requireRealMetrics: true });
  assert.ok(accepted.length > 0);
  for (const item of accepted) assert.deepEqual(item.discardedMarketConsensus, entries);
});
test('normalizeFeed never fabricates a discardedMarketConsensus when the event carried none', () => {
  const { accepted } = normalizeFeed(rawFeedWithDiscardedMarkets(undefined), { requireRealMetrics: true });
  assert.ok(accepted.length > 0);
  for (const item of accepted) assert.deepEqual(item.discardedMarketConsensus, []);
});
