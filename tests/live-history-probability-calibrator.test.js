const test=require('node:test');
const assert=require('node:assert/strict');
const calibrator=require('../src/intelligence/live-history-probability-calibrator');

function windows(rate){return{last100:{matches:100,over05Pct:rate,bttsPct:rate,scoredPct:rate},last50:{matches:50,over05Pct:rate,bttsPct:rate,scoredPct:rate},last25:{matches:25,over05Pct:rate,bttsPct:rate,scoredPct:rate},last10:{matches:10,over05Pct:rate,bttsPct:rate,scoredPct:rate}};}
function summary(matches,rate){return{matches,over05Pct:rate,bttsPct:rate,scoredPct:rate,windows:windows(rate),home:{matches:Math.floor(matches/2),scoredPct:rate,windows:windows(rate)},away:{matches:Math.floor(matches/2),scoredPct:rate,windows:windows(rate)}};}
function context(rate=72,homeMatches=200,awayMatches=180,h2hMatches=20){return{available:true,summaries:{home:summary(homeMatches,rate),away:summary(awayMatches,rate),firstHalf:{home:summary(homeMatches,rate),away:summary(awayMatches,rate)},headToHead:{homeTeam:summary(h2hMatches,rate),awayTeam:summary(h2hMatches,rate),firstHalf:{homeTeam:summary(h2hMatches,rate),awayTeam:summary(h2hMatches,rate)}}}};}
function leagueBucket(rate,matches){return{matches,over05Pct:rate,over15Pct:rate,over25Pct:rate,over35Pct:rate,bttsPct:rate,scoredPct:rate};}
function contextWithLeague(base,leagueRate,leagueMatches){return{...base,summaries:{...base.summaries,league:{fullMatch:leagueBucket(leagueRate,leagueMatches),firstHalf:leagueBucket(leagueRate,leagueMatches)}}};}
function candidate(modelProbability=.52,market='first_half_total_goals_live'){return{market,selection:'over',line:.5,period:'1h',bet365Verified:true,bet365Quote:{decimalOdd:2.0,price:2.0},modelProbability,minute:25,signalCount:4,evidence:{minute:25,signalCount:4},confidence:.7};}
function radar(c){return{verifiedMarkets:[c],pendingMarkets:[],marketCoverage:{completeForPick:false,selectedLineReady:false},marketIntelligence:{}};}

test('historical percentages use an unambiguous 0-100 scale, including exactly 1 percent',()=>{
  assert.equal(calibrator.historicalRate(1),.01);
  assert.equal(calibrator.historicalRate(100),1);
  assert.equal(calibrator.probability(1),1);
});

test('last 10 cannot dominate a deep full-sample prior when larger recent windows are missing',()=>{
  const s={matches:200,over05Pct:60,recent10:{matches:10,over05Pct:100},windows:{last10:{matches:10,over05Pct:100}}};
  const prior=calibrator.teamPrior(s,'over05Pct');
  assert.ok(prior>.60);
  assert.ok(prior<=.611,'ten-match burst must move the historical prior by about one point, not dominate it');
});

test('deep first-half history can legitimately promote a Bet365-verified near-value line while thresholds stay unchanged',()=>{
  const result=calibrator.calibrateRadarWithHistoricalContext(radar(candidate(.52)),context(74),{homeTeam:'Alpha',awayTeam:'Beta'});
  const selected=result.bestVerifiedMarket;
  assert.ok(selected);
  assert.equal(selected.selectionEligible,true);
  assert.ok(selected.modelProbability>.52);
  assert.ok(selected.edge>=.03);
  assert.ok(selected.expectedValue>=.05);
  assert.equal(selected.historicalCalibration.applied,true);
  assert.ok(selected.historicalCalibration.historyWeight<=calibrator.MAX_HISTORY_WEIGHT);
  assert.equal(result.historicalCalibration.thresholdsUnchanged,true);
  assert.equal(result.marketCoverage.completeForPick,true);
});

test('deep contradictory history can veto a LIVE-only candidate that originally looked valuable',()=>{
  const negative=context(20,1000,1000,40);
  const result=calibrator.calibrateRadarWithHistoricalContext(radar(candidate(.58)),negative,{homeTeam:'Alpha',awayTeam:'Beta'});
  assert.equal(result.bestVerifiedMarket,null);
  assert.equal(result.marketCoverage.completeForPick,false);
  assert.equal(result.marketCoverage.blocker,'POSITIVE_EXPECTED_VALUE_REQUIRED');
  assert.ok(result.verifiedMarkets[0].modelProbability<.55);
  assert.equal(result.verifiedMarkets[0].historicalCalibration.applied,true);
});

