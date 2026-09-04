const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fetchOddsApiIoConsensusFeed,
  fetchBet365PrematchFeed
} = require('../src/ingestion/odds-api-io-bet365-adapter');

const nowMs = Date.parse('2026-07-15T10:00:00.000Z');
const kickoff = '2026-07-15T18:00:00.000Z';
const fresh = '2026-07-15T09:59:00.000Z';

function quote(bookmaker, selection, decimalOdd) {
  return { bookmaker, market:'match_winner', selection, decimalOdd, timestamp:fresh };
}

const peerOdds = [
  quote('Peer One','home',2.1), quote('Peer One','draw',3.1), quote('Peer One','away',4.1),
  quote('Peer Two','home',2.2), quote('Peer Two','draw',3.2), quote('Peer Two','away',4.2)
];

function bet365Payload() {
  return {
    updatedAt:fresh,
    bookmakers:{
      Bet365:[{ name:'ML', updatedAt:fresh, odds:[{ home:2.05, draw:3.15, away:4.05 }] }]
    }
  };
}

test('reuses the accepted consensus Bet365 feed instead of issuing a second remote scan', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    return { ok:true, status:200, json:async () => bet365Payload() };
  };
  const env = { BETPRO_ODDS_API_IO_KEY:'test' };
  const candidates = [{
    id:'bet365-event', sport:'football', competition:'Test', startsAt:kickoff,
    homeTeam:'Alpha', awayTeam:'Beta', status:'scheduled', odds:peerOdds
  }];

  const consensus = await fetchOddsApiIoConsensusFeed(env, fetchImpl, nowMs, candidates);
  assert.equal(consensus.events.length, 1);
  assert.equal(calls, 1);

  const reference = await fetchBet365PrematchFeed(env, fetchImpl, nowMs);
  assert.equal(calls, 1);
  assert.equal(reference.events.length, 1);
  assert.equal(reference.events[0].id, 'bet365-event');
  // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): the candidate's own peers
  // (Peer One/Peer Two) never survive into the reused reference feed under Bet365-only. Verified
  // empirically.
  assert.deepEqual(
    [...new Set(reference.events[0].odds.map(item => item.bookmaker))].sort(),
    ['Bet365']
  );
});
