import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPendingReviewMessage, buildDetailedPrivatePickMessage, buildApprovedXContent } from '../../src/operations/private-telegram-pick-admin.js';

// 2026-09-15 (real CEO report: "Ha llegado un pick de tenis de mesa, pero aparece con símbolo de
// un balón de fútbol, y está muy mal redactado, debe tener otro formato al de fútbol. En Twitter
// pasa igual"). This is the exact real shape a live table-tennis pick has in production (pulled
// via the admin search endpoint from a real record): market "Totals", selection combining
// direction+line into one string ("Under 85.5") rather than football's separate selection+line,
// player names as home/away, and evidence.sporting.sport === 'table_tennis' -- the authoritative
// field rapid-sports-private-review.js's sourceEvidence() always stamps on every rapid-sports
// record.
function tableTennisPublication(overrides = {}) {
  return {
    homeTeam: 'Spanik, Tibor', awayTeam: 'Strowski, Karol', competition: 'International - TT Elite Series',
    market: 'Totals', selection: 'Under 85.5', line: 85.5, odds: 1.833, bookmaker: 'Bet365',
    live: true, status: 'LIVE', minute: null, score: null,
    sportsThesis: 'Spanik, Tibor vs Strowski, Karol (International - TT Elite Series), LIVE: Under 85.5 en Totals a referencia Bet365 1.83. Probabilidad conservadora 64.2%, muestra histórica 254, observación de mercado de hace 11s.',
    bet365Verified: true, committeeApproved: true, committee: { approved: true, vetoes: [] },
    expectedValue: 17.6, modelProbability: 0.6418, minimumAcceptableOdd: 0,
    risks: ['La estimación estadística puede fallar aunque el histórico esté validado.'],
    evidence: {
      historical: { sourceModel: 'RAPID_DERIVED_MARKET_EMPIRICAL_V12', samples: 254, evidenceReady: true },
      sporting: { sport: 'table_tennis', format: 'International - TT Elite Series', home: 'Spanik, Tibor', away: 'Strowski, Karol', selection: 'Under 85.5', phase: 'LIVE' },
      market: { bookmaker: 'Bet365', market: 'Totals', selection: 'Under 85.5', line: 85.5, decimalOdd: 1.833 },
      currentTeamNews: { status: 'NOT_APPLICABLE_RAPID_SPORTS' }
    },
    ...overrides
  };
}
function tableTennisRecord(overrides = {}) {
  return { recordId: 'tt-record-1', state: 'SHADOW_PENDING_HUMAN_REVIEW', createdAt: new Date().toISOString(), observedAt: new Date().toISOString(), fixtureId: '74696118', publication: tableTennisPublication(overrides.publication), telegram: { sent: false }, ...overrides };
}

test('a real table-tennis pick shows the table-tennis emoji, never the football ball', () => {
  const message = buildPendingReviewMessage(tableTennisRecord(), tableTennisPublication());
  assert.match(message, /🏓 <b>Spanik, Tibor vs Strowski, Karol<\/b>/);
  assert.doesNotMatch(message, /⚽/);
});

test('a real table-tennis "Totals" market renders in Spanish as points, never the raw English word', () => {
  const message = buildPendingReviewMessage(tableTennisRecord(), tableTennisPublication());
  assert.match(message, /Mercado: Total de puntos/);
  assert.doesNotMatch(message, /Mercado: Totals/i);
});

test('a real table-tennis "Under 85.5" selection renders in Spanish with the real line, never the raw English direction', () => {
  const message = buildPendingReviewMessage(tableTennisRecord(), tableTennisPublication());
  assert.match(message, /Menos de 85\.5/);
  assert.doesNotMatch(message, /\bUnder\b/);
});

test('an "Over" table-tennis selection renders as "Más de", never the raw English word', () => {
  const pub = tableTennisPublication({ selection: 'Over 52.5', line: 52.5 });
  const message = buildPendingReviewMessage(tableTennisRecord(), pub);
  assert.match(message, /Más de 52\.5/);
  assert.doesNotMatch(message, /\bOver\b/);
});

test('the approved (post-human-review) message also uses the table-tennis emoji and Spanish labels', () => {
  const message = buildDetailedPrivatePickMessage(tableTennisRecord(), tableTennisPublication());
  assert.match(message, /🏓/);
  assert.match(message, /Total de puntos/);
  assert.match(message, /Menos de 85\.5/);
  assert.doesNotMatch(message, /⚽/);
});

test('the X/Twitter content for an approved table-tennis pick also uses the table-tennis emoji and Spanish labels, never football wording', () => {
  const content = buildApprovedXContent(tableTennisRecord(), tableTennisPublication());
  assert.match(content, /🏓/);
  assert.doesNotMatch(content, /⚽/);
  assert.match(content, /Total de puntos/);
  assert.match(content, /Menos de 85\.5/);
});

test('a genuine football pick is completely unaffected: still the football ball and football market vocabulary', () => {
  const footballPub = {
    homeTeam: 'Real Betis', awayTeam: 'Villarreal', competition: 'La Liga', market: 'totals', selection: 'over', line: 2.5,
    odds: 1.92, bet365Verified: true, committeeApproved: true, committee: { approved: true, vetoes: [] },
    expectedValue: 5, modelProbability: 0.56, evidence: { sporting: { homeAdvantage: true } }
  };
  const message = buildPendingReviewMessage({ recordId: 'football-1', createdAt: new Date().toISOString() }, footballPub);
  assert.match(message, /⚽ <b>Real Betis vs Villarreal<\/b>/);
  assert.match(message, /Más de 2\.5/);
  assert.doesNotMatch(message, /🏓|🎮/);
});
