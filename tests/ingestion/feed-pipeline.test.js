const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeFeed, runFeedPickPipeline, fetchRemoteFeed, buildFixtureFeed } = require('../../src/ingestion/feed-pipeline');

class MemoryKV { constructor(){ this.map = new Map(); } async get(k){ return this.map.get(k) || null; } async put(k,v){ this.map.set(k,v); } async list({prefix}={}){ return { keys: [...this.map.keys()].filter(k => !prefix || k.startsWith(prefix)).map(name => ({ name })) }; } }

test('normalizes valid fixture events and odds', () => {
  const { accepted } = normalizeFeed(buildFixtureFeed());
  assert.equal(accepted.length, 3);
  assert.equal(accepted[0].eventId, 'fx-1001');
  assert.equal(accepted[0].market, 'match_winner');
  assert.equal(accepted[0].odd, 1.92);
  assert.equal(accepted[0].quoteStatus, 'VERIFICADA');
});

test('rejects invalid decimal odds', () => {
  const { rejected } = normalizeFeed(buildFixtureFeed());
  assert.equal(rejected.some(r => r.reason === 'invalid_decimal_odd'), true);
});

test('rejects incomplete data', () => {
  const { rejected } = normalizeFeed(buildFixtureFeed());
  assert.equal(rejected.some(r => r.reason === 'missing_required_fields'), true);
});

test('deduplicates by event market selection provider', () => {
  const { rejected } = normalizeFeed(buildFixtureFeed());
  assert.equal(rejected.filter(r => r.reason === 'duplicate_opportunity').length, 1);
});

test('sorts opportunities and selects the best pick', async () => {
  const result = await runFeedPickPipeline({ env: { LIVE_KV: new MemoryKV() } });
  assert.equal(result.bestPick.eventId, 'fx-1001');
  // P0 2026-09-11: fx-1001's match_winner opportunity outranks its total_goals_over_2_5
  // alternative (higher confidence/EV/dataQuality), but match_winner is ANALYSIS_ONLY for
  // delivery -- selectBestPerFixture() now falls through to the real, valid, non-ANALYSIS_ONLY
  // alternative for this fixture instead of match_winner. See
  // pick-pipeline-orchestrator.test.js for the dedicated fallback tests.
  assert.equal(result.bestPick.market.name, 'total_goals');
  assert.equal(result.picks[0].id, result.bestPick.id);
});

test('integrates with orchestratePickPipeline and returns complete dry-run output', async () => {
  const result = await runFeedPickPipeline({ env: { LIVE_KV: new MemoryKV() } });
  assert.equal(result.dryRun, true);
  assert.equal(result.opportunitiesAccepted, 3);
  assert.equal(result.opportunitiesRejected, 5);
  assert.ok(result.twitterPreview);
  assert.ok(result.telegramPreview);
  assert.ok(result.metrics.bestPickId);
});

// 2026-08-14 CEO diagnostic directive: a real audit-only scan hit a real HTTP 503 (Cloudflare
// wall-clock limit) after 226s with only the total durationMs visible -- no way to tell which
// real stage consumed the time. stageDurationsMs must cover every real await boundary and sum
// to (approximately) the same wall-clock span as durationMs, never fabricated.
test('exposes real per-stage timing that accounts for the full pipeline duration', async () => {
  const result = await runFeedPickPipeline({ env: { LIVE_KV: new MemoryKV() } });
  assert.ok(result.stageDurationsMs);
  for (const stage of ['reserveCriticalWindow', 'providerDiscoveryAndOddsFetch', 'enrichRawWithConsensus', 'normalizeFeed', 'enrichWithBet365', 'buildMarketConsensus', 'crossProviderCoverage', 'enrichWithIntelligence', 'orchestratePickPipeline']) {
    assert.equal(typeof result.stageDurationsMs[stage], 'number', `missing stage timing for ${stage}`);
    assert.ok(result.stageDurationsMs[stage] >= 0, `${stage} duration must never be negative`);
  }
  const summedStages = Object.values(result.stageDurationsMs).reduce((sum, value) => sum + value, 0);
  assert.ok(summedStages <= result.durationMs + 5, 'stage durations must never exceed the real total duration');
});

test('match_winner quotes never carry a line, even when the raw quote supplies one', () => {
  const { accepted } = normalizeFeed({
    source: 'fixture', fetchedAt: new Date().toISOString(),
    events: [{ id: 'evt-1x2', sport: 'football', competition: 'Test', startsAt: new Date(Date.now() + 3600_000).toISOString(), homeTeam: 'A', awayTeam: 'B', status: 'scheduled',
      odds: [{ bookmaker: 'Bet365', market: 'match_winner', family: 'match_winner', selection: 'draw', line: 0, decimalOdd: 3.4, timestamp: new Date().toISOString() }] }]
  });
  assert.equal(accepted.length, 1);
  assert.equal(accepted[0].line, null);
});

