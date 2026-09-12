const test = require('node:test');
const assert = require('node:assert/strict');
const {
  normalizeApiFootballLiveStatistics,
  normalizeApiFootballStatus,
  buildApiFootballLiveRadar
} = require('../src/intelligence/api-football-live-radar-adapter');

function fixture() {
  return {
    fixture: { status: { short: '2H', elapsed: 63 } },
    teams: {
      home: { id: 10, name: 'Alpha FC' },
      away: { id: 20, name: 'Beta United' }
    },
    goals: { home: 0, away: 0 }
  };
}

function rows() {
  return [
    {
      team: { id: 20, name: 'Beta United' },
      statistics: [
        { type: 'Shots on Goal', value: 2 },
        { type: 'Total Shots', value: 6 },
        { type: 'Corner Kicks', value: 2 },
        { type: 'Ball Possession', value: '39%' },
        { type: 'expected_goals', value: '0.41' },
        { type: 'Fouls', value: 10 },
        { type: 'Yellow Cards', value: 1 },
        { type: 'Red Cards', value: null }
      ]
    },
    {
      team: { id: 10, name: 'Alpha FC' },
      statistics: [
        { type: 'Shots on Goal', value: 7 },
        { type: 'Total Shots', value: 15 },
        { type: 'Corner Kicks', value: 8 },
        { type: 'Ball Possession', value: '61%' },
        { type: 'expected_goals', value: '1.82' },
        { type: 'Fouls', value: 12 },
        { type: 'Yellow Cards', value: 2 },
        { type: 'Red Cards', value: 0 }
      ]
    }
  ];
}

function cornerOnlyRows() {
  return [
    { team:{ id:10,name:'Alpha FC' }, statistics:[{ type:'Corner Kicks',value:7 }] },
    { team:{ id:20,name:'Beta United' }, statistics:[{ type:'Corner Kicks',value:3 }] }
  ];
}

test('normalizes API-Football in-play status codes', () => {
  assert.equal(normalizeApiFootballStatus('1H'), 'IN_PROGRESS');
  assert.equal(normalizeApiFootballStatus('2H'), 'IN_PROGRESS');
  assert.equal(normalizeApiFootballStatus('ET'), 'IN_PROGRESS');
  assert.equal(normalizeApiFootballStatus('NS'), 'NS');
});

test('maps API-Football team rows to the correct home and away sides regardless of order', () => {
  const stats = normalizeApiFootballLiveStatistics(rows(), fixture());
  assert.equal(stats.home.shotsOnTarget, 7);
  assert.equal(stats.away.shotsOnTarget, 2);
  assert.equal(stats.home.possession, 61);
  assert.equal(stats.away.xg, 0.41);
  assert.equal(stats.home.fouls, 12);
  assert.equal(stats.away.yellowCards, 1);
});

test('builds an expanded quote-gated live radar from provider payloads', () => {
  const radar = buildApiFootballLiveRadar({ fixture: fixture(), statistics: rows() });
  assert.equal(radar.applicable, true);
  assert.equal(radar.allowed, true);
  assert.equal(radar.dominantSide, 'home');
  assert.ok(radar.momentumScore >= 58);
  assert.match(radar.suggestedThesis, /Alpha FC/);
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'next_goal'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'total_goals_live'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'corners_live'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'cards_live'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'btts_live'));
  assert.equal(radar.marketCoverage.completeForPick, false);
  assert.equal(radar.marketCoverage.blocker, 'LIVE_MARKET_QUOTES_REQUIRED');
});

test('keeps a corners LIVE signal alive with complete corner stats even when global metric coverage is below three families', () => {
  const radar = buildApiFootballLiveRadar({ fixture: fixture(), statistics: cornerOnlyRows() });
  assert.equal(radar.applicable, true);
  assert.equal(radar.allowed, true);
  assert.equal(radar.coverage.sufficient, false);
  assert.deepEqual(radar.blockers, []);
  assert.ok(radar.advisories.includes('LIVE_GLOBAL_STATS_INSUFFICIENT_MARKET_SPECIFIC_SIGNAL_ONLY'));
  assert.ok(radar.recommendedMarkets.some(item => item.market === 'corners_live'));
  assert.ok(radar.marketCoverage.signalled.includes('corners_live'));
});

test('fails closed when API-Football returns no live statistics', () => {
  const radar = buildApiFootballLiveRadar({ fixture: fixture(), statistics: [] });
  assert.equal(radar.applicable, true);
  assert.equal(radar.allowed, false);
  assert.deepEqual(radar.blockers, ['LIVE_STATS_MISSING']);
});