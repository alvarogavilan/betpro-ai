import test from 'node:test';
import assert from 'node:assert/strict';
import { telegramText, xText, pickDayLabel } from '../../src/operations/qualified-prematch-auto-publication.js';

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
  assert.match(message, /Some Future Market Family/);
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

// 2026-09-14 (real CEO report: "mandas picks como ahora que pone 6 pick del día, y es para
// mañana hay que diferenciar") -- prematch picks are published ahead of kickoff, so a fixed
// "DEL DÍA" label was often wrong when the match itself was scheduled for a later day.
const MADRID_NOON_TODAY = '2026-09-14T12:00:00.000Z';
test('pickDayLabel says "DEL DÍA" when the match kicks off the same Madrid day it is published', () => {
  assert.equal(pickDayLabel('2026-09-14T21:00:00.000Z', Date.parse(MADRID_NOON_TODAY)), 'DEL DÍA');
});
test('pickDayLabel says "DE MAÑANA" when the match kicks off the next Madrid day', () => {
  assert.equal(pickDayLabel('2026-09-15T21:00:00.000Z', Date.parse(MADRID_NOON_TODAY)), 'DE MAÑANA');
});
test('pickDayLabel says "DE PRÓXIMOS DÍAS" when the match is more than a day away', () => {
  assert.equal(pickDayLabel('2026-09-20T21:00:00.000Z', Date.parse(MADRID_NOON_TODAY)), 'DE PRÓXIMOS DÍAS');
});
test('a pick published today for a match tomorrow is labeled "DE MAÑANA" instead of "DEL DÍA" (Telegram)', () => {
  const message = telegramText(record({ kickoff: '2026-09-15T21:00:00.000Z' }), 6, Date.parse(MADRID_NOON_TODAY));
  assert.match(message, /PICK #6 DE MAÑANA/);
  assert.doesNotMatch(message, /PICK #6 DEL DÍA/);
});
test('a pick published today for a match tomorrow is labeled "DE MAÑANA" instead of "DEL DÍA" (X)', () => {
  const post = xText(record({ kickoff: '2026-09-15T21:00:00.000Z' }), 6, Date.parse(MADRID_NOON_TODAY));
  assert.match(post, /#6 DE MAÑANA/);
  assert.doesNotMatch(post, /#6 DEL DÍA/);
});
test('a pick for a match later today still reads "DEL DÍA" (Telegram)', () => {
  const message = telegramText(record({ kickoff: '2026-09-14T21:00:00.000Z' }), 6, Date.parse(MADRID_NOON_TODAY));
  assert.match(message, /PICK #6 DEL DÍA/);
});

// 2026-09-15 (real CEO report: "Ha llegado un pick de tenis de mesa, pero aparece con símbolo de
// un balón de fútbol, y está muy mal redactado, debe tener otro formato al de fútbol"). This is
// the real shape a table-tennis PREMATCH record has (pulled from production via the admin search
// endpoint): market "Totals", selection combining direction+line into one string ("Under 85.5"),
// player names as home/away, and evidence.sporting.sport === 'table_tennis'.
function tableTennisRecord(publicationOverrides = {}) {
  return {
    recordId: 'tt-rec-1',
    publication: {
      homeTeam: 'Spanik, Tibor', awayTeam: 'Strowski, Karol', competition: 'International - TT Elite Series',
      market: 'Totals', selection: 'Under 85.5', line: 85.5, odds: 1.833, modelProbability: 0.6418,
      evidence: { sporting: { sport: 'table_tennis' } },
      ...publicationOverrides
    }
  };
}
test('a real table-tennis pick shows the table-tennis emoji, never the football ball (Telegram)', () => {
  const message = telegramText(tableTennisRecord(), 1);
  assert.match(message, /🏓 <b>Spanik, Tibor vs Strowski, Karol<\/b>/);
  assert.doesNotMatch(message, /⚽/);
});
test('a real table-tennis "Totals" market and "Under 85.5" selection render in Spanish, never raw English (Telegram)', () => {
  const message = telegramText(tableTennisRecord(), 1);
  assert.match(message, /Total de puntos/);
  assert.match(message, /Menos de 85\.5/);
  assert.doesNotMatch(message, /\bUnder\b|\bTotals\b/);
});
test('a real table-tennis pick shows the table-tennis emoji and Spanish labels on X too', () => {
  const post = xText(tableTennisRecord(), 1);
  assert.match(post, /🏓/);
  assert.doesNotMatch(post, /⚽/);
  assert.match(post, /Total de puntos/);
  assert.match(post, /Menos de 85\.5/);
});
test('an esports pick (sport evidence "esports") also gets its own emoji instead of the football ball', () => {
  const esportsRecord = { recordId: 'es-rec-1', publication: { homeTeam: 'Team Alpha', awayTeam: 'Team Beta', competition: 'ESL Battle football', market: 'Totals', selection: 'Over 3.5', line: 3.5, odds: 1.9, modelProbability: 0.6, evidence: { sporting: { sport: 'esports' } } } };
  const message = telegramText(esportsRecord, 1);
  assert.match(message, /🎮/);
  assert.doesNotMatch(message, /⚽/);
});

// 2026-09-15 (real CEO report, table tennis AND football pick #4 alike: "no veo muy claro e
// identificado las explicaciones viene todo junto y mezclado" / "no claro y conciso, separado y
// bien explicado"). This is the real shape a rapid-sports proposal carries (sportsThesis built by
// committeeFor() in rapid-sports-private-review.js -- one dense run-on paragraph mixing teams,
// market, odds, probability, sample size and methodology into a single sentence with no internal
// separation) alongside its own strengths/risks arrays (canonicalRapidSportsPick()'s committee).
// The message must never dump that raw paragraph verbatim; it must show clearly labeled, separated
// sections instead, reusing the exact structure already proven for the private review message.
function denseThesisRecord(publicationOverrides = {}) {
  return {
    recordId: 'tt-rec-2',
    publication: {
      homeTeam: 'Stolfa, Jakub', awayTeam: 'Cermak, Vladimir', competition: 'Czech Republic - Czech Liga Pro',
      market: 'Totals', selection: 'Under 77.5', line: 77.5, odds: 2.0, modelProbability: 0.725,
      evidence: { sporting: { sport: 'table_tennis' }, historical: { samples: 160 }, market: {} },
      sportsThesis: 'Stolfa, Jakub vs Cermak, Vladimir (Czech Republic - Czech Liga Pro), PREMATCH: Under 77.5 en Totals a referencia Bet365 2.00. Probabilidad conservadora 72.5%, muestra histórica 160, observación de mercado de hace 62s. La selección se prioriza por evidencia y probabilidad; el EV se usa solo como control para evitar precio matemáticamente negativo.',
      strengths: ['Observación real del mirror Bet365 dentro de la ventana de frescura.', 'Probabilidad conservadora respaldada por histórico train/holdout.'],
      risks: ['La estimación estadística puede fallar aunque el histórico esté validado.'],
      ...publicationOverrides
    }
  };
}
test('the dense upstream sportsThesis paragraph is never dumped verbatim into the message', () => {
  const message = telegramText(denseThesisRecord(), 4);
  assert.doesNotMatch(message, /a referencia Bet365 2\.00\. Probabilidad conservadora/);
  assert.doesNotMatch(message, /observación de mercado de hace/);
});
test('the message instead shows clearly labeled, separated evidence and risk sections', () => {
  const message = telegramText(denseThesisRecord(), 4);
  assert.match(message, /✅ <b>POR QUÉ NOS GUSTA<\/b>/);
  assert.match(message, /• Observación real del mirror Bet365 dentro de la ventana de frescura\./);
  assert.match(message, /⚠️ <b>RIESGO PRINCIPAL<\/b>/);
  assert.match(message, /La estimación estadística puede fallar aunque el histórico esté validado\./);
});
test('the same separated structure applies to a football pick, not just table tennis/esports', () => {
  const footballRecord = {
    recordId: 'fb-rec-4',
    publication: {
      homeTeam: 'Sassuolo', awayTeam: 'Juventus', competition: 'Serie A - Italy',
      market: 'asian_handicap', selection: 'away', line: 0.75, odds: 1.8, modelProbability: 0.737,
      sportsThesis: 'Sassuolo vs Juventus (Serie A - Italy): away en asian_handicap a referencia Bet365 1.80. Modelo deportivo independiente: 1.4-1.1 goles esperados, probabilidad deportiva 70% y probabilidad híbrida 73.7% para away.',
      strengths: ['Juventus llega con mejor forma reciente como visitante.'],
      risks: ['Sassuolo puede aprovechar el factor local para reducir la diferencia.']
    }
  };
  const message = telegramText(footballRecord, 4);
  assert.doesNotMatch(message, /probabilidad deportiva 70% y probabilidad híbrida/);
  assert.match(message, /✅ <b>POR QUÉ NOS GUSTA<\/b>/);
  assert.match(message, /⚠️ <b>RIESGO PRINCIPAL<\/b>/);
});
