import test from 'node:test';
import assert from 'node:assert/strict';
import { POINT_CASH_REWARD_MILLIONS, STANDARD_FORMATIONS, optimizeLineup, analyzeMarket, buildDailyPlan } from '../src/fantasy/fantasy-manager-engine.js';

function squad() {
  return [
    { id: 'g1', name: 'GK1', position: 'GK', expectedPoints: 5, marketValue: 4 },
    { id: 'g2', name: 'GK2', position: 'GK', expectedPoints: 3, marketValue: 2 },
    { id: 'd1', name: 'D1', position: 'DEF', expectedPoints: 7, marketValue: 6 },
    { id: 'd2', name: 'D2', position: 'DEF', expectedPoints: 6, marketValue: 5 },
    { id: 'd3', name: 'D3', position: 'DEF', expectedPoints: 5, marketValue: 4 },
    { id: 'd4', name: 'D4', position: 'DEF', expectedPoints: 4, marketValue: 3 },
    { id: 'd5', name: 'D5', position: 'DEF', expectedPoints: 2, marketValue: 4, startProbability: 0.4, priceTrend1dPct: -4, priceTrend3dPct: -6, priceTrend7dPct: -7 },
    { id: 'm1', name: 'M1', position: 'MID', expectedPoints: 9, marketValue: 10 },
    { id: 'm2', name: 'M2', position: 'MID', expectedPoints: 8, marketValue: 8 },
    { id: 'm3', name: 'M3', position: 'MID', expectedPoints: 7, marketValue: 7 },
    { id: 'm4', name: 'M4', position: 'MID', expectedPoints: 6, marketValue: 6 },
    { id: 'm5', name: 'M5', position: 'MID', expectedPoints: 5, marketValue: 5 },
    { id: 'f1', name: 'F1', position: 'FWD', expectedPoints: 10, marketValue: 14 },
    { id: 'f2', name: 'F2', position: 'FWD', expectedPoints: 8, marketValue: 10 },
    { id: 'f3', name: 'F3', position: 'FWD', expectedPoints: 6, marketValue: 8 }
  ];
}

test('contains only the seven standard formations', () => {
  assert.deepEqual(STANDARD_FORMATIONS.map(item => item.name).sort(), ['3-4-3','3-5-2','4-3-3','4-4-2','4-5-1','5-3-2','5-4-1'].sort());
});

test('uses the official 100k euro reward per point in economic projections', () => {
  assert.equal(POINT_CASH_REWARD_MILLIONS, 0.1);
  const result = optimizeLineup({ players: squad(), balance: 1 });
  assert.equal(result.expectedCashReward, Number((result.safeExpectedPoints * 0.1).toFixed(2)));
});

test('optimizes a valid standard XI without premium concepts', () => {
  const result = optimizeLineup({ players: squad(), balance: 1 });
  assert.equal(result.ok, true);
  assert.equal(result.mode, 'STANDARD');
  assert.equal(result.lineup.length, 11);
  assert.equal('captain' in result, false);
  assert.equal('bench' in result, false);
  assert.match(result.formation, /^\d-\d-\d$/);
});

test('negative balance blocks the lineup recommendation', () => {
  const result = optimizeLineup({ players: squad(), balance: -0.01 });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'NEGATIVE_BALANCE');
});

test('market analysis respects buying power and identifies weak assets', () => {
  const result = analyzeMarket({
    squad: squad(),
    balance: 3,
    reserve: 0.1,
    market: [
      { id: 'x1', name: 'Target', position: 'DEF', expectedPoints: 7.5, marketValue: 5, priceTrend1dPct: 3, priceTrend3dPct: 4, priceTrend7dPct: 5 },
      { id: 'x2', name: 'Too Expensive', position: 'FWD', expectedPoints: 12, marketValue: 100, priceTrend1dPct: 8 }
    ]
  });
  assert.equal(result.ok, true);
  assert.ok(result.sell.some(player => player.id === 'd5'));
  assert.ok(result.buy.some(player => player.id === 'x1'));
  assert.ok(!result.buy.some(player => player.id === 'x2'));
  assert.ok(result.buy.every(player => player.maxBid <= result.buyingPower));
  assert.ok(result.buy.every(player => player.expectedCashReward >= 0));
});

test('daily plan combines sales, reinvestment and the recommended XI', () => {
  const result = buildDailyPlan({
    squad: squad(),
    balance: 3,
    reserve: 0.1,
    market: [{ id: 'x1', name: 'Target', position: 'DEF', expectedPoints: 7.5, marketValue: 5, priceTrend1dPct: 3, priceTrend3dPct: 4, priceTrend7dPct: 5 }]
  });
  assert.equal(result.mode, 'STANDARD');
  assert.equal(result.pointCashRewardMillions, 0.1);
  assert.ok(result.priorities.some(item => item.action === 'SET_LINEUP'));
  assert.ok(result.priorities.some(item => item.action === 'BUY'));
});
