import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeFeed, runFeedPickPipeline } from '../src/ingestion/feed-pipeline.js';

function event(odds, startsAt = '2099-01-01T12:00:00.000Z') {
  return { source: 'test', fetchedAt: '2099-01-01T10:00:00.000Z', events: [{ id: 'EV1', sport: 'football', competition: 'Test League', startsAt, homeTeam: 'Home', awayTeam: 'Away', status: 'scheduled', odds }] };
}
function matchWinner(bookmaker, home, draw, away, timestamp = new Date().toISOString()) {
  return [
    { bookmaker, market: 'match_winner', selection: 'home', decimalOdd: home, timestamp },
    { bookmaker, market: 'match_winner', selection: 'draw', decimalOdd: draw, timestamp },
    { bookmaker, market: 'match_winner', selection: 'away', decimalOdd: away, timestamp }
  ];
}

test('Market Consensus derives real traceable metrics from at least three complete bookmakers', () => {
  const raw = event([
    ...matchWinner('book-a', 2.1, 3.4, 3.5),
    ...matchWinner('book-b', 2.05, 3.5, 3.6),
    ...matchWinner('book-c', 2.2, 3.3, 3.45)
  ]);
  const { accepted, rejected } = normalizeFeed(raw, { requireRealMetrics: true });
  assert.equal(rejected.length, 0);
  assert.equal(accepted.length, 3);
  const home = accepted.find(item => item.selection === 'home');
  assert.equal(home.consensusTrace.model, 'market-consensus-v2-exact-identity');
  assert.equal(home.availableOdds.length, 3);
  assert.deepEqual(home.availableOdds.map(odd => odd.bookmaker), ['book-a', 'book-b', 'book-c']);
  assert.equal(home.metricsSource.modelProbabilityPct, 'market_consensus_no_vig');
  assert.ok(home.modelProbabilityPct > 0);
  assert.equal(home.fairOdd, Math.round((100 / home.modelProbabilityPct) * 100) / 100);
  assert.equal(home.expectedValue, Math.round((((home.modelProbabilityPct / 100) * home.odd - 1) * 100) * 100) / 100);
  assert.equal(home.expectedEdge, Math.round((home.modelProbabilityPct - (100 / home.odd)) * 100) / 100);
});

test('Market Consensus blocks markets with fewer than three valid bookmakers', () => {
  const raw = event([
    ...matchWinner('book-a', 2.1, 3.4, 3.5),
    ...matchWinner('book-b', 2.05, 3.5, 3.6)
  ]);
  const { accepted, rejected } = normalizeFeed(raw, { requireRealMetrics: true });
  assert.equal(accepted.length, 6);
  assert.equal(accepted.every(item => item.blockedReasons.includes('INSUFFICIENT_BOOKMAKERS')), true);
  assert.equal(rejected.filter(item => item.reason === 'insufficient_bookmakers').length, 6);
});

test('Market Consensus blocks incomplete, invalid, stale, unstable, and non-positive value opportunities', () => {
  const stale = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  assert.equal(normalizeFeed(event(matchWinner('book-a', 2, 3, 4, stale)), { requireRealMetrics: true }).rejected[0].reason, 'stale_quote');
  assert.ok(normalizeFeed(event([...matchWinner('book-a', 2, 3, 4), ...matchWinner('book-b', 2, 3, 4), { bookmaker: 'book-c', market: 'match_winner', selection: 'home', decimalOdd: 2, timestamp: new Date().toISOString() }]), { requireRealMetrics: true }).accepted.every(item => item.blockedReasons.includes('MARKET_INCOMPLETE') || item.blockedReasons.includes('INSUFFICIENT_BOOKMAKERS')));
  assert.ok(normalizeFeed(event(matchWinner('book-a', 1, 3, 4)), { requireRealMetrics: true }).rejected.some(item => item.reason === 'invalid_decimal_odd'));

  const unstable = normalizeFeed(event([...matchWinner('a', 1.2, 8, 15), ...matchWinner('b', 5, 3, 1.8), ...matchWinner('c', 2, 3.2, 4)]), { requireRealMetrics: true });
  assert.ok(unstable.accepted.every(item => item.blockedReasons.includes('UNSTABLE_CONSENSUS')));
  assert.ok(unstable.rejected.some(item => item.reason === 'unstable_consensus'));

  const noValue = normalizeFeed(event([...matchWinner('a', 1.8, 3.5, 5), ...matchWinner('b', 1.82, 3.45, 5.1), ...matchWinner('c', 1.81, 3.55, 4.9)]), { requireRealMetrics: true });
  assert.ok(noValue.accepted.some(item => item.blockedReasons.includes('NON_POSITIVE_EXPECTED_VALUE') || item.blockedReasons.includes('NON_POSITIVE_EDGE')));
});

