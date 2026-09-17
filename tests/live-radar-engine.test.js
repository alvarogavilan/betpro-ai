const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLiveRadar, LIVE_MARKET_FAMILIES } = require('../src/intelligence/live-radar-engine');

function liveEvent(overrides = {}) {
  return {
    status: 'IN_PROGRESS',
    minute: 62,
    homeTeam: 'Alpha',
    awayTeam: 'Beta',
    homeGoals: 0,
    awayGoals: 0,
    liveStats: {
      home: { xg: 1.7, shotsOnTarget: 7, totalShots: 14, dangerousAttacks: 42, corners: 8, possession: 61, fouls: 12, yellowCards: 2, redCards: 0 },
      away: { xg: 0.4, shotsOnTarget: 2, totalShots: 6, dangerousAttacks: 18, corners: 2, possession: 39, fouls: 10, yellowCards: 1, redCards: 0 }
    },
    ...overrides
  };
}

test('builds a suggested live thesis and broad market candidates from observable dominance', () => {
  const radar = buildLiveRadar(liveEvent());
  assert.equal(radar.applicable, true);
  assert.equal(radar.allowed, true);
  assert.equal(radar.dominantSide, 'home');
  assert.ok(radar.momentumScore >= 58);
  assert.ok(radar.signalCount >= 3);
  assert.match(radar.suggestedThesis, /Alpha/);
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'next_goal'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'team_to_score'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'total_goals_live'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'btts_live'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'corners_live'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'cards_live'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'shots_live'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'asian_handicap_live'));
});

test('exposes complete market coverage while keeping every signal quote-gated', () => {
  const radar = buildLiveRadar(liveEvent());
  assert.deepEqual(radar.marketCoverage.catalog, LIVE_MARKET_FAMILIES);
  assert.equal(radar.marketCoverage.completeForPick, false);
  assert.equal(radar.marketCoverage.blocker, 'LIVE_MARKET_QUOTES_REQUIRED');
  assert.deepEqual(radar.marketCoverage.quoted, []);
  assert.deepEqual(radar.marketCoverage.bet365Verified, []);
  assert.ok(radar.recommendedMarkets.every(item => item.status === 'PENDING_MARKET_QUOTE'));
  assert.ok(radar.recommendedMarkets.every(item => item.bet365Required === true));
  assert.ok(radar.recommendedMarkets.every(item => item.humanReviewRequired === true));
});

test('admits moderate momentum only when multiple independent signals agree', () => {
  const radar = buildLiveRadar(liveEvent({
    minute: 70,
    homeGoals: 1,
    awayGoals: 0,
    liveStats: {
      home: { xg: 1.0, shotsOnTarget: 4, totalShots: 10, dangerousAttacks: 31, corners: 4, possession: 55, redCards: 0 },
      away: { xg: 0.5, shotsOnTarget: 2, totalShots: 7, dangerousAttacks: 21, corners: 2, possession: 45, redCards: 0 }
    }
  }));
  assert.equal(radar.allowed, true);
  assert.equal(radar.dominantSide, 'home');
  assert.ok(radar.momentumScore >= 58);
  assert.ok(radar.signalCount >= 2);
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'total_goals_live'));
});

test('does not promote an immature early LIVE snapshot into asian handicap review', () => {
  const radar = buildLiveRadar(liveEvent({
    minute: 13,
    liveStats: {
      home: { xg: 0.22, shotsOnTarget: 1, totalShots: 1, dangerousAttacks: 12, corners: 2, possession: 70, redCards: 0 },
      away: { xg: 0.01, shotsOnTarget: 0, totalShots: 0, dangerousAttacks: 2, corners: 0, possession: 30, redCards: 0 }
    }
  }));
  assert.equal(radar.dominantSide, 'home');
  assert.ok(radar.momentumScore >= 68);
  assert.ok(radar.signalCount >= 4);
  assert.equal(radar.recommendedMarkets.some(item => item.market === 'asian_handicap_live'), false);
});

test('fails closed when live statistics are missing', () => {
  const radar = buildLiveRadar(liveEvent({ liveStats: null }));
  assert.equal(radar.allowed, false);
  assert.deepEqual(radar.blockers, ['LIVE_STATS_MISSING']);
});

