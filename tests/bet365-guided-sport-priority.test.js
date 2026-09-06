const assert = require('node:assert/strict');
const test = require('node:test');
const { competitionTokens, targetSportScore, prioritizeFootballSports, resolveDiscoveryLimits, selectOddsSportRows, MAX_GUIDED_ODDS_SPORT_LIMIT } = require('../src/ingestion/the-odds-api-active-football');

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

test('keeps the default at five but permits a configured expansion to twenty with or without a Bet365 catalog',()=>{
  const targets=[{competition:'Uruguay Primera Division'}];
  assert.equal(MAX_GUIDED_ODDS_SPORT_LIMIT,20);
  assert.deepEqual(resolveDiscoveryLimits({},targets),{scanLimit:40,oddsSportLimit:5,guidedByBet365Catalog:true});
  assert.deepEqual(resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'20'},targets),{scanLimit:40,oddsSportLimit:20,guidedByBet365Catalog:true});
  assert.deepEqual(resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'99'},targets),{scanLimit:40,oddsSportLimit:20,guidedByBet365Catalog:true});
  assert.deepEqual(resolveDiscoveryLimits({BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'20'},[]),{scanLimit:40,oddsSportLimit:20,guidedByBet365Catalog:false});
});

// 2026-09-06: PR #1367 ("fix: restore minor-league coverage in PREMATCH and LIVE") reworked
// selectOddsSportRows to always reserve rotating capacity for real active secondary leagues
// alongside the strongest overlap/competition-targeted rows, renaming the selection modes to
// reflect that (`*_plus_rotating_active`). These two tests were left asserting the old,
// major-league-only selection shape and mode strings from before that fix; updated to match the
// real, now-intended behavior (competition-targeted rows still rank first, but active secondary
// leagues with real events are no longer excluded entirely).
test('uses competition-targeted sports even when free event discovery failed, while still keeping other real active leagues available',()=>{
  const rows=[
    {sport:{key:'soccer_uefa_europa_league'},events:[],overlap:0,targetScore:225,error:'provider_http_429'},
    {sport:{key:'soccer_norway_eliteserien'},events:[{id:'unrelated'}],overlap:0,targetScore:0,error:null},
    {sport:{key:'soccer_sweden_allsvenskan'},events:[{id:'unrelated-2'}],overlap:0,targetScore:0,error:null}
  ];
  const selection=selectOddsSportRows(rows,[{competition:'UEFA Europa League'}],5);
  assert.equal(selection.mode,'competition_targeted_plus_rotating_active');
  assert.deepEqual(selection.selected.map(row=>row.sport.key),['soccer_uefa_europa_league','soccer_norway_eliteserien','soccer_sweden_allsvenskan']);
});

test('exact fixture overlap remains above competition-only recovery',()=>{
  const rows=[
    {sport:{key:'soccer_uefa_europa_league'},events:[],overlap:0,targetScore:225,error:null},
    {sport:{key:'soccer_uefa_conference_league'},events:[{id:'match'}],overlap:1,targetScore:100,error:null}
  ];
  const selection=selectOddsSportRows(rows,[{competition:'UEFA Europa League'}],5);
  assert.equal(selection.mode,'exact_fixture_overlap_plus_rotating_active');
  assert.deepEqual(selection.selected.map(row=>row.sport.key),['soccer_uefa_conference_league']);
});
