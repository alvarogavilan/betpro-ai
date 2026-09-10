const test=require('node:test');
const assert=require('node:assert/strict');
const {buildGlobalPrematchFixtureUniverse}=require('../../src/ingestion/global-prematch-fixture-universe');

function candidate({id,sportKey,competition,home,away,startsAt,oddsAuthorized=true}){
  return{id,sport:'football',sportKey,competition,startsAt,homeTeam:home,awayTeam:away,status:'scheduled',odds:[],oddsAuthorized};
}
function priced({id,sport,competition,home,away,startsAt}){
  return{id,sport,competition,startsAt,homeTeam:home,awayTeam:away,status:'scheduled',odds:[{bookmaker:'Bet365',market:'match_winner',selection:'home',decimalOdd:2.1,timestamp:startsAt}]};
}

// Acceptance test from issue #1453: for a fixed future date fixture set containing major + lower
// leagues across >=10 countries, the discovery universe must retain all canonical fixtures
// supplied by authorized sources, and a lower-league fixture must not disappear just because The
// Odds API lacks that sport key -- it may end with NO_FRESH_BET365_OBSERVATION_AVAILABLE instead.
test('retains every discovered fixture across >=10 countries, major and minor, priced or not',()=>{
  const countries=['england','spain','germany','italy','france','denmark','netherlands','slovenia','faroe_islands','poland','sweden'];
  const candidates=countries.map((country,index)=>candidate({
    id:`fixture-${index}`,
    sportKey:index===0?'soccer_epl':`soccer_${country}_first_division`,
    competition:`${country} league`,
    home:`${country} Home FC`,
    away:`${country} Away FC`,
    startsAt:'2026-09-11T18:00:00.000Z',
    oddsAuthorized:!['poland','sweden'].includes(country) // mirrors CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS-style exclusion
  }));
  // Only the major league (England) and a handful of others actually got priced this cycle --
  // Poland/Sweden never get a priced request (unauthorized sport key) and Slovenia/Faroe Islands
  // simply didn't clear the odds-fetch limit this cycle -- both must still survive in the universe.
  const pricedEvents=[
    priced({id:'fixture-0',sport:'soccer_epl',competition:'england league',home:'england Home FC',away:'england Away FC',startsAt:'2026-09-11T18:00:00.000Z'}),
    priced({id:'fixture-1',sport:'soccer_spain_first_division',competition:'spain league',home:'spain Home FC',away:'spain Away FC',startsAt:'2026-09-11T18:00:00.000Z'})
  ];
  const activeFeed={events:pricedEvents,eventCandidates:candidates};

  const universe=buildGlobalPrematchFixtureUniverse(activeFeed);

  assert.equal(universe.fixtures.length,countries.length,'no discovered fixture may disappear from the universe');
  for(const country of countries){
    const fixture=universe.fixtures.find(f=>f.competition===`${country} league`);
    assert.ok(fixture,`${country} fixture must be retained in the universe`);
  }
  const poland=universe.fixtures.find(f=>f.competition==='poland league');
  assert.equal(poland.oddsAuthorized,false);
  assert.equal(poland.hasOdds,false);
  assert.equal(poland.blocker,'ODDS_SPORT_KEY_NOT_AUTHORIZED');
  const slovenia=universe.fixtures.find(f=>f.competition==='slovenia league');
  assert.equal(slovenia.oddsAuthorized,true);
  assert.equal(slovenia.hasOdds,false);
  assert.equal(slovenia.blocker,'NO_FRESH_BET365_OBSERVATION_AVAILABLE');
  const england=universe.fixtures.find(f=>f.competition==='england league');
  assert.equal(england.hasOdds,true);
  assert.equal(england.blocker,null);
  assert.equal(england.tier,'major');
  assert.equal(slovenia.tier,'minor');

  assert.equal(universe.telemetry.totalFixtures,countries.length);
  assert.equal(universe.telemetry.competitions,countries.length);
  assert.equal(universe.telemetry.lowerTierFixtures,countries.length-1,'only England is a major-reference key here');
  assert.equal(universe.telemetry.cloneMatched,2,'exactly the 2 priced fixtures counted');
  assert.equal(universe.telemetry.freshBet365Exact,2);
});

test('never lowers any gate: an unauthorized-sport-key fixture is retained for analysis, never fabricated a price',()=>{
  const activeFeed={
    events:[],
    eventCandidates:[candidate({id:'e1',sportKey:'soccer_poland_ekstraklasa',competition:'Poland Ekstraklasa',home:'Home',away:'Away',startsAt:'2026-09-11T18:00:00.000Z',oddsAuthorized:false})]
  };
  const universe=buildGlobalPrematchFixtureUniverse(activeFeed);
  assert.equal(universe.fixtures.length,1);
  assert.equal(universe.fixtures[0].hasOdds,false);
  assert.equal(universe.fixtures[0].blocker,'ODDS_SPORT_KEY_NOT_AUTHORIZED');
  assert.equal(universe.telemetry.freshBet365Exact,0,'never fabricate a fresh Bet365 observation that was never fetched');
});

test('includes a priced event even if it never appeared in eventCandidates (e.g. added by a later merge stage)',()=>{
  const activeFeed={
    events:[priced({id:'merged-1',sport:'soccer_epl',competition:'england league',home:'Home',away:'Away',startsAt:'2026-09-11T18:00:00.000Z'})],
    eventCandidates:[]
  };
  const universe=buildGlobalPrematchFixtureUniverse(activeFeed);
  assert.equal(universe.fixtures.length,1);
  assert.equal(universe.fixtures[0].hasOdds,true);
  assert.equal(universe.fixtures[0].blocker,null);
});

test('handles an empty cycle honestly (no fabricated fixtures)',()=>{
  const universe=buildGlobalPrematchFixtureUniverse({});
  assert.deepEqual(universe.fixtures,[]);
  assert.equal(universe.telemetry.totalFixtures,0);
});