// 2026-08-31 (commit 760d7510, "Recover Bet365-matched LIVE fixtures with partial stats"):
// 'LIVE_STATS_MISSING' is now also set in blockers (alongside the LIVE_STATS_INSUFFICIENT
// advisory) for insufficient-but-present stats, not just fully-missing ones -- this is the
// exact signal live-radar-verified-scan.js's needsLiveStatisticsRecovery() checks for to retry
// fetching statistics, and ceo-live-candidate-feedback.js's candidateBlockers() surfaces it as
// an accurate diagnostic. `allowed` staying true (not a hard pipeline abort) is the actual
// "no new publishability veto" this test protects.
test('reports insufficient coverage without adding a new publishability veto', () => {
  const radar = buildLiveRadar(liveEvent({ liveStats: { home: { shotsOnTarget: 3 }, away: { shotsOnTarget: 1 } } }));
  assert.equal(radar.allowed, true);
  assert.deepEqual(radar.blockers, ['LIVE_STATS_MISSING']);
  assert.deepEqual(radar.advisories, ['LIVE_STATS_INSUFFICIENT']);
  assert.equal(radar.suggestedThesis, null);
  assert.equal(radar.marketCoverage.completeForPick, false);
});

// A market recommendation requiring a dominant side (which team, not just how much action) can
// never be manufactured without real directional momentum -- these are the only ones checked
// here. next_goal/team_to_score/total_goals_live/first_half_total_goals_live/btts_live/
// asian_handicap_live all require knowing which side to back.
const DIRECTIONAL_MARKETS = ['next_goal', 'team_to_score', 'total_goals_live', 'first_half_total_goals_live', 'btts_live', 'asian_handicap_live'];

// 2026-09-12 (1ba8df3d, "allow market-specific pace signals with partial stats"): corners_live/
// shots_live/cards_live can also fire as non-directional TOTALS candidates from real aggregate
// match pace alone (marketSpecificPaceSignal:true, momentumScore/confidence null) -- a busy,
// evenly-matched game is a legitimate reason to review an Over corners/shots line even with zero
// directional advantage. This never fabricates a thesis (suggestedThesis/dominantSide-driven
// direction) and never auto-publishes: every candidate here still requires a real Bet365 quote
// and human review (PENDING_MARKET_QUOTE, bet365Required, humanReviewRequired all true).
test('does not manufacture a directional thesis or market recommendation without meaningful momentum', () => {
  const balanced = liveEvent({
    liveStats: {
      home: { xg: 0.8, shotsOnTarget: 3, totalShots: 8, dangerousAttacks: 24, corners: 3, possession: 50 },
      away: { xg: 0.8, shotsOnTarget: 3, totalShots: 8, dangerousAttacks: 24, corners: 3, possession: 50 }
    }
  });
  const radar = buildLiveRadar(balanced);
  assert.equal(radar.allowed, true);
  assert.equal(radar.suggestedThesis, null);
  assert.equal(radar.dominantSide, null);
  assert.ok(radar.advisories.includes('LIVE_MOMENTUM_INSUFFICIENT'));
  assert.ok(radar.recommendedMarkets.every(item => !DIRECTIONAL_MARKETS.includes(item.market)), 'only non-directional pace-based totals markets may appear, never a directional one');
  assert.ok(radar.recommendedMarkets.every(item => item.evidence.marketSpecificPaceSignal === true && item.confidence === null), 'every surviving candidate must be pace-based evidence, never a fabricated momentum-driven one');
  assert.ok(radar.recommendedMarkets.every(item => item.status === 'PENDING_MARKET_QUOTE' && item.bet365Required === true && item.humanReviewRequired === true));
});

test('does not promote a one-signal anomaly into a directional candidate', () => {
  const radar = buildLiveRadar(liveEvent({
    liveStats: {
      home: { xg: 1.6, shotsOnTarget: 2, totalShots: 7, dangerousAttacks: 20, corners: 3, possession: 50 },
      away: { xg: 0.2, shotsOnTarget: 2, totalShots: 7, dangerousAttacks: 20, corners: 3, possession: 50 }
    }
  }));
  assert.ok(radar.signalCount < 2);
  assert.equal(radar.suggestedThesis, null);
  assert.ok(radar.recommendedMarkets.every(item => !DIRECTIONAL_MARKETS.includes(item.market)), 'only non-directional pace-based totals markets may appear, never a directional one');
  assert.ok(radar.recommendedMarkets.every(item => item.evidence.marketSpecificPaceSignal === true && item.confidence === null), 'every surviving candidate must be pace-based evidence, never a fabricated momentum-driven one');
});

test('is neutral for prematch events', () => {
  const radar = buildLiveRadar({ status: 'PRE_MATCH' });
  assert.equal(radar.applicable, false);
  assert.equal(radar.allowed, true);
});
