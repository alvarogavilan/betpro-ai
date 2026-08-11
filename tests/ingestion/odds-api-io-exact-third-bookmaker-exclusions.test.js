const assert = require('node:assert/strict');
const test = require('node:test');
const { bookmakerSet, allBookmakers } = require('../../src/ingestion/odds-api-io-selected-consensus');

test('third-bookmaker recovery excludes only bookmakers complete on exact match_winner identity', () => {
  const odds = [
    {market:'match_winner',selection:'home',bookmaker:'Bet365'},
    {market:'match_winner',selection:'draw',bookmaker:'Bet365'},
    {market:'match_winner',selection:'away',bookmaker:'Bet365'},
    {market:'match_winner',selection:'home',bookmaker:'Winamax FR'},
    {market:'match_winner',selection:'draw',bookmaker:'Winamax FR'},
    {market:'match_winner',selection:'away',bookmaker:'Winamax FR'},
    {market:'both_teams_to_score',selection:'yes',bookmaker:'Pinnacle'},
    {market:'match_winner',selection:'home',bookmaker:'Unibet'}
  ];
  const adapter = {
    completeBookmakersForMarket(rows, market) {
      assert.equal(market, 'match_winner');
      const selections = new Map();
      for (const row of rows.filter(row => row.market === market)) {
        const key = row.bookmaker.toLowerCase();
        if (!selections.has(key)) selections.set(key, new Set());
        selections.get(key).add(row.selection);
      }
      return new Set([...selections.entries()].filter(([, values]) => ['home','draw','away'].every(value => values.has(value))).map(([name]) => name));
    }
  };

  assert.deepEqual([...bookmakerSet(odds, adapter)].sort(), ['bet365','winamax fr']);
  assert.deepEqual(allBookmakers(odds).sort(), ['bet365','pinnacle','unibet','winamax fr']);
  assert.equal(bookmakerSet(odds, adapter).has('pinnacle'), false, 'Pinnacle must remain eligible when only seen on another market');
  assert.equal(bookmakerSet(odds, adapter).has('unibet'), false, 'Incomplete 1X2 must remain eligible to complete the exact market');
});