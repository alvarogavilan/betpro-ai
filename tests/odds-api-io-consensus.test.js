const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAllMoneylines, fetchOddsApiIoConsensusFeed } = require('../src/ingestion/odds-api-io-bet365-adapter');

const NOW = Date.parse('2026-07-14T16:00:00.000Z');
const EVENT = { id:'evt-1', sport:'football', competition:'Test League', startsAt:'2026-07-14T19:00:00.000Z', homeTeam:'Alpha', awayTeam:'Beta', status:'scheduled' };

function payload(updatedAt='2026-07-14T15:55:00.000Z') {
  const market = (home, draw, away) => [{ name:'ML', updatedAt, odds:[{ home, draw, away }] }];
  return { bookmakers:{ Bet365:market(2.1,3.2,3.4), Pinnacle:market(2.15,3.1,3.35), Betfair:market(2.2,3.25,3.3) } };
}

function quote(bookmaker, selection, decimalOdd) {
  return { bookmaker, market:'match_winner', selection, decimalOdd, timestamp:'2026-07-14T15:55:00.000Z' };
}
function completeMatchWinner(quotes,bookmaker){
  const selections=new Set(quotes.filter(row=>row.bookmaker===bookmaker&&row.market==='match_winner').map(row=>row.selection));
  return ['home','draw','away'].every(selection=>selections.has(selection));
}

const PEER_ODDS = [
  quote('Pinnacle','home',2.15), quote('Pinnacle','draw',3.1), quote('Pinnacle','away',3.35),
  quote('Betfair','home',2.2), quote('Betfair','draw',3.25), quote('Betfair','away',3.3)
];

function bet365Payload() {
  const all = payload();
  return { bookmakers:{ Bet365:all.bookmakers.Bet365 } };
}

test('normalizeAllMoneylines keeps complete fresh match-winner coverage from every bookmaker', () => {
  const quotes = normalizeAllMoneylines(EVENT, payload(), NOW);
  assert.ok(quotes.length >= 9);
  assert.deepEqual([...new Set(quotes.map(row => row.bookmaker))].sort(), ['Bet365','Betfair','Pinnacle']);
  for(const bookmaker of ['Bet365','Betfair','Pinnacle']) assert.equal(completeMatchWinner(quotes,bookmaker),true);
  assert.equal(quotes.every(row=>row.market&&row.selection&&row.decimalOdd>1),true);
});

test('normalizeAllMoneylines rejects stale bookmaker markets', () => {
  assert.deepEqual(normalizeAllMoneylines(EVENT, payload('2026-07-14T15:30:00.000Z'), NOW), []);
});

test('consensus feed requires Bet365 and at least three complete bookmakers', async () => {
  const fetchImpl = async () => ({ ok:true, json:async () => bet365Payload() });
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'secret', BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'5' }, fetchImpl, NOW, [{ ...EVENT, odds:PEER_ODDS }]);
  assert.equal(result.source, 'odds-api-io-consensus');
  assert.equal(result.events.length, 1);
  for(const bookmaker of ['Bet365','Betfair','Pinnacle']) assert.equal(completeMatchWinner(result.events[0].odds,bookmaker),true);
  assert.ok(result.events[0].odds.length >= 9);
  assert.equal(result.discovery.mode, 'active_consensus_plus_bet365_reference');
  assert.equal(result.discovery.eventsAccepted, 1);
});

test('consensus feed rejects events without Bet365', async () => {
  const fetchImpl = async () => ({ ok:true, json:async () => ({ bookmakers:{} }) });
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'secret' }, fetchImpl, NOW, [{ ...EVENT, odds:PEER_ODDS }]);
  assert.equal(result.events.length, 0);
  assert.equal(result.discovery.failures[0].reason, 'bet365_missing');
});
