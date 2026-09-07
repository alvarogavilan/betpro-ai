const test=require('node:test');
const assert=require('node:assert/strict');
const analysis=require('../../src/operations/comprehensive-prematch-market-analysis.js');
const sporting=require('../../src/intelligence/sporting-probability-model.js');

const timestamp=new Date().toISOString();
function quote(bookmaker,market,selection,decimalOdd,extra={}){return{bookmaker,market,family:market,period:'full_match',selection,decimalOdd,timestamp,...extra};}
function strongEvidence(overrides={}){return{sportingAnalysis:{homeForm:{matches:5,wins:5,draws:0,losses:0,averageGoalsFor:3.5,averageGoalsAgainst:0.3},awayForm:{matches:5,wins:0,draws:0,losses:5,averageGoalsFor:0.3,averageGoalsAgainst:3.5}},historicalContext:{headToHead:{matches:5,averageTotalGoals:3.8},sampleSize:15},intelligenceEvidence:{joined:true},...overrides};}

test('a complete Bet365 market becomes an independent candidate when exact peers are unavailable',()=>{
  const event={id:'e1',competition:'Test',startsAt:new Date(Date.now()+3_600_000).toISOString(),homeTeam:'Home',awayTeam:'Away',odds:[quote('Bet365','match_winner','home',1.33),quote('Bet365','match_winner','draw',5.2),quote('Bet365','match_winner','away',10)]};
  const summary=analysis.summarizeMarketAnalysis([event]);
  assert.equal(summary.consensusOpportunities,0);
  assert.equal(summary.independentBet365Candidates,3);
  const home=analysis.pipelineOpportunities(summary).find(item=>item.selection==='home');
  assert.equal(home.valueLane,'BET365_INDEPENDENT');
  assert.equal(home.ruleStatus,'BLOCKED');
  assert.ok(home.reasonCodes.includes(analysis.INDEPENDENT_PENDING_BLOCKER));
});

test('1.33 is accepted when the conservative sporting lower bound still has value',()=>{
  const event={...strongEvidence(),opportunityId:'independent-home',eventId:'e1',competition:'Test',kickoff:new Date(Date.now()+3_600_000).toISOString(),homeTeam:'Home',awayTeam:'Away',market:'match_winner',family:'match_winner',period:'full_match',selection:'home',odd:1.33,modelProbabilityPct:77,valueLane:'BET365_INDEPENDENT',marketDepth:'BET365_ONLY_OR_SHALLOW',confidence:35,dataQuality:50,risk:75,radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:[analysis.INDEPENDENT_PENDING_BLOCKER],blockedReasons:[analysis.INDEPENDENT_PENDING_BLOCKER],availableOdds:[{bookmaker:'Bet365',decimalOdd:1.33,quoteTimestamp:timestamp}],bet365Reference:{bookmaker:'Bet365',decimalOdd:1.33,quoteTimestamp:timestamp},metricsSource:{mode:sporting.INDEPENDENT_PENDING_MODE}};
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.metricsSource.mode,sporting.INDEPENDENT_MODE);
  assert.equal(result.ruleStatus,'PASSED');
  assert.equal(result.radarState,'ANALYZE');
  assert.ok(result.modelProbabilityPct>100/1.33);
  assert.ok(result.expectedValue>=2);
  assert.ok(result.expectedEdge>=1.5);
  assert.equal(result.reasonCodes.length,0);
});

test('a low price is rejected when only the point estimate looks attractive but the conservative bound does not',()=>{
  const evidence=strongEvidence({sportingAnalysis:{homeForm:{matches:5,wins:4,draws:0,losses:1,averageGoalsFor:2.1,averageGoalsAgainst:0.8},awayForm:{matches:5,wins:1,draws:1,losses:3,averageGoalsFor:0.9,averageGoalsAgainst:2.0}},historicalContext:{headToHead:{matches:1,averageTotalGoals:3},sampleSize:11},intelligenceEvidence:{joined:true}});
  const event={...evidence,eventId:'e2',market:'match_winner',family:'match_winner',period:'full_match',selection:'home',odd:1.33,modelProbabilityPct:76,valueLane:'BET365_INDEPENDENT',radarState:'BLOCKED',ruleStatus:'BLOCKED',reasonCodes:[analysis.INDEPENDENT_PENDING_BLOCKER],blockedReasons:[analysis.INDEPENDENT_PENDING_BLOCKER],availableOdds:[{bookmaker:'Bet365',decimalOdd:1.33,quoteTimestamp:timestamp}],bet365Reference:{bookmaker:'Bet365',decimalOdd:1.33,quoteTimestamp:timestamp},metricsSource:{mode:sporting.INDEPENDENT_PENDING_MODE}};
  const result=sporting.applySportingProbabilityModel(event);
  assert.equal(result.ruleStatus,'BLOCKED');
  assert.ok(result.reasonCodes.includes('INSUFFICIENT_CONSERVATIVE_EXPECTED_VALUE')||result.reasonCodes.includes('INSUFFICIENT_CONSERVATIVE_EDGE')||result.reasonCodes.includes('SPORTING_MARKET_DISAGREEMENT'));
});

test('draw-no-bet expected value is settlement-aware and includes the push',()=>{
  const profile={win:0.55,push:0.2,loss:0.25};
  assert.ok(Math.abs(sporting.expectedReturn(profile,1.6)-0.08)<1e-12);
});

test('total corners and total cards are admitted only for exact full-match half-lines',()=>{
  assert.equal(analysis.independentValueSupported({market:'total_corners',period:'full_match',line:9.5}),true);
  assert.equal(analysis.independentValueSupported({market:'total_corners',period:'full_match',line:9}),false);
  assert.equal(analysis.independentValueSupported({market:'total_corners',period:'first_half',line:4.5}),false);
  assert.equal(analysis.independentValueSupported({market:'total_corners',period:'full_match'}),false);
  assert.equal(analysis.independentValueSupported({market:'total_cards',period:'full_match',line:4.5}),true);
  assert.equal(analysis.independentValueSupported({market:'total_cards',period:'full_match',line:4}),false);
  assert.equal(analysis.independentValueSupported({market:'total_cards',period:'first_half',line:2.5}),false);
  assert.equal(analysis.independentValueSupported({market:'total_goals',period:'full_match',line:2.5}),true);
});

// 2026-09-05 (CTO P0): asian_handicap/european_handicap now have real settlement math
// (settlementProfileFromGrid) once the raw Bet365 selection resolves to home/away/draw, so they
// are supported here whenever a real finite line is present -- whole, half AND quarter lines are
// all legitimate Asian handicap lines, unlike total_goals/team_total_goals which are half-line-only.
test('asian_handicap and european_handicap are supported once a real finite line is present, at any real line granularity',()=>{
  assert.equal(analysis.independentValueSupported({market:'asian_handicap',period:'full_match',line:-0.5}),true);
  assert.equal(analysis.independentValueSupported({market:'asian_handicap',period:'full_match',line:-0.25}),true);
  assert.equal(analysis.independentValueSupported({market:'asian_handicap',period:'full_match',line:-1}),true);
  assert.equal(analysis.independentValueSupported({market:'european_handicap',period:'full_match',line:-1}),true);
  assert.equal(analysis.independentValueSupported({market:'asian_handicap',period:'full_match'}),false,'no real line -- never fabricate one');
});
