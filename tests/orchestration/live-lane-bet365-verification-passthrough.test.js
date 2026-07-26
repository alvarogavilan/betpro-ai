const test = require('node:test');
const assert = require('node:assert/strict');
const { liveLane } = require('../../src/orchestration/governed-pick-review-cycle');
const { buildPickLaneOperationalStatus } = require('../../src/operations/pick-lane-operational-status');

// Production evidence: marketDefinitions>0, marketVariants>0 (real live fixtures with
// sufficient statistics were scanned), but ODDS_API_IO "attempted" reported false and
// quotedMarkets/verifiedMarkets stayed 0. Traced why the LIVE lane appears to never invoke
// ODDS_API_IO once market definitions are detected.
//
// Root cause: same narrowing bug as PR #734 (marketCoverage), one field over. Just like
// runVerifiedLiveRadarScan() computes and returns scan.marketCoverage, it separately
// computes and returns scan.bet365Verification (source, automaticFeed.attempted,
// automaticFeed.diagnostics.{catalogEvents,matches}, payloadFixturesReceived, ...) --
// real diagnostics reflecting whether the actual Odds-API-io Bet365 live-consensus prefetch
// call was made and what it found. governed-pick-review-cycle.js's liveLane() summarizes the
// raw scan result into a narrow object for the operational-status pipeline, and (even after
// PR #734 added marketCoverage) that summary still omitted bet365Verification entirely.
//
// pick-lane-operational-status.js's liveVerificationDiagnostics() already correctly reads
// scan.bet365Verification.automaticFeed.diagnostics.matches (-> status.live.bet365QueryTargets)
// and scan.bet365Verification.payloadFixturesReceived (-> status.live.bet365PayloadFixtures) --
// pick-status-observability.js's providerEntries() then uses exactly those two fields to
// decide the ODDS_API_IO provider's "attempted" and "freshDataObtained" status. Because
// liveLane() never forwarded bet365Verification, both always read zero regardless of whether
// the real automatic Odds-API-io fetch ran and succeeded -- making it impossible to tell, from
// operational status, whether ODDS_API_IO was ever actually invoked.

function scanWithBet365Verification() {
  return {
    ok: true,
    liveFixturesReceived: 2,
    eventsAnalyzed: 2,
    verifiedCandidates: [],
    picksReady: 0,
    providerErrors: [],
    marketCoverage: { quotedMarkets: 0, bet365VerifiedMarkets: 0, signalsGenerated: 3, blocker: 'LIVE_MARKET_QUOTES_REQUIRED' },
    bet365Verification: {
      source: 'automatic_odds_api_io',
      automaticFeed: {
        attempted: true,
        provider: 'odds-api-io-live-consensus-prefetch-v85',
        diagnostics: {
          catalogEvents: 2,
          queryTargets: ['1001', '1002'],
          matches: [{ fixtureId: '1001', matched: true, eventId: 'oai-1' }, { fixtureId: '1002', matched: true, eventId: 'oai-2' }],
          scanFixtures: 2,
          queryTargetLimit: 8
        },
        error: null
      },
      payloadFixturesReceived: 2,
      candidateFixtures: 2,
      verifiedFixtures: 0,
      allCandidateFixturesVerified: false,
      humanReviewRequired: true
    }
  };
}

test('liveLane forwards the real scan bet365Verification instead of dropping it', async () => {
  const result = await liveLane({
    env: { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true' },
    runLiveScan: async () => scanWithBet365Verification(),
    fetchConsensus: async () => ({ ok: false, blockers: ['LIVE_CONSENSUS_PROVIDER_NOT_CONFIGURED'] })
  });
  assert.equal(result.scan.bet365Verification?.automaticFeed?.attempted, true);
  assert.equal(result.scan.bet365Verification?.automaticFeed?.diagnostics?.matches?.length, 2);
});

test('a real, successful Odds-API-io call is reflected as attempted with fresh data in operational status', async () => {
  const live = await liveLane({
    env: { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true' },
    runLiveScan: async () => scanWithBet365Verification(),
    fetchConsensus: async () => ({ ok: false, blockers: ['LIVE_CONSENSUS_PROVIDER_NOT_CONFIGURED'] })
  });
  const status = buildPickLaneOperationalStatus({
    governedCycle: { prematch: [], live, combination: { enabled: false, attempted: false, recordIds: [], blockers: [] }, metrics: { liveReviewsRequested: 0, liveBlocked: live.blocked.length } }
  });
  assert.equal(status.live.bet365QueryTargets, 2, 'a real successful catalog match must not be reported as zero query targets');
  assert.equal(status.live.bet365PayloadFixtures, 2, 'real Bet365 payload fixtures received must not be reported as zero');
});
