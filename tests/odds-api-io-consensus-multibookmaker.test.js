import test from 'node:test';
import assert from 'node:assert/strict';
import adapter from '../src/ingestion/odds-api-io-bet365-adapter.js';

const { fetchOddsApiIoConsensusFeed } = adapter;
const nowMs = Date.parse('2026-07-16T08:00:00.000Z');
const updatedAt = '2026-07-16T07:55:00.000Z';
const candidate = {
  id: 'event-1',
  startsAt: '2026-07-16T18:00:00.000Z',
  homeTeam: 'Home FC',
  awayTeam: 'Away FC',
  competition: 'League A'
};

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return payload; }
  };
}

function moneyline(home, draw, away) {
  return [{ name: 'ML', updatedAt, odds: [{ home, draw, away }] }];
}

test('verifies Bet365 first and then obtains the required multi-bookmaker consensus', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    const bookmakers = new URL(url).searchParams.get('bookmakers');
    if (bookmakers === 'Bet365') {
      return response({ bookmakers: { Bet365: moneyline(1.91, 3.4, 4.2) }, updatedAt });
    }
    return response({
      bookmakers: {
        Bet365: moneyline(1.91, 3.4, 4.2),
        Unibet: moneyline(1.88, 3.5, 4.3),
        Betway: moneyline(1.9, 3.45, 4.25)
      },
      updatedAt
    });
  };

  const feed = await fetchOddsApiIoConsensusFeed({
    BETPRO_ODDS_API_IO_KEY: 'test-key',
    BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS: 'Bet365,Unibet,Betway',
    BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT: 1,
    BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT: 1
  }, fetchImpl, nowMs, [candidate]);

  assert.equal(urls.length, 2);
  assert.equal(new URL(urls[0]).searchParams.get('bookmakers'), 'Bet365');
  assert.equal(new URL(urls[1]).searchParams.get('bookmakers'), 'Bet365,Unibet,Betway');
  assert.equal(feed.events.length, 1);
  assert.equal(new Set(feed.events[0].odds.map((quote) => quote.bookmaker.toLowerCase())).size, 3);
  assert.equal(feed.discovery.eventsAccepted, 1);
  assert.equal(feed.discovery.bet365RequestOnly, false);
  assert.equal(feed.discovery.mode, 'verified_bet365_plus_multibookmaker_consensus');
});

test('never requests consensus or accepts an event when Bet365 is missing', async () => {
  let calls = 0;
  const feed = await fetchOddsApiIoConsensusFeed({
    BETPRO_ODDS_API_IO_KEY: 'test-key',
    BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS: 'Bet365,Unibet,Betway'
  }, async () => {
    calls += 1;
    return response({ bookmakers: { Unibet: moneyline(1.88, 3.5, 4.3) }, updatedAt });
  }, nowMs, [candidate]);

  assert.equal(calls, 1);
  assert.equal(feed.events.length, 0);
  assert.equal(feed.discovery.failures[0].reason, 'bet365_missing');
  assert.equal(feed.discovery.eventsAccepted, 0);
});