test('fixture mode is the default', async () => {
  const result = await runFeedPickPipeline({ env: {} });
  assert.equal(result.source, 'fixture');
  assert.equal(result.eventsReceived, 5);
});

test('remote provider is blocked without explicit configuration', async () => {
  await assert.rejects(() => fetchRemoteFeed({}), /remote_provider_not_configured/);
});

// 2026-08-04 (issue #837 follow-through): the narrow, higher-value remote/PREMATCH pipeline
// reserves a critical window on the shared real API-Football per-minute budget so lower-priority
// consumers (the LIVE lane) defer to their own cache instead of competing for it. Only the remote
// (real-provider) path is critical enough to reserve -- the local fixture-mode path never touches
// the real API-Football queue at all.
test('the remote pipeline reserves a critical priority window; fixture mode never does', async () => {
  const { criticalWindowActive } = require('../../src/intelligence/api-football-priority-reservation');
  class MemoryKV { constructor(){ this.map=new Map(); } async get(k){ return this.map.get(k) ?? null; } async put(k,v){ this.map.set(k,v); } }

  const remoteKv = new MemoryKV();
  await runFeedPickPipeline({ source: 'remote', allowRemote: true, env: { BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER_URL: 'https://example.test/feed', LIVE_KV: remoteKv }, fetchImpl: async () => ({ ok: false, status: 502 }) });
  assert.equal(await criticalWindowActive({ LIVE_KV: remoteKv }, Date.now()), true);

  const fixtureKv = new MemoryKV();
  await runFeedPickPipeline({ env: { LIVE_KV: fixtureKv } });
  assert.equal(await criticalWindowActive({ LIVE_KV: fixtureKv }, Date.now()), false);
});

test('handles HTTP provider errors without throwing from the high-level pipeline', async () => {
  const result = await runFeedPickPipeline({ source: 'remote', allowRemote: true, env: { BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER_URL: 'https://example.test/feed' }, fetchImpl: async () => ({ ok: false, status: 502 }) });
  assert.equal(result.ok, false);
  assert.equal(result.metrics.providerError, 'ALL_PROVIDERS_FAILED');
  assert.equal(result.attempts[0].errorType, 'NETWORK_ERROR');
  assert.equal(result.dryRun, true);
});

test('handles provider timeout/abort without external effects', async () => {
  const result = await runFeedPickPipeline({ source: 'remote', allowRemote: true, env: { BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER_URL: 'https://example.test/feed', BETPRO_FEED_TIMEOUT_MS: '1' }, fetchImpl: (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))) });
  assert.equal(result.ok, false);
  assert.equal(result.metrics.providerError, 'ALL_PROVIDERS_FAILED');
  assert.equal(result.attempts[0].errorType, 'TIMEOUT');
});

// 2026-09-03 (issue #837, owner-authorized Bet365-only policy): buildMarketConsensus's very
// first loop now discards any row whose bookmaker isn't Bet365 before it ever reaches grouping
// ("Toda fila no Bet365 presente inesperadamente en un payload de origen se descarta antes de
// evaluar el mercado" -- PR #1324). A non-Bet365-only candidate like this one is therefore no
// longer surfaced as an explicit BLOCKED diagnostic entry -- it is silently filtered out earlier,
// same end result (never a pick, never an external effect) but a different, real diagnostic
// shape. Verified empirically against the current code.
test('remote odds from a non-Bet365 bookmaker are silently filtered out and never become picks', async () => {
  const remoteFeed = {
    source: 'generic',
    fetchedAt: new Date().toISOString(),
    events: [{
      id: 'remote-1',
      sport: 'football',
      competition: 'Remote League',
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      homeTeam: 'Home',
      awayTeam: 'Away',
      status: 'scheduled',
      odds: [{ market: 'match_winner', selection: 'Home', decimalOdd: 11, bookmaker: 'RemoteBook', timestamp: new Date().toISOString() }]
    }]
  };
  const result = await runFeedPickPipeline({
    source: 'remote',
    allowRemote: true,
    env: { BETPRO_FEED_PROVIDER_ENABLED: 'true', BETPRO_FEED_PROVIDER_URL: 'https://example.test/feed' },
    fetchImpl: async () => ({ ok: true, json: async () => remoteFeed })
  });

  assert.equal(result.ok, true);
  assert.equal(result.bestPick, null);
  assert.equal(result.twitterPreview, '');
  assert.equal(result.telegramPreview, '');
  assert.equal(result.picks.length, 0);
  assert.equal(result.blocked.length, 0, 'a non-Bet365 row is discarded before ever reaching the BLOCKED diagnostics stage now');
  assert.equal(result.externalEffects.telegramSent, false);
  assert.equal(result.externalEffects.xPublished, false);
  assert.equal(result.externalEffects.betPlaced, false);
  assert.equal(result.externalEffects.paymentExecuted, false);
});

