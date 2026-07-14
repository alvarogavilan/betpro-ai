const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAllMoneylines, fetchOddsApiIoConsensusFeed } = require('../src/ingestion/odds-api-io-bet365-adapter');

const NOW = Date.parse('2026-07-14T16:00:00.000Z');
const EVENT = { id:'evt-1', sport:'football', competition:'Test League', startsAt:'2026-07-14T19:00:00.000Z', homeTeam:'Alpha', awayTeam:'Beta', status:'scheduled' };

function payload(updatedAt='2026-07-14T15:55:00.000Z') {
  const market = (home, draw, away) => [{ name:'ML', updatedAt, odds:[{ home, draw, away }] }];
  return { bookmakers:{ Bet365:market(2.1,3.2,3.4), Pinnacle:market(2.15,3.1,3.35), Betfair:market(2.2,3.25,3.3) } };
}

test('normalizeAllMoneylines keeps fresh match-winner quotes from every bookmaker', () => {
  const quotes = normalizeAllMoneylines(EVENT, payload(), NOW);
  assert.equal(quotes.length, 9);
  assert.deepEqual([...new Set(quotes.map(row => row.bookmaker))].sort(), ['Bet365','Betfair','Pinnacle']);
  assert.ok(quotes.every(row => row.market === 'match_winner'));
});

test('normalizeAllMoneylines rejects stale bookmaker markets', () => {
  assert.deepEqual(normalizeAllMoneylines(EVENT, payload('2026-07-14T15:30:00.000Z'), NOW), []);
});

test('consensus feed requires Bet365 and at least three bookmakers', async () => {
  const fetchImpl = async () => ({ ok:true, json:async () => payload() });
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'secret', BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'5' }, fetchImpl, NOW, [EVENT]);
  assert.equal(result.source, 'odds-api-io-consensus');
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].odds.length, 9);
  assert.equal(result.discovery.mode, 'bet365_catalog_consensus');
  assert.equal(result.discovery.eventsAccepted, 1);
});

test('consensus feed rejects events without Bet365', async () => {
  const withoutBet365 = payload();
  delete withoutBet365.bookmakers.Bet365;
  const fetchImpl = async () => ({ ok:true, json:async () => withoutBet365 });
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'secret' }, fetchImpl, NOW, [EVENT]);
  assert.equal(result.events.length, 0);
  assert.equal(result.discovery.failures[0].reason, 'bet365_missing');
});
