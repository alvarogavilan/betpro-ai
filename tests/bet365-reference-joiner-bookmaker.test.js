const test = require('node:test');
const assert = require('node:assert/strict');
const { joinBet365Feed } = require('../src/ingestion/bet365-reference-joiner');

const nowMs = Date.parse('2026-07-15T11:17:00.000Z');
const kickoff = '2026-07-15T19:00:00.000Z';
const opportunity = {
  eventId: 'the-odds-event',
  homeTeam: 'England',
  awayTeam: 'Argentina',
  kickoff,
  market: 'match_winner',
  selection: 'home',
  availableOdds: []
};

test('reference join ignores peer quote and selects matching Bet365 quote', () => {
  const feed = {
    source: 'odds-api-io-bet365',
    events: [{
      id: 'bet365-event',
      homeTeam: 'England',
      awayTeam: 'Argentina',
      startsAt: kickoff,
      odds: [
        { bookmaker: 'Peer One', market: 'match_winner', selection: 'home', decimalOdd: 2.2, timestamp: '2026-07-15T11:16:30.000Z' },
        { bookmaker: 'Bet365', market: 'match_winner', selection: 'home', decimalOdd: 2.1, timestamp: '2026-07-15T11:16:30.000Z' }
      ]
    }]
  };

  const result = joinBet365Feed([opportunity], feed, nowMs);
  assert.equal(result.joined, 1);
  assert.equal(result.unmatched, 0);
  assert.equal(result.opportunities[0].bet365Reference.bookmaker, 'Bet365');
  assert.equal(result.opportunities[0].bet365Reference.decimalOdd, 2.1);
});
