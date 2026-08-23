import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizeLineup, analyzeMarket } from '../src/fantasy/fantasy-manager-engine.js';

function squad() {
  return [
    { id: 'g1', name: 'GK1', position: 'GK', expectedPoints: 5, marketValue: 4 },
    { id: 'g2', name: 'GK2', position: 'GK', expectedPoints: 3, marketValue: 2 },
    { id: 'd1', name: 'D1', position: 'DEF', expectedPoints: 7, marketValue: 6 },
    { id: 'd2', name: 'D2', position: 'DEF', expectedPoints: 6, marketValue: 5 },
    { id: 'd3', name: 'D3', position: 'DEF', expectedPoints: 5, marketValue: 4 },
    { id: 'd4', name: 'D4', position: 'DEF', expectedPoints: 4, marketValue: 3 },
    { id: 'd5', name: 'D5', position: 'DEF', expectedPoints: 2, marketValue: 4, startProbability: 0.4, priceTrendPct: -5 },
    { id: 'm1', name: 'M1', position: 'MID', expectedPoints: 9, marketValue: 10 },
    { id: 'm2', name: 'M2', position: 'MID', expectedPoints: 8, marketValue: 8 },
    { id: 'm3', name: 'M3', position: 'MID', expectedPoints: 7, marketValue: 7 },
    { id: 'm4', name: 'M4', position: 'MID', expectedPoints: 6, marketValue: 6 },
    { id: 'm5', name: 'M5', position: 'MID', expectedPoints: 5, marketValue: 5 },
    { id: 'm6', name: 'M6', position: 'MID', expectedPoints: 4, marketValue: 4 },
    { id: 'f1', name: 'F1', position: 'FWD', expectedPoints: 10, marketValue: 14 },
    { id: 'f2', name: 'F2', position: 'FWD', expectedPoints: 8, marketValue: 10 },
    { id: 'f3', name: 'F3', position: 'FWD', expectedPoints: 6, marketValue: 8 },
    { id: 'f4', name: 'F4', position: 'FWD', expectedPoints: 5, marketValue: 5 }
  ];
}

test('optimizes a valid standard XI', () => {
  const result = optimizeLineup({ players: squad(), balance: 1, premium: false });
  assert.equal(result.ok, true);
  assert.equal(result.lineup.length, 11);
  assert.equal(result.captain, null);
  assert.equal(result.bench.length, 0);
  assert.match(result.formation, /^\d-\d-\d$/);
});

test('premium mode selects captain and up to one substitute per position', () => {
  const result = optimizeLineup({ players: squad(), balance: 1, premium: true });
  assert.equal(result.ok, true);
  assert.ok(result.captain);
  assert.equal(result.captain.id, 'f1');
  assert.ok(result.bench.length >= 3);
  assert.equal(new Set(result.bench.map(player => player.position)).size, result.bench.length);
  assert.ok(result.projectedTotalWithCaptain > result.expectedPoints);
});

test('negative balance blocks the lineup recommendation', () => {
  const result = optimizeLineup({ players: squad(), balance: -0.01, premium: false });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'NEGATIVE_BALANCE');
});

test('market analysis respects buying power and identifies weak assets', () => {
  const result = analyzeMarket({
    squad: squad(),
    balance: 3,
    reserve: 0.1,
    market: [
      { id: 'x1', name: 'Target', position: 'DEF', expectedPoints: 7.5, marketValue: 5, priceTrendPct: 4 },
      { id: 'x2', name: 'Too Expensive', position: 'FWD', expectedPoints: 12, marketValue: 100, priceTrendPct: 8 }
    ]
  });
  assert.equal(result.ok, true);
  assert.ok(result.sell.some(player => player.id === 'd5'));
  assert.ok(result.buy.some(player => player.id === 'x1'));
  assert.ok(!result.buy.some(player => player.id === 'x2'));
  assert.ok(result.buy.every(player => player.maxBid <= result.buyingPower));
});
