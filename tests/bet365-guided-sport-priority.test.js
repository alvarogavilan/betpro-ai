const assert = require('node:assert/strict');
const test = require('node:test');
const { competitionTokens, targetSportScore, prioritizeFootballSports } = require('../src/ingestion/the-odds-api-active-football');

test('normalizes competition tokens without generic league noise', () => {
  assert.deepEqual(competitionTokens('Uruguay Primera División'), ['uruguay']);
  assert.deepEqual(competitionTokens('Brazil Serie B'), ['brazil','serie']);
});

test('prioritizes a sport matching the Bet365 competition before unrelated sports', () => {
  const sports = [
    { key:'soccer_england_league1', title:'England League 1', group:'Soccer', active:true, has_outrights:false },
    { key:'soccer_brazil_campeonato', title:'Brazil Campeonato', group:'Soccer', active:true, has_outrights:false },
    { key:'soccer_uruguay_primera_division', title:'Uruguay Primera Division', group:'Soccer', active:true, has_outrights:false }
  ];
  const targets = [{ competition:'Uruguay Primera Division', homeTeam:'Torque', awayTeam:'Nacional de Montevideo' }];

  const ranked = prioritizeFootballSports(sports, targets);

  assert.equal(ranked[0].key, 'soccer_uruguay_primera_division');
  assert.ok(targetSportScore(ranked[0], targets) > targetSportScore(ranked[1], targets));
});

test('preserves deterministic key ordering when no competition matches', () => {
  const sports = [
    { key:'soccer_z', title:'Z League' },
    { key:'soccer_a', title:'A League' }
  ];
  const ranked = prioritizeFootballSports(sports, [{ competition:'Unknown Competition' }]);
  assert.deepEqual(ranked.map(row => row.key), ['soccer_a','soccer_z']);
});
