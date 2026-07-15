const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fetchOddsApiIoConsensusFeed,
  fetchBet365Reference,
  mergeConsensusOdds,
  consensusBookmakers,
  consensusLimits
} = require('../src/ingestion/odds-api-io-bet365-adapter');

const nowMs = Date.parse('2026-07-14T18:00:00.000Z');
const fresh = '2026-07-14T17:59:00.000Z';

function payload(bookmakers) {
  return { bookmakers, updatedAt: fresh };
}
function ml(home, draw, away) {
  return [{ name:'ML', updatedAt:fresh, odds:[{ home, draw, away }] }];
}
function quote(bookmaker, selection, decimalOdd) {
  return { bookmaker, market:'match_winner', selection, decimalOdd, timestamp:fresh };
}

const peerOdds = [
  quote('Peer One','home',2.1), quote('Peer One','draw',3.1), quote('Peer One','away',4.1),
  quote('Peer Two','home',2.2), quote('Peer Two','draw',3.2), quote('Peer Two','away',4.2)
];

test('consensusLimits separates accepted target from bounded catalog scan', () => {
  assert.deepEqual(consensusLimits({}, 20), { acceptedLimit:5, scanLimit:20 });
  assert.deepEqual(
    consensusLimits({
      BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT:'2',
      BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT:'9'
    }, 20),
    { acceptedLimit:2, scanLimit:9 }
  );
});

test('requests only the mandatory Bet365 reference from Odds-API.io', () => {
  assert.deepEqual(consensusBookmakers({}), ['Bet365']);
});

test('queries Bet365 in one bounded request', async () => {
  const event = { id:'event-1', homeTeam:'Home', awayTeam:'Away', startsAt:'2026-07-14T20:00:00.000Z' };
  const requested = [];
  const fetchImpl = async url => {
    requested.push(new URL(url).searchParams.get('bookmakers'));
    return { ok:true, status:200, json:async () => payload({ Bet365:ml(2,3,4) }) };
  };
  const result = await fetchBet365Reference('test', event, fetchImpl);
  assert.deepEqual(requested, ['Bet365']);
  assert.equal(Object.keys(result.payload.bookmakers).length, 1);
  assert.equal(result.requests.length, 1);
});

test('merges active consensus peers with Bet365 without duplicate selections', () => {
  const merged = mergeConsensusOdds(
    [...peerOdds, quote('Bet365','home',1.9)],
    [quote('Bet365','home',2), quote('Bet365','draw',3), quote('Bet365','away',4)]
  );
  assert.equal(merged.length, 9);
  assert.equal(merged.find(row => row.bookmaker === 'Bet365' && row.selection === 'home').decimalOdd, 2);
});

test('accepts an event when active consensus has two peers and Bet365 is joined', async () => {
  const candidates = [{
    id:'1',
    homeTeam:'Home',
    awayTeam:'Away',
    startsAt:'2026-07-14T20:00:00.000Z',
    odds:peerOdds
  }];
  const requested = [];
  const fetchImpl = async url => {
    requested.push(new URL(url).searchParams.get('bookmakers'));
    return { ok:true, status:200, json:async () => payload({ Bet365:ml(2,3,4) }) };
  };
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].odds.length, 9);
  assert.equal(result.discovery.mode, 'active_consensus_plus_bet365_reference');
  assert.equal(result.discovery.bookmakerRequests, 1);
  assert.deepEqual(requested, ['Bet365']);
});

test('rejects an event when fewer than two consensus peers accompany Bet365', async () => {
  const candidates = [{
    id:'1',
    odds:[quote('Peer One','home',2.1), quote('Peer One','draw',3.1), quote('Peer One','away',4.1)]
  }];
  const fetchImpl = async () => ({ ok:true, status:200, json:async () => payload({ Bet365:ml(2,3,4) }) });
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(result.events.length, 0);
  assert.equal(result.discovery.failures[0].reason, 'insufficient_bookmakers');
});

test('stops immediately after provider rate limiting', async () => {
  const candidates = [{ id:'1', odds:peerOdds }, { id:'2', odds:peerOdds }, { id:'3', odds:peerOdds }];
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return { ok:false, status:429, json:async () => ({}) };
  };
  const result = await fetchOddsApiIoConsensusFeed({ BETPRO_ODDS_API_IO_KEY:'test' }, fetchImpl, nowMs, candidates);
  assert.equal(calls, 1);
  assert.equal(result.discovery.candidatesExamined, 1);
  assert.equal(result.discovery.rateLimited, true);
  assert.equal(result.discovery.failures[0].reason, 'odds_api_io_http_429');
});