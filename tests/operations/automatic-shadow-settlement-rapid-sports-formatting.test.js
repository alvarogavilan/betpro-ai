import test from 'node:test';
import assert from 'node:assert/strict';
import { settlementMessage, settlementXText } from '../../src/operations/automatic-shadow-settlement.js';

// 2026-09-15 (real CEO report: "aparece hasta el balón de fútbol" -- the settlement/result
// message for a table-tennis pick still rendered the hardcoded football emoji and vocabulary).
// PR #1550 fixed the initial pick-publication messages (qualified-prematch-auto-publication.js,
// private-telegram-pick-admin.js) but never touched the RESULT message builders here, which had
// their own separate, independent ⚽ hardcode.

function tableTennisRecord(overrides = {}) {
  return {
    recordId: 'rec-1', pickNumber: 3, odds: 1.91,
    publication: {
      homeTeam: 'Stefek, Martin', awayTeam: 'Dolezal, Vaclav', market: 'Totals', selection: 'Over 56.5', line: 56.5,
      evidence: { sporting: { sport: 'table_tennis' } }
    },
    ...overrides
  };
}
function footballRecord(overrides = {}) {
  return {
    recordId: 'rec-2', pickNumber: 1, odds: 1.85,
    publication: { homeTeam: 'Real Madrid', awayTeam: 'Barcelona', market: 'total_goals', selection: 'over', line: 2.5 },
    ...overrides
  };
}

test('settlementMessage uses the table-tennis emoji and vocabulary, never the football ball, for a table-tennis record', () => {
  const message = settlementMessage(tableTennisRecord(), { outcome: 'WON', score: { home: 60, away: 45 }, reason: 'x' });
  assert.match(message, /🏓/);
  assert.doesNotMatch(message, /⚽/);
  assert.match(message, /Total de puntos/);
  assert.match(message, /Más de 56\.5/);
});

test('settlementXText uses the table-tennis emoji and hashtag, never the football ball or #Futbol, for a table-tennis record', () => {
  const content = settlementXText(tableTennisRecord(), { outcome: 'LOST', score: { home: 40, away: 50 }, reason: 'x' });
  assert.match(content, /🏓/);
  assert.doesNotMatch(content, /⚽/);
  assert.match(content, /#TenisDeMesa/);
  assert.doesNotMatch(content, /#Futbol/);
});

test('settlementMessage and settlementXText still render football normally (no regression)', () => {
  const message = settlementMessage(footballRecord(), { outcome: 'WON', score: { home: 2, away: 1 }, reason: 'x' });
  assert.match(message, /⚽/);
  assert.match(message, /Total de goles/);
  const content = settlementXText(footballRecord(), { outcome: 'WON', score: { home: 2, away: 1 }, reason: 'x' });
  assert.match(content, /⚽/);
  assert.match(content, /#Futbol/);
});
