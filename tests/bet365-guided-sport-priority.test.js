const assert = require('node:assert/strict');
const test = require('node:test');
const { competitionTokens, targetSportScore, prioritizeFootballSports, resolveDiscoveryLimits, MAX_GUIDED_ODDS_SPORT_LIMIT } = require('../src/ingestion/the-odds-api-active-football');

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
  const sports = [{ key:'soccer_z', title:'Z League' },{ key:'soccer_a', title:'A League' }];
  const ranked = prioritizeFootballSports(sports, [{ competition:'Unknown Competition' }]);
  assert.deepEqual(ranked.map(row => row.key), ['soccer_a','soccer_z']);
});

test('keeps the normal guided limit at five but permits an explicit audit expansion to twenty',()=>{
  const targets=[{competition:'Uruguay Primera Division'}];
  assert.equal(MAX_GUIDED_ODDS_SPORT_LIMIT,20);
  assert.deepEqual(resolveDiscoveryLimits({},targets),{scanLimit:40,oddsSportLimit:5,guidedByBet365Catalog:true});
  assert.deepEqual(resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'20'},targets),{scanLimit:40,oddsSportLimit:20,guidedByBet365Catalog:true});
  assert.deepEqual(resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'99'},targets),{scanLimit:40,oddsSportLimit:20,guidedByBet365Catalog:true});
  assert.deepEqual(resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'20'},[]),{scanLimit:40,oddsSportLimit:5,guidedByBet365Catalog:false});
});