test('Market Consensus merges one bookmaker\'s quotes across selections regardless of name casing', () => {
  const raw = event([
    { bookmaker: 'Bet365', market: 'match_winner', selection: 'home', decimalOdd: 2.1, timestamp: new Date().toISOString() },
    { bookmaker: 'Bet365', market: 'match_winner', selection: 'draw', decimalOdd: 3.4, timestamp: new Date().toISOString() },
    { bookmaker: 'bet365', market: 'match_winner', selection: 'away', decimalOdd: 3.5, timestamp: new Date().toISOString() },
    ...matchWinner('book-b', 2.05, 3.5, 3.6),
    ...matchWinner('book-c', 2.2, 3.3, 3.45)
  ]);
  const { accepted, rejected } = normalizeFeed(raw, { requireRealMetrics: true });
  assert.equal(rejected.length, 0);
  assert.equal(accepted.length, 3);
  assert.equal(rejected.filter(item => item.reason === 'insufficient_bookmakers' || item.reason === 'market_incomplete').length, 0);
  const home = accepted.find(item => item.selection === 'home');
  assert.equal(home.consensusTrace.validBookmakers, 3);
  assert.equal(home.availableOdds.length, 3);
});

test('Market Consensus collapses a Bet365 feed-tier duplicate ("Bet365 (no latency)") into the same bookmaker instead of counting it as a real second book', () => {
  const raw = event([
    ...matchWinner('Bet365', 3.4, 3.2, 2.2),
    ...matchWinner('Bet365 (no latency)', 3.4, 3.2, 2.2),
    ...matchWinner('Winamax FR', 3.25, 3.15, 2.25)
  ]);
  const { accepted, rejected } = normalizeFeed(raw, { requireRealMetrics: true });
  assert.equal(accepted.every(item => item.blockedReasons.includes('INSUFFICIENT_BOOKMAKERS')), true);
  assert.ok(rejected.some(item => item.reason === 'insufficient_bookmakers'));
});

test('Market Consensus still reaches consensus when a Bet365 feed-tier duplicate sits alongside two other real distinct bookmakers', () => {
  const raw = event([
    ...matchWinner('Bet365', 3.4, 3.2, 2.2),
    ...matchWinner('Bet365 (no latency)', 3.4, 3.2, 2.2),
    ...matchWinner('Winamax FR', 3.25, 3.15, 2.25),
    ...matchWinner('Unibet', 3.3, 3.18, 2.22)
  ]);
  const { accepted, rejected } = normalizeFeed(raw, { requireRealMetrics: true });
  assert.equal(rejected.filter(item => item.reason === 'insufficient_bookmakers').length, 0);
  const home = accepted.find(item => item.selection === 'home');
  assert.equal(home.consensusTrace.validBookmakers, 3);
  assert.equal(home.availableOdds.length, 3);
  assert.deepEqual(home.availableOdds.map(odd => odd.bookmaker).sort(), ['Bet365', 'Unibet', 'Winamax FR'].sort());
});

test('Market Consensus does not collapse an unrelated bookmaker\'s own parenthetical qualifier', () => {
  const raw = event([
    ...matchWinner('Pinnacle', 3.4, 3.2, 2.2),
    ...matchWinner('Pinnacle (Asia)', 3.38, 3.19, 2.19),
    ...matchWinner('Winamax FR', 3.25, 3.15, 2.25)
  ]);
  const { accepted, rejected } = normalizeFeed(raw, { requireRealMetrics: true });
  assert.equal(rejected.filter(item => item.reason === 'insufficient_bookmakers').length, 0);
  const home = accepted.find(item => item.selection === 'home');
  assert.equal(home.consensusTrace.validBookmakers, 3);
});

