import test from 'node:test';
import assert from 'node:assert/strict';
import normalizer from '../../src/ingestion/bet365-market-normalizer.js';

const { canonicalFamily, canonicalPeriod, normalizeBet365MarketRows } = normalizer;

test('detects full match, first half, second half and live periods', () => {
  assert.equal(canonicalPeriod('Total Cards 1st Half'), 'first_half');
  assert.equal(canonicalPeriod('Second Half Asian Corners'), 'second_half');
  assert.equal(canonicalPeriod('Live Total Goals'), 'live');
  assert.equal(canonicalPeriod('Match Winner'), 'full_match');
});

test('detects expanded football market families', () => {
  const cases = [
    ['Both Teams To Score', 'btts'],
    ['First Half Total Goals', 'total_goals'],
    ['Second Half Team Total Goals Home', 'team_total_goals'],
    ['Asian Handicap', 'asian_handicap'],
    ['First Half Asian Corners', 'asian_corners'],
    ['Second Half Total Cards', 'total_cards'],
    ['Team Shots on Target Home', 'team_shots_on_target'],
    ['Player Shots on Target', 'player_shots_on_target'],
    ['Anytime Goalscorer', 'player_goals'],
    ['Draw No Bet', 'draw_no_bet'],
    ['Correct Score', 'correct_score']
  ];
  for (const [label, expected] of cases) assert.equal(canonicalFamily(label), expected, label);
});

test('normalizes periods, lines, teams and players without losing Bet365 identity', () => {
  const markets = [
    { name:'First Half Total Goals', updatedAt:'2026-07-20T15:00:00.000Z', odds:[{ line:1.5, over:'1.90', under:'1.95' }] },
    { name:'Second Half Asian Corners', updatedAt:'2026-07-20T15:00:00.000Z', odds:[{ selection:'home', handicap:-1.5, odds:'2.05' }] },
    { name:'First Half Total Cards', updatedAt:'2026-07-20T15:00:00.000Z', odds:[{ total:2.5, over:'1.85', under:'2.00' }] },
    { name:'Player Shots on Target', updatedAt:'2026-07-20T15:00:00.000Z', odds:[{ player:'Isco', selection:'over', line:0.5, odds:'1.72' }] }
  ];
  const quotes = normalizeBet365MarketRows(markets);
  assert.equal(quotes.some(q => q.family==='total_goals' && q.period==='first_half' && q.selection==='over' && q.line===1.5), true);
  assert.equal(quotes.some(q => q.family==='asian_corners' && q.period==='second_half' && q.selection==='home' && q.line===-1.5), true);
  assert.equal(quotes.some(q => q.family==='total_cards' && q.period==='first_half' && q.selection==='under' && q.line===2.5), true);
  assert.equal(quotes.some(q => q.family==='player_shots_on_target' && q.player==='Isco' && q.line===0.5), true);
  assert.equal(quotes.every(q => q.bookmaker==='Bet365'), true);
});
