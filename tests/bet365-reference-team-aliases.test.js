const test = require('node:test');
const assert = require('node:assert/strict');
const { compatibleTeam, sameFixture, joinBet365Feed } = require('../src/ingestion/bet365-reference-joiner');

const kickoff = '2026-07-15T19:00:00.000Z';
const nowMs = Date.parse('2026-07-15T12:25:00.000Z');

function opportunity(homeTeam, awayTeam, selection = 'home') {
  return {
    eventId: `${homeTeam}-${awayTeam}-${selection}`,
    homeTeam,
    awayTeam,
    kickoff,
    market: 'match_winner',
    selection,
    availableOdds: []
  };
}

function event(id, homeTeam, awayTeam) {
  return {
    id,
    homeTeam,
    awayTeam,
    startsAt: kickoff,
    odds: [
      { bookmaker: 'Bet365', market: 'match_winner', selection: 'home', decimalOdd: 2.1, timestamp: '2026-07-15T12:24:30.000Z' },
      { bookmaker: 'Bet365', market: 'match_winner', selection: 'draw', decimalOdd: 3.2, timestamp: '2026-07-15T12:24:30.000Z' },
      { bookmaker: 'Bet365', market: 'match_winner', selection: 'away', decimalOdd: 3.4, timestamp: '2026-07-15T12:24:30.000Z' }
    ]
  };
}

test('accepts conservative geographic suffix aliases used by providers', () => {
  assert.equal(compatibleTeam('FC Kairat', 'FC Kairat Almaty'), true);
  assert.equal(compatibleTeam('KF Egnatia', 'KF Egnatia Rrogozhine'), true);
  assert.equal(compatibleTeam('Petrocub Hîncești', 'Petrocub Hincesti'), true);
});

test('keeps orientation and kickoff constraints', () => {
  assert.equal(sameFixture(opportunity('FC Kairat', 'FK Sutjeska Nikšić'), event('x', 'FK Sutjeska Niksic', 'FC Kairat Almaty')), false);
});

test('rejects matches based only on generic tokens', () => {
  assert.equal(compatibleTeam('Manchester City', 'Birmingham City'), false);
  assert.equal(compatibleTeam('United FC', 'City United'), false);
});

test('joins all selections for Kairat and Egnatia provider aliases', () => {
  const opportunities = [
    opportunity('FK Sutjeska Nikšić', 'FC Kairat', 'home'),
    opportunity('FK Sutjeska Nikšić', 'FC Kairat', 'draw'),
    opportunity('FK Sutjeska Nikšić', 'FC Kairat', 'away'),
    opportunity('KF Egnatia', 'Petrocub Hîncești', 'home'),
    opportunity('KF Egnatia', 'Petrocub Hîncești', 'draw'),
    opportunity('KF Egnatia', 'Petrocub Hîncești', 'away')
  ];
  const feed = {
    source: 'odds-api-io-bet365',
    events: [
      event('72156792', 'FK Sutjeska Niksic', 'FC Kairat Almaty'),
      event('72156798', 'KF Egnatia Rrogozhine', 'Petrocub Hincesti')
    ]
  };
  const result = joinBet365Feed(opportunities, feed, nowMs);
  assert.equal(result.joined, 6);
  assert.equal(result.unmatched, 0);
});
