const test=require('node:test');
const assert=require('node:assert/strict');
const sporting=require('../../src/intelligence/sporting-probability-model.js');

// 2026-09-13 (explicit CEO order: "no quiero tres casas, con el mercado de bet365 me basta. Y
// construye lo que tengas que construir"): asian_corners, corner_winner, asian_cards and
// card_winner previously had NO real independent probability model anywhere -- every quote for
// them just sat pending forever regardless of bookmaker count. These reuse the exact same real,
// already-proven corner/card lambda derivation total_corners/total_cards/team_corners/team_cards
// already use.

const timestamp=new Date().toISOString();
function cornerTendency({overall,overallMatches=10,venue,venueMatches=6}){
  return{available:true,fixturesScanned:overallMatches,matchesWithRealStatisticsData:overallMatches,corners:{perMatch:overall,matches:overallMatches,home:{perMatch:venue,matches:venueMatches},away:{perMatch:venue,matches:venueMatches}}};
}
function cardTendency({overall,overallMatches=10,venue,venueMatches=6}){
  return{available:true,cards:{total:{perMatch:overall,matches:overallMatches,home:{perMatch:venue,matches:venueMatches},away:{perMatch:venue,matches:venueMatches}}}};
}
function baseEvent(family,overrides={}){
  return{
    eventId:'e-'+family,competition:'Test',market:family,family,period:'full_match',selection:'over',
    modelProbabilityPct:50,valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',confidence:35,dataQuality:70,risk:75,
    radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:['SINGLE_BOOKMAKER_SPORTING_EVIDENCE_REQUIRED'],blockedReasons:['SINGLE_BOOKMAKER_SPORTING_EVIDENCE_REQUIRED'],
    availableOdds:[{bookmaker:'Bet365',decimalOdd:2,quoteTimestamp:timestamp}],bet365Reference:{bookmaker:'Bet365',decimalOdd:2,quoteTimestamp:timestamp},
    metricsSource:{mode:sporting.INDEPENDENT_PENDING_MODE},intelligenceEvidence:{joined:true},
    ...overrides
  };
}
function cornerEvent(family,overrides={}){
  return baseEvent(family,{sportingAnalysis:{homeStatisticalTendency:cornerTendency({overall:5.8,venue:6}),awayStatisticalTendency:cornerTendency({overall:4.8,venue:5})},...overrides});
}
function cardEvent(family,overrides={}){
  return baseEvent(family,{sportingAnalysis:{homeStatisticalTendency:cardTendency({overall:3.1,venue:3.2}),awayStatisticalTendency:cardTendency({overall:2.7,venue:2.8})},...overrides});
}

test('asianTotalProfile degenerates to the exact same result as totalCornersProfile on a real half-line (no quarter split needed)',()=>{
  const lambdas={homeLambda:6,awayLambda:5};
  const half=sporting.totalCornersProfile({line:9.5,selection:'over'},lambdas);
  const asian=sporting.asianTotalProfile(11,9.5,'over');
  assert.ok(Math.abs(half.win-asian.win)<1e-9);
  assert.equal(asian.push,0);
});

test('asianTotalProfile handles a whole-number sub-line with real push probability, and mass sums to 1',()=>{
  const profile=sporting.asianTotalProfile(11,10,'over');
  assert.ok(profile.push>0,'a whole-number total-corners line must carry real push probability (the total can land exactly on it)');
  assert.ok(Math.abs(profile.win+profile.push+profile.loss-1)<1e-9);
});

test('asianTotalProfile splits a real Asian quarter line into two adjacent sub-bets with sane bounds',()=>{
  const profile=sporting.asianTotalProfile(11,10.25,'over');
  assert.ok(Math.abs(profile.win+profile.push+profile.loss-1)<1e-9);
  assert.ok(profile.win>0&&profile.win<1);
  assert.ok(profile.push>0&&profile.push<0.5,'exactly one of the two quarter sub-components (the whole-number one) can push');
});

test('winnerProfile is a real 3-way market that sums to 1 and favors the higher-lambda side',()=>{
  const grid=sporting.pairScoreGrid(6,4);
  const home=sporting.winnerProfile(grid,'home'),draw=sporting.winnerProfile(grid,'draw'),away=sporting.winnerProfile(grid,'away');
  assert.ok(Math.abs(home.win+draw.win+away.win-1)<1e-9);
  assert.ok(home.win>away.win,'the side with the real higher expected count must be the more likely winner');
});

test('asian_corners reaches a real independent EV verdict from real corner tendencies',()=>{
  const event=cornerEvent('asian_corners',{line:10.25,selection:'over'});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.metricsSource.mode,sporting.INDEPENDENT_MODE);
  assert.equal(result.consensusTrace.independentModel.modelKind,'corners');
  assert.equal(result.consensusTrace.independentModel.totalExpectedCorners,11);
  assert.ok(['PASSED','BLOCKED'].includes(result.ruleStatus));
});

test('asian_corners fails closed when either team lacks five real corner-stat matches',()=>{
  const event=cornerEvent('asian_corners',{line:10.25,selection:'over',sportingAnalysis:{homeStatisticalTendency:cornerTendency({overall:5.8,overallMatches:4,venue:6,venueMatches:4}),awayStatisticalTendency:cornerTendency({overall:4.8,venue:5})}});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.ok(result.reasonCodes.includes('INDEPENDENT_SAMPLE_TOO_SMALL'));
});

test('asian_cards reaches a real independent EV verdict and is correctly labeled cards, never goals',()=>{
  const event=cardEvent('asian_cards',{line:5.25,selection:'under'});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.consensusTrace.independentModel.modelKind,'cards');
  assert.ok(Number.isFinite(result.consensusTrace.independentModel.totalExpectedCards));
  assert.equal(result.consensusTrace.independentModel.homeExpectedGoals,undefined,'cards must never be mislabeled as goals');
  assert.match(result.sportingThesis,/tarjetas/);
});

test('corner_winner reaches a real independent EV verdict for a 3-way home/draw/away selection',()=>{
  const event=cornerEvent('corner_winner',{selection:'home',line:null});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.consensusTrace.independentModel.modelKind,'corners');
  assert.match(result.sportingThesis,/[Gg]anador de córners/);
});

test('corner_winner fails closed when either team lacks five real corner-stat matches',()=>{
  const event=cornerEvent('corner_winner',{selection:'home',line:null,sportingAnalysis:{homeStatisticalTendency:cornerTendency({overall:5.8,overallMatches:2,venue:6,venueMatches:2}),awayStatisticalTendency:cornerTendency({overall:4.8,venue:5})}});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.ok(result.reasonCodes.includes('INDEPENDENT_SAMPLE_TOO_SMALL'));
});

test('card_winner reaches a real independent EV verdict and is correctly labeled cards, never goals',()=>{
  const event=cardEvent('card_winner',{selection:'away',line:null});
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.consensusTrace.independentModel.modelKind,'cards');
  assert.ok(Number.isFinite(result.consensusTrace.independentModel.totalExpectedCards));
  assert.equal(result.consensusTrace.independentModel.homeExpectedGoals,undefined);
  assert.match(result.sportingThesis,/[Gg]anador de tarjetas/);
});

test('an unresolved/invalid selection for a winner market is rejected outright, never guessed',()=>{
  const event=cornerEvent('corner_winner',{selection:'yes',line:null});
  const result=sporting.applySportingProbabilityModel(event);
  assert.ok(result.reasonCodes.includes('INDEPENDENT_MARKET_MODEL_UNSUPPORTED'));
});
