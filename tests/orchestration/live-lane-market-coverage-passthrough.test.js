const test = require('node:test');
const assert = require('node:assert/strict');
const { liveLane } = require('../../src/orchestration/governed-pick-review-cycle');
const { buildPickLaneOperationalStatus } = require('../../src/operations/pick-lane-operational-status');

// Traced production evidence: bestPickPresent:true alongside
// marketsReceived:0, exactMarketsMatched:0, bet365Fresh:0 in the LIVE lane's operational
// status/observability output. Root cause: runVerifiedLiveRadarScan() (live-radar-verified-scan.js)
// genuinely computes and returns scan.marketCoverage.{quotedMarkets,bet365VerifiedMarkets} from
// real aggregated live market data, but governed-pick-review-cycle.js's liveLane() summarized
// that scan result into a narrow object for the operational-status pipeline and dropped
// marketCoverage entirely. pick-lane-operational-status.js's refreshed()/liveVerificationDiagnostics()
// already correctly reads governedCycle.live.scan.marketCoverage to compute
// status.live.quotedMarkets/verifiedMarkets -- it just never received the field, because liveLane()
// never forwarded it. This meant the LIVE market-coverage funnel stages always read zero
// regardless of how many real markets were actually quoted/verified.

function scanWithMarketCoverage() {
  return {
    ok: true,
    liveFixturesReceived: 2,
    eventsAnalyzed: 2,
    verifiedCandidates: [],
    picksReady: 0,
    providerErrors: [],
    marketCoverage: { quotedMarkets: 4, bet365VerifiedMarkets: 2, signalsGenerated: 6, blocker: 'LIVE_MARKET_QUOTES_REQUIRED' }
  };
}

test('liveLane forwards the real scan marketCoverage instead of dropping it', async () => {
  const result = await liveLane({
    env: { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true' },
    runLiveScan: async () => scanWithMarketCoverage(),
    fetchConsensus: async () => ({ ok: false, blockers: ['LIVE_CONSENSUS_PROVIDER_NOT_CONFIGURED'] })
  });
  assert.deepEqual(result.scan.marketCoverage, { quotedMarkets: 4, bet365VerifiedMarkets: 2, signalsGenerated: 6, blocker: 'LIVE_MARKET_QUOTES_REQUIRED' });
});

test('real quoted/verified LIVE markets are reflected in the operational status funnel', async () => {
  const live = await liveLane({
    env: { BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true' },
    runLiveScan: async () => scanWithMarketCoverage(),
    fetchConsensus: async () => ({ ok: false, blockers: ['LIVE_CONSENSUS_PROVIDER_NOT_CONFIGURED'] })
  });
  const status = buildPickLaneOperationalStatus({
    governedCycle: { prematch: [], live, combination: { enabled: false, attempted: false, recordIds: [], blockers: [] }, metrics: { liveReviewsRequested: 0, liveBlocked: live.blocked.length } }
  });
  assert.equal(status.live.quotedMarkets, 4, 'real quoted markets must not be reported as zero');
  assert.equal(status.live.verifiedMarkets, 2, 'real Bet365-verified markets must not be reported as zero');
});