// Issue #837 (CEO directive): minimal diagnostic instrumentation for duplicate_opportunity --
// purely additive telemetry capturing both sides of every dedupKey collision (capped at 20),
// with zero effect on accepted/rejected/rejectionReasons/picks/bestPick.
test('duplicateDiagnostics captures both sides of a real dedupKey collision', () => {
  const { accepted, rejected, duplicateDiagnostics } = normalizeFeed(buildFixtureFeed());
  assert.equal(accepted.length, 3);
  assert.equal(rejected.filter(r => r.reason === 'duplicate_opportunity').length, 1);
  assert.equal(duplicateDiagnostics.length, 1);

  const entry = duplicateDiagnostics[0];
  assert.equal(entry.firstSeen.eventId, 'fx-1001');
  assert.equal(entry.firstSeen.bookmakerOriginal, 'FixtureBook');
  assert.equal(entry.firstSeen.marketOriginal, 'match_winner');
  assert.equal(entry.firstSeen.selectionOriginal, 'Real Madrid');
  assert.equal(entry.firstSeen.quoteTimestamp, '2026-07-12T00:00:01.000Z');
  assert.equal(entry.firstSeen.dedupKey, entry.dedupKey);

  assert.equal(entry.duplicate.eventId, 'fx-1001');
  assert.equal(entry.duplicate.bookmakerOriginal, 'FixtureBook');
  assert.equal(entry.duplicate.marketOriginal, 'match_winner');
  assert.equal(entry.duplicate.selectionOriginal, 'Real Madrid');
  assert.equal(entry.duplicate.quoteTimestamp, '2026-07-12T00:00:03.000Z');
  assert.equal(entry.duplicate.dedupKey, entry.dedupKey);

  // Both sides collide on the exact same dedupKey the pipeline itself used to reject.
  assert.equal(entry.dedupKey.startsWith('fx-1001|'), true);
  assert.equal(entry.dedupKey.endsWith('|real madrid|fixturebook'), true);
});

test('duplicateDiagnostics is capped at 20 samples even with many collisions', () => {
  const bookmaker = 'FixtureBook', timestamp = new Date().toISOString();
  const odds = [];
  for (let i = 0; i < 30; i++) {
    odds.push({ market: 'match_winner', selection: 'Home', decimalOdd: 1.9, bookmaker, timestamp });
  }
  const feed = {
    source: 'fixture', fetchedAt: timestamp,
    events: [{ id: 'evt-mass-dup', sport: 'football', competition: 'Test', startsAt: new Date(Date.now() + 3600_000).toISOString(), homeTeam: 'A', awayTeam: 'B', status: 'scheduled', odds }]
  };
  const { rejected, duplicateDiagnostics } = normalizeFeed(feed);
  assert.equal(rejected.filter(r => r.reason === 'duplicate_opportunity').length, 29);
  assert.equal(duplicateDiagnostics.length, 20);
});

test('duplicateDiagnostics reveals when only bookmaker differs, so the two sides are NOT the same collision', () => {
  const timestamp = new Date().toISOString(), startsAt = new Date(Date.now() + 3600_000).toISOString();
  const feed = {
    source: 'fixture', fetchedAt: timestamp,
    events: [{ id: 'evt-diff-book', sport: 'football', competition: 'Test', startsAt, homeTeam: 'A', awayTeam: 'B', status: 'scheduled', odds: [
      { market: 'match_winner', selection: 'Home', decimalOdd: 1.9, bookmaker: 'Pinnacle', timestamp },
      { market: 'match_winner', selection: 'Home', decimalOdd: 1.95, bookmaker: 'Bet365', timestamp }
    ] }]
  };
  const { accepted, rejected, duplicateDiagnostics } = normalizeFeed(feed);
  assert.equal(accepted.length, 2);
  assert.equal(rejected.filter(r => r.reason === 'duplicate_opportunity').length, 0);
  assert.equal(duplicateDiagnostics.length, 0);
});

test('runFeedPickPipeline exposes duplicateOpportunityDiagnostics without altering accepted/rejected/picks/bestPick', async () => {
  class MemoryKV { constructor(){ this.map = new Map(); } async get(k){ return this.map.get(k) || null; } async put(k,v){ this.map.set(k,v); } async list({prefix}={}){ return { keys: [...this.map.keys()].filter(k => !prefix || k.startsWith(prefix)).map(name => ({ name })) }; } }
  const result = await runFeedPickPipeline({ env: { LIVE_KV: new MemoryKV() } });

  assert.equal(result.opportunitiesAccepted, 3);
  assert.equal(result.opportunitiesRejected, 5);
  assert.equal(result.rejectionReasons.duplicate_opportunity, 1);
  assert.equal(result.bestPick.eventId, 'fx-1001');
  assert.equal(result.picks[0].id, result.bestPick.id);

  assert.ok(Array.isArray(result.duplicateOpportunityDiagnostics));
  assert.equal(result.duplicateOpportunityDiagnostics.length, 1);
  assert.equal(result.duplicateOpportunityDiagnostics[0].firstSeen.eventId, 'fx-1001');
  assert.equal(result.duplicateOpportunityDiagnostics[0].duplicate.eventId, 'fx-1001');
});
