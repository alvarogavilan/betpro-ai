const test = require('node:test');
const assert = require('node:assert/strict');
const { joinBet365Feed } = require('../src/ingestion/bet365-reference-joiner');

const nowMs = Date.parse('2026-07-16T08:00:00.000Z');
const kickoff = '2026-07-16T18:00:00.000Z';
const quoteTimestamp = '2026-07-16T07:55:00.000Z';

test('preserves startsAt when validating a matched Bet365 reference', () => {
  const opportunity = {
    eventId: 'event-1',
    homeTeam: 'Home FC',
    awayTeam: 'Away FC',
    startsAt: kickoff,
    market: 'match_winner',
    selection: 'home',
    availableOdds: [
      { bookmaker: 'Peer One', decimalOdd: 1.95 },
      { bookmaker: 'Peer Two', decimalOdd: 1.97 }
    ]
  };
  const feed = {
    source: 'odds-api-io-bet365',
    events: [{
      id: 'bet365-event',
      homeTeam: 'Home FC',
      awayTeam: 'Away FC',
      startsAt: kickoff,
      odds: [{
        bookmaker: 'Bet365',
        market: 'match_winner',
        selection: 'home',
        decimalOdd: 1.91,
        timestamp: quoteTimestamp
      }]
    }]
  };

  const result = joinBet365Feed([opportunity], feed, nowMs);

  assert.equal(result.joined, 1);
  assert.equal(result.unmatched, 0);
  assert.equal(result.opportunities[0].bet365Reference.kickoff, kickoff);
  assert.equal(result.opportunities[0].bet365Reference.bookmaker, 'Bet365');
  assert.equal(result.opportunities[0].bet365JoinDiagnostics, undefined);
});
