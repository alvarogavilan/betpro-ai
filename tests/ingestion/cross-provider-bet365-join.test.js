import test from 'node:test';
import assert from 'node:assert/strict';
import joiner from '../../src/ingestion/cross-provider-bet365-join.js';

const { teamKey, sameFixture, joinBet365References } = joiner;
const NOW = Date.parse('2026-07-14T06:25:00.000Z');

function consensus(overrides = {}) {
  return {
    eventId: 'consensus-1',
    homeTeam: 'FC Polissya Zhytomyr',
    awayTeam: 'Shimizu S-Pulse',
    kickoff: '2026-07-14T09:00:00.000Z',
    market: 'match_winner',
    selection: 'home',
    availableOdds: [{ bookmaker:'Book A', decimalOdd:1.7 }],
    ...overrides
  };
}
function feed(overrides = {}) {
  return {
    source:'odds-api-io-bet365',
    events:[{
      id:'72450782',
      startsAt:'2026-07-14T09:00:00.000Z',
      homeTeam:'Polissya Zhytomyr FC',
      awayTeam:'Shimizu S Pulse',
      odds:[{ market:'match_winner',selection:'home',decimalOdd:1.666,bookmaker:'Bet365',timestamp:'2026-07-14T06:22:48.771Z' }]
    }],
    ...overrides
  };
}

test('normalizes harmless club-name variations', () => {
  assert.equal(teamKey('FC Polissya Zhytomyr'), teamKey('Polissya Zhytomyr FC'));
  assert.equal(teamKey('Shimizu S-Pulse'), teamKey('Shimizu S Pulse'));
});

test('matches the same fixture across provider event ids', () => {
  assert.equal(sameFixture(consensus(), feed().events[0]), true);
  assert.equal(sameFixture(consensus({ kickoff:'2026-07-14T10:00:00.000Z' }), feed().events[0]), false);
});

test('joins only fresh exact Bet365 market and selection references', () => {
  const result = joinBet365References([consensus()], feed(), NOW);
  assert.equal(result.joined, 1);
  assert.equal(result.referencesAvailable, 1);
  assert.equal(result.opportunities[0].referenceBookmaker, 'Bet365');
  assert.equal(result.opportunities[0].referenceBookmakerOdd, 1.666);
  assert.equal(result.opportunities[0].availableOdds.some(item => item.bookmaker === 'Bet365'), true);

  const wrongSelection = joinBet365References([consensus({ selection:'away' })], feed(), NOW);
  assert.equal(wrongSelection.joined, 0);
  assert.equal(wrongSelection.opportunities[0].bet365Reference, undefined);
});

test('does not join stale Bet365 quotes', () => {
  const stale = feed();
  stale.events[0].odds[0].timestamp = '2026-07-14T06:00:00.000Z';
  const result = joinBet365References([consensus()], stale, NOW);
  assert.equal(result.joined, 0);
  assert.equal(result.referencesAvailable, 0);
});
