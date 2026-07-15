const test = require('node:test');
const assert = require('node:assert/strict');
const { consensusCandidates, mergeProviderEvents } = require('../src/ingestion/provider-orchestrator');

const kickoff = '2026-07-15T18:00:00.000Z';
const activeEvent = {
  id:'the-odds-event', homeTeam:'Alpha FC', awayTeam:'Beta', startsAt:kickoff,
  odds:[
    { bookmaker:'Peer One', market:'match_winner', selection:'home', decimalOdd:2.1 },
    { bookmaker:'Peer Two', market:'match_winner', selection:'home', decimalOdd:2.2 }
  ]
};
const bet365CatalogEvent = { id:'bet365-event', homeTeam:'Alpha', awayTeam:'Beta FC', startsAt:kickoff, odds:[] };

test('maps active peer odds onto the matching Bet365 catalog id before reference lookup', () => {
  const candidates = consensusCandidates([activeEvent], [bet365CatalogEvent]);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].id, 'bet365-event');
  assert.deepEqual(candidates[0].odds, activeEvent.odds);
});

test('does not scan unrelated Bet365 catalog events', () => {
  const unrelated = { id:'other', homeTeam:'Gamma', awayTeam:'Delta', startsAt:kickoff };
  assert.deepEqual(consensusCandidates([activeEvent], [unrelated]), []);
});

test('merges Bet365 quotes into an existing active fixture without replacing its event identity', () => {
  const bet365Event = {
    ...bet365CatalogEvent,
    odds:[{ bookmaker:'Bet365', market:'match_winner', selection:'home', decimalOdd:2.05 }]
  };
  const merged = mergeProviderEvents([activeEvent], [bet365Event]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'the-odds-event');
  assert.deepEqual([...new Set(merged[0].odds.map(quote => quote.bookmaker))].sort(), ['Bet365','Peer One','Peer Two']);
});
