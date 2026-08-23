import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERIODS,
  WEIGHTS,
  CACHE_TTL_SECONDS,
  MAX_CONCURRENT_REQUESTS,
  parseMarketValueHistory,
  calculateMarketTrend,
  marketTrendSignal
} from '../src/fantasy/laliga-fantasy-market-history.js';

test('uses bounded official trend policy', () => {
  assert.deepEqual(PERIODS, [1, 3, 7]);
  assert.deepEqual(WEIGHTS, { 1: 0.4, 3: 0.4, 7: 0.2 });
  assert.equal(MAX_CONCURRENT_REQUESTS, 6);
  assert.equal(CACHE_TTL_SECONDS, 21600);
});

test('normalizes official market value history and ignores malformed rows', () => {
  const history = parseMarketValueHistory([
    { marketValue: 12000000, date: '2026-08-08T10:00:00Z' },
    { marketValue: '10000000', date: '2026-08-05T10:00:00Z' },
    { marketValue: -2, date: '2026-08-07T10:00:00Z' },
    { marketValue: 8000000, date: '2026-08-01T10:00:00Z' },
    { marketValue: 1, date: 'not-a-date' }
  ]);
  assert.equal(history.length, 3);
  assert.equal(history[0].marketValue, 8000000);
  assert.equal(history.at(-1).marketValue, 12000000);
});

test('calculates complete 1d 3d 7d official trend and weighted momentum', () => {
  const result = calculateMarketTrend([
    { marketValue: 8000000, date: '2026-08-01T10:00:00Z' },
    { marketValue: 10000000, date: '2026-08-05T10:00:00Z' },
    { marketValue: 11000000, date: '2026-08-07T10:00:00Z' },
    { marketValue: 12000000, date: '2026-08-08T10:00:00Z' }
  ]);
  assert.equal(result.complete, true);
  assert.equal(result.priceTrend1dPct, 9.09);
  assert.equal(result.priceTrend3dPct, 20);
  assert.equal(result.priceTrend7dPct, 50);
  assert.equal(result.trendMomentum, 21.64);
  assert.equal(result.trendDirection, 'up');
  assert.equal(result.trendSignal, 'rising-confirmed');
});

test('classifies confirmed falling momentum', () => {
  const result = calculateMarketTrend([
    { marketValue: 14000000, date: '2026-08-01T10:00:00Z' },
    { marketValue: 13000000, date: '2026-08-05T10:00:00Z' },
    { marketValue: 12000000, date: '2026-08-07T10:00:00Z' },
    { marketValue: 11000000, date: '2026-08-08T10:00:00Z' }
  ]);
  assert.equal(result.complete, true);
  assert.equal(result.trendDirection, 'down');
  assert.equal(result.trendSignal, 'falling-confirmed');
});

test('does not fabricate a complete trend without enough history', () => {
  const result = calculateMarketTrend([
    { marketValue: 10000000, date: '2026-08-07T10:00:00Z' },
    { marketValue: 10500000, date: '2026-08-08T10:00:00Z' }
  ]);
  assert.equal(result.complete, false);
  assert.equal(result.priceTrend1dPct, 5);
  assert.equal(result.priceTrend3dPct, null);
  assert.equal(result.priceTrend7dPct, null);
  assert.equal(marketTrendSignal(result.periods), 'mixed');
});

test('returns null for invalid history instead of inventing momentum', () => {
  assert.equal(calculateMarketTrend({ elements: [{ marketValue: 0, date: 'bad' }] }), null);
});
