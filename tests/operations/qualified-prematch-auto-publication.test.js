import test from 'node:test';
import assert from 'node:assert/strict';
import { telegramText, xText } from '../../src/operations/qualified-prematch-auto-publication.js';

function record(publicationOverrides = {}) {
  return {
    recordId: 'rec-1',
    publication: {
      homeTeam: 'Independiente', awayTeam: 'San Lorenzo', competition: 'Liga Profesional Argentina',
      market: 'total_goals_over_2_5', selection: 'under', line: 2.5, odds: 1.43, modelProbability: 0.726,
      ...publicationOverrides
    }
  };
}

// 2026-09-14 (real CEO report on this exact pick): "el pick San Lorenzo está mal si lees pone
// under y over encima no queda claro" -- the raw market code "total_goals_over_2_5" (an internal
// taxonomy alias that always contains the word "over" regardless of the real selection) was shown
// verbatim right next to a genuine "under 2.5" selection, producing a visibly self-contradictory
// message.
test('a market code that literally contains "over" no longer contradicts a genuine "under" selection (Telegram)', () => {
  const message = telegramText(record(), 1);
  assert.match(message, /Total de goles/);
  assert.doesNotMatch(message, /over/i);
  assert.match(message, /Menos de 2\.5/);
});

test('a market code that literally contains "over" no longer contradicts a genuine "under" selection (X)', () => {
  const post = xText(record(), 1);
  assert.match(post, /Total de goles/);
  assert.doesNotMatch(post, /over/i);
  assert.match(post, /Menos de 2\.5/);
});

test('an actual "over" selection still reads as "Más de", never the literal English word', () => {
  const message = telegramText(record({ selection: 'over' }), 1);
  assert.match(message, /Más de 2\.5/);
  assert.doesNotMatch(message, /\bover\b/i);
});

test('a plain "total_goals" market (already canonical, no embedded direction) still renders the clear Spanish label', () => {
  const message = telegramText(record({ market: 'total_goals', selection: 'over' }), 1);
  assert.match(message, /Total de goles/);
  assert.match(message, /Más de 2\.5/);
});

test('an unrecognized market code still degrades gracefully to a readable label instead of throwing', () => {
  const message = telegramText(record({ market: 'some_future_market_family', selection: 'yes' }), 1);
  assert.match(message, /some future market family/);
  assert.match(message, /Sí/);
});

test('home/away selections resolve to the real team name, not a raw code', () => {
  const message = telegramText(record({ market: 'match_winner', selection: 'home', line: null }), 1);
  assert.match(message, /Resultado final \(1X2\)/);
  assert.match(message, /Independiente/);
  assert.doesNotMatch(message, /Selección:.*home/i);
});

// 2026-09-14 (real CEO report: "aparecen los picks sin la hora y fecha del evento") -- the
// kickoff was already captured on every record but never rendered in either the Telegram or the
// X message, so a PREMATCH pick gave no clue when the match actually starts.
test('the kickoff date and time are shown in the Telegram message, localized to Madrid time', () => {
  const message = telegramText(record({ kickoff: '2026-09-20T21:00:00.000Z' }), 1);
  assert.match(message, /🕒/);
  assert.match(message, /hora España/);
});

test('the kickoff date and time are shown in the X post', () => {
  const post = xText(record({ kickoff: '2026-09-20T21:00:00.000Z' }), 1);
  assert.match(post, /🕒/);
  assert.match(post, /hora España/);
});

test('a record with no kickoff at all still renders without throwing (no false date is invented)', () => {
  const message = telegramText(record({ kickoff: undefined }), 1);
  assert.doesNotMatch(message, /🕒/);
});