test('unsupported historical families do not invent a prior and keep the original probability',()=>{
  const source=candidate(.61,'corners_live');source.line=8.5;source.period='live';
  const calibrated=calibrator.calibrateCandidate(source,{homeTeam:'Alpha',awayTeam:'Beta'},context(90));
  assert.equal(calibrated.modelProbability,.61);
  assert.equal(calibrated.historicalCalibration.applied,false);
  assert.equal(calibrated.historicalCalibration.reason,'MARKET_SPECIFIC_HISTORY_NOT_AVAILABLE');
});

test('next-goal history is capped below other markets because state-dependent LIVE evidence must dominate',()=>{
  const source={...candidate(.55,'next_goal'),selection:'home',line:null,period:'live'};
  const calibrated=calibrator.calibrateCandidate(source,{homeTeam:'Alpha',awayTeam:'Beta'},context(90,1000,1000,50));
  assert.equal(calibrated.historicalCalibration.applied,true);
  assert.ok(calibrated.historicalCalibration.historyWeight<=calibrator.MAX_NEXT_GOAL_HISTORY_WEIGHT);
});

test('a real league base rate fills the gap and gets applied when this exact team has no usable sample at all',()=>{
  const thinTeamContext=contextWithLeague(context(52,0,0,0),80,200);
  const calibrated=calibrator.calibrateCandidate(candidate(.52,'first_half_total_goals_live'),{homeTeam:'Alpha',awayTeam:'Beta'},thinTeamContext);
  assert.equal(calibrated.historicalCalibration.applied,true);
  assert.equal(calibrated.historicalCalibration.historyWeight,0,'team sample is 0 -- team-history contributes no weight at all');
  assert.ok(calibrated.historicalCalibration.leagueWeight>0,'the league prior must be the thing that made this applied:true');
  assert.ok(calibrated.historicalCalibration.leagueWeight<=calibrator.MAX_LEAGUE_PRIOR_WEIGHT);
  assert.equal(calibrated.historicalCalibration.leagueProbability,0.80);
  assert.equal(calibrated.historicalCalibration.leagueSample,200);
  assert.ok(calibrated.modelProbability>.52,'a materially higher real league rate must nudge the live probability upward');
});

test('the league prior is never even considered when team sample is already thin but no league data exists (unchanged legacy behavior)',()=>{
  const calibrated=calibrator.calibrateCandidate(candidate(.52,'first_half_total_goals_live'),{homeTeam:'Alpha',awayTeam:'Beta'},context(52,0,0,0));
  assert.equal(calibrated.historicalCalibration.applied,false);
  assert.equal(calibrated.historicalCalibration.reason,'HISTORICAL_SAMPLE_TOO_SMALL');
});

test('the league prior is squeezed toward zero once team-specific history alone already earns close to the full historical weight -- it can never override genuine team-specific signal',()=>{
  const strongTeamContext=contextWithLeague(context(90,100000,100000,50),10,5000);
  const calibrated=calibrator.calibrateCandidate(candidate(.52,'first_half_total_goals_live'),{homeTeam:'Alpha',awayTeam:'Beta'},strongTeamContext);
  assert.equal(calibrated.historicalCalibration.applied,true);
  assert.ok(calibrated.historicalCalibration.historyWeight>0.29,'near-maximal real team sample should sit close to MAX_HISTORY_WEIGHT');
  assert.ok(calibrated.historicalCalibration.leagueWeight<0.001,'a contradicting league rate must be squeezed to near-nothing once team history already fills the historical weight');
  assert.equal(calibrated.historicalCalibration.leagueProbability,0.10,'the league figure still surfaces in diagnostics even though its weight is negligible -- never a silent contribution');
});

test('calibrateRadarWithHistoricalContext blends the league prior end-to-end and reports it as a distinct, auditable third tier',()=>{
  const thinTeamContext=contextWithLeague(context(52,0,0,0),82,300);
  const result=calibrator.calibrateRadarWithHistoricalContext(radar(candidate(.52)),thinTeamContext,{homeTeam:'Alpha',awayTeam:'Beta'});
  const selected=result.verifiedMarkets[0];
  assert.equal(selected.historicalCalibration.applied,true);
  assert.equal(selected.historicalCalibration.historyWeight,0);
  assert.ok(selected.historicalCalibration.leagueWeight>0);
  assert.equal(result.historicalCalibration.maxLeaguePriorWeight,calibrator.MAX_LEAGUE_PRIOR_WEIGHT);
  assert.equal(result.historicalCalibration.thresholdsUnchanged,true);
});