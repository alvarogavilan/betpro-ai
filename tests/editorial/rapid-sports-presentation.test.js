import test from 'node:test';
import assert from 'node:assert/strict';
import { detectRapidSport, rapidSportEmoji, rapidSportMarketLabel, rapidSportSelectionLabel } from '../../src/editorial/rapid-sports-presentation.js';

// 2026-09-15 (real CEO report: "Ha llegado un pick de tenis de mesa, pero aparece con símbolo de
// un balón de fútbol, y está muy mal redactado, debe tener otro formato al de fútbol"). Real
// production record shapes pulled via the admin search endpoint drive these tests.

test('detectRapidSport reads the authoritative evidence.sporting.sport field first', () => {
  assert.equal(detectRapidSport({ evidence: { sporting: { sport: 'table_tennis' } } }), 'TABLE_TENNIS');
  assert.equal(detectRapidSport({ evidence: { sporting: { sport: 'esports' } } }), 'ESPORTS');
});

test('detectRapidSport falls back to a competition-name heuristic when the authoritative field is absent', () => {
  assert.equal(detectRapidSport({ competition: 'International - TT Elite Series' }), 'TABLE_TENNIS');
  assert.equal(detectRapidSport({ competition: 'ESL Counter-Strike Major' }), 'ESPORTS');
});

test('detectRapidSport defaults to FOOTBALL for anything not recognized as rapid sports', () => {
  assert.equal(detectRapidSport({ competition: 'La Liga' }), 'FOOTBALL');
  assert.equal(detectRapidSport({}), 'FOOTBALL');
});

test('rapidSportEmoji gives each sport its own real emoji, never the football ball for non-football', () => {
  assert.equal(rapidSportEmoji('FOOTBALL'), '⚽');
  assert.equal(rapidSportEmoji('TABLE_TENNIS'), '🏓');
  assert.equal(rapidSportEmoji('ESPORTS'), '🎮');
});

test('rapidSportMarketLabel translates the real odds-api.io "Totals" market per sport, never a raw English label', () => {
  assert.equal(rapidSportMarketLabel('TABLE_TENNIS', 'Totals'), 'Total de puntos');
  assert.equal(rapidSportMarketLabel('ESPORTS', 'Totals'), 'Total de mapas/puntos');
  assert.equal(rapidSportMarketLabel('FOOTBALL', 'Totals'), null, 'football has its own established dictionary and must never be overridden here');
});

test('rapidSportMarketLabel returns null for a market it does not recognize, never a guessed label', () => {
  assert.equal(rapidSportMarketLabel('TABLE_TENNIS', 'SomeFutureMarket'), null);
});

test('rapidSportSelectionLabel parses the real combined "Under 85.5" / "Over 52.5" shape into Spanish', () => {
  assert.equal(rapidSportSelectionLabel('Under 85.5'), 'Menos de 85.5');
  assert.equal(rapidSportSelectionLabel('Over 52.5'), 'Más de 52.5');
});

test('rapidSportSelectionLabel returns null for a real handicap selection (a player name), never mangling it', () => {
  assert.equal(rapidSportSelectionLabel('Spanik, Tibor'), null);
  assert.equal(rapidSportSelectionLabel('Spanik, Tibor -1.5'), null);
});
