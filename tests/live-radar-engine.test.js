const test = require('node:test');
const assert = require('node:assert/strict');
const { buildLiveRadar } = require('../src/intelligence/live-radar-engine');

function liveEvent(overrides = {}) {
  return {
    status: 'IN_PROGRESS',
    minute: 62,
    homeTeam: 'Alpha',
    awayTeam: 'Beta',
    liveStats: {
      home: { xg: 1.7, shotsOnTarget: 7, totalShots: 14, dangerousAttacks: 42, corners: 8, possession: 61, redCards: 0 },
      away: { xg: 0.4, shotsOnTarget: 2, totalShots: 6, dangerousAttacks: 18, corners: 2, possession: 39, redCards: 0 }
    },
    ...overrides
  };
}

test('builds a suggested live thesis and alternative market candidates from observable dominance', () => {
  const radar = buildLiveRadar(liveEvent());
  assert.equal(radar.applicable, true);
  assert.equal(radar.allowed, true);
  assert.equal(radar.dominantSide, 'home');
  assert.ok(radar.momentumScore >= 60);
  assert.match(radar.suggestedThesis, /Alpha/);
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'next_goal'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'total_goals_live'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'corners_live'));
});

test('fails closed when live statistics are missing', () => {
  const radar = buildLiveRadar(liveEvent({ liveStats: null }));
  assert.equal(radar.allowed, false);
  assert.deepEqual(radar.blockers, ['LIVE_STATS_MISSING']);
});

test('reports insufficient coverage without adding a new publishability veto', () => {
  const radar = buildLiveRadar(liveEvent({ liveStats: { home: { shotsOnTarget: 3 }, away: { shotsOnTarget: 1 } } }));
  assert.equal(radar.allowed, true);
  assert.deepEqual(radar.blockers, []);
  assert.deepEqual(radar.advisories, ['LIVE_STATS_INSUFFICIENT']);
  assert.equal(radar.suggestedThesis, null);
});

test('does not manufacture a thesis or market recommendation without meaningful momentum', () => {
  const balanced = liveEvent({
    liveStats: {
      home: { xg: 0.8, shotsOnTarget: 3, totalShots: 8, dangerousAttacks: 24, corners: 3, possession: 50 },
      away: { xg: 0.8, shotsOnTarget: 3, totalShots: 8, dangerousAttacks: 24, corners: 3, possession: 50 }
    }
  });
  const radar = buildLiveRadar(balanced);
  assert.equal(radar.allowed, true);
  assert.equal(radar.suggestedThesis, null);
  assert.ok(radar.advisories.includes('LIVE_MOMENTUM_INSUFFICIENT'));
  assert.deepEqual(radar.recommendedMarkets, []);
});

test('is neutral for prematch events', () => {
  const radar = buildLiveRadar({ status: 'PRE_MATCH' });
  assert.equal(radar.applicable, false);
  assert.equal(radar.allowed, true);
});
