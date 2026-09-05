import test from 'node:test';
import assert from 'node:assert/strict';
import normalizer from '../../src/ingestion/bet365-market-normalizer.js';

const { canonicalFamily, canonicalPeriod, canonicalSelection, normalizeBet365MarketRows, teamNameSelection } = normalizer;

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

// 2026-09-05 (CTO P0, real production evidence): real API-Football Asian/European Handicap
// payloads label each outcome with the actual team name plus its signed line (e.g.
// "Real Madrid -0.5"), never the literal "Home"/"Away" words match_winner/1X2 uses --
// canonicalSelection() alone (no fixture context) rejected every one of these as unresolvable,
// so asian_handicap/european_handicap quotes were silently dropped as market_incomplete before
// ever reaching consensus or the independent probability model. This proves the fix.
test('teamNameSelection resolves a real team-name-plus-line label to home/away', () => {
  assert.equal(teamNameSelection('Real Madrid -0.5', { homeTeam: 'Real Madrid', awayTeam: 'Barcelona' }), 'home');
  assert.equal(teamNameSelection('Barcelona +0.5', { homeTeam: 'Real Madrid', awayTeam: 'Barcelona' }), 'away');
  assert.equal(teamNameSelection('Draw', { homeTeam: 'Real Madrid', awayTeam: 'Barcelona' }), null, 'a non-team-prefixed label must not be forced to resolve');
  assert.equal(teamNameSelection('Real Madrid -0.5', {}), null, 'no context supplied -- must not guess');
});

test('normalizeBet365MarketRows resolves real team-name-labeled Asian Handicap selections when context is supplied', () => {
  const markets = [
    { name: 'Asian Handicap', updatedAt: '2026-09-05T15:00:00.000Z', odds: [
      { selection: 'Real Madrid -0.5', odds: '1.95' },
      { selection: 'Barcelona +0.5', odds: '1.90' }
    ] }
  ];
  const withoutContext = normalizeBet365MarketRows(markets);
  assert.equal(withoutContext.some(q => q.selection === 'home' || q.selection === 'away'), false, 'without context, these must still fail to resolve to home/away (no fabricated guess)');

  const withContext = normalizeBet365MarketRows(markets, { context: { homeTeam: 'Real Madrid', awayTeam: 'Barcelona' } });
  assert.equal(withContext.length, 2);
  assert.ok(withContext.find(q => q.selection === 'home' && q.family === 'asian_handicap'));
  assert.ok(withContext.find(q => q.selection === 'away' && q.family === 'asian_handicap'));
});

test('team-name selection resolution never affects markets whose real labels are already literal words (match_winner, totals, etc.)', () => {
  const markets = [
    { name: 'Match Winner', odds: [{ selection: 'Home', odds: '1.8' }, { selection: 'Draw', odds: '3.4' }, { selection: 'Away', odds: '4.2' }] },
    { name: 'Total Goals', odds: [{ line: 2.5, over: '1.9', under: '1.9' }] }
  ];
  const context = { homeTeam: 'Real Madrid', awayTeam: 'Barcelona' };
  const quotes = normalizeBet365MarketRows(markets, { context });
  assert.equal(quotes.find(q => q.family === 'match_winner' && q.selection === 'home')?.decimalOdd, 1.8);
  assert.equal(quotes.find(q => q.family === 'total_goals' && q.selection === 'over')?.line, 2.5);
});

test('canonicalSelection itself is unchanged by this fix (no context parameter added to its signature)', () => {
  assert.equal(canonicalSelection('Home'), 'home');
  assert.equal(canonicalSelection('Real Madrid -0.5'), 'real_madrid_-0.5', 'without family+context awareness, canonicalSelection still falls back to its existing generic slug behavior');
});