// 2026-08-07 (issue #837): before this fix, a provider whose ENTIRE raw response happened to
// have zero quotes under the freshness window was thrown away wholesale by
// provider-orchestrator.js as 'provider_stale_data' -- surfacing as ALL_PROVIDERS_FAILED /
// eventsReceived:0, never even reaching this per-quote gate. Real production evidence
// (production-pick-truth-run 21:29:02Z) showed exactly this: 20 consecutive api-football
// failures classified STALE_DATA, not rate-limited. MAX_QUOTE_AGE_MS=900s is unchanged; the
// fixture must now survive to be correctly rejected here, one quote at a time.
test('ninguna quote fresca: el pipeline no produce un falso consenso ni un ALL_PROVIDERS_FAILED', async () => {
  const stale = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  const fetchImpl = async () => new Response(JSON.stringify(event([
    ...matchWinner('book-a', 2.1, 3.4, 3.5, stale),
    ...matchWinner('book-b', 2.05, 3.5, 3.6, stale),
    ...matchWinner('book-c', 2.2, 3.3, 3.45, stale)
  ])));
  const env = { BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER: 'generic', BETPRO_FEED_PROVIDER_URL: 'https://provider.test/feed' };
  const result = await runFeedPickPipeline({ env, source: 'remote', requestedProvider: 'generic', allowRemote: true, fetchImpl });
  assert.equal(result.blockers.includes('ALL_PROVIDERS_FAILED'), false, 'a valid HTTP response with real fixtures must not be reported as a provider failure');
  assert.equal(result.eventsReceived, 1, 'the fixture must reach the pipeline instead of being discarded upstream');
  assert.equal(result.bestPick, null);
  assert.equal(result.metrics.consensus.generated, 0);
  assert.equal(result.metrics.consensus.blockedStale, 9, '3 bookmakers x 3 selections, all rejected as stale_quote');
});

test('mezcla de un bookmaker obsoleto y dos frescos: no alcanza MIN_VALID_BOOKMAKERS (solo cuentan las frescas)', async () => {
  const stale = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  const raw = event([
    ...matchWinner('book-a', 2.1, 3.4, 3.5, stale),
    ...matchWinner('book-b', 2.05, 3.5, 3.6),
    ...matchWinner('book-c', 2.2, 3.3, 3.45)
  ]);
  const { accepted, rejected } = normalizeFeed(raw, { requireRealMetrics: true });
  assert.equal(rejected.filter(item => item.reason === 'stale_quote').length, 3, 'only the stale bookmaker\'s 3 selection rows are rejected for staleness');
  assert.equal(accepted.every(item => item.blockedReasons.includes('INSUFFICIENT_BOOKMAKERS')), true, 'two fresh bookmakers alone cannot pass MIN_VALID_BOOKMAKERS=3');
  assert.equal(accepted.some(item => item.consensusTrace?.validBookmakers >= 3), false);
});

test('quote de Bet365 obsoleta: falla cerrado aunque existan otros bookmakers frescos', async () => {
  const stale = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  const raw = event([
    ...matchWinner('Bet365', 2.1, 3.4, 3.5, stale),
    ...matchWinner('Winamax FR', 2.05, 3.5, 3.6),
    ...matchWinner('Unibet', 2.2, 3.3, 3.45)
  ]);
  const { accepted, rejected } = normalizeFeed(raw, { requireRealMetrics: true });
  assert.equal(rejected.filter(item => item.reason === 'stale_quote').length, 3, 'Bet365\'s own 3 selection rows are rejected for staleness, never silently kept fresh');
  assert.equal(accepted.some(item => item.bookmaker === 'Bet365'), false, 'a stale Bet365 quote must never surface as an accepted or blocked candidate, valid or otherwise');
  assert.equal(accepted.length, 6, 'only the two fresh bookmakers (3 selections each) reach the blocked-consensus output');
  assert.ok(accepted.every(item => item.blockedReasons.includes('INSUFFICIENT_BOOKMAKERS')), 'two fresh bookmakers alone still cannot pass MIN_VALID_BOOKMAKERS=3 without Bet365');
});

test('remote pipeline keeps external effects disabled while producing consensus counters', async () => {
  const fetchImpl = async () => new Response(JSON.stringify(event([
    ...matchWinner('book-a', 2.1, 3.4, 3.5),
    ...matchWinner('book-b', 2.05, 3.5, 3.6),
    ...matchWinner('book-c', 2.2, 3.3, 3.45)
  ])));
  const env = { BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER: 'generic', BETPRO_FEED_PROVIDER_URL: 'https://provider.test/feed' };
  const result = await runFeedPickPipeline({ env, source: 'remote', requestedProvider: 'generic', allowRemote: true, fetchImpl });
  assert.equal(result.externalEffects.telegramSent, false);
  assert.equal(result.externalEffects.xPublished, false);
  assert.equal(result.externalEffects.betPlaced, false);
  assert.equal(result.externalEffects.paymentExecuted, false);
  assert.equal(result.metrics.consensus.generated, 3);
});
