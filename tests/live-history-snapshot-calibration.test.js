const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../src/intelligence/live-history-snapshot-calibration.js?snapshotCalibration=${sequence}`);}
function kv(initial={}){const data=new Map(Object.entries(initial));return{async get(key){return data.get(key)??null;},async put(key,value){data.set(key,value);},data};}
function event({ready=false}={}){const candidate={market:'total_goals_live',selection:'over',line:1.5,period:'live',bet365Verified:true,bet365Quote:{decimalOdd:1.90,timestamp:'2026-08-31T19:00:00.000Z'},modelProbability:0.54,edge:0.0137,expectedValue:0.026};return{fixtureId:7001,homeTeamId:10,awayTeamId:20,homeTeam:'Home',awayTeam:'Away',minute:33,radar:{allowed:true,signalCount:4,momentumScore:71,verifiedMarkets:[candidate],recommendedMarkets:[candidate],bestVerifiedMarket:ready?candidate:null,marketCoverage:{completeForPick:ready}}};}
function snapshot(sourceEvent){return{savedAt:1,result:{mode:'test-live',events:[sourceEvent],candidates:[sourceEvent],verifiedCandidates:sourceEvent.radar.marketCoverage.completeForPick?[sourceEvent]:[],marketCoverage:{picksReady:sourceEvent.radar.marketCoverage.completeForPick?1:0,blocker:sourceEvent.radar.marketCoverage.completeForPick?null:'POSITIVE_EXPECTED_VALUE_REQUIRED'}}};}
function context(){return{available:true,blockers:[],summaries:{home:{matches:180},away:{matches:170},headToHead:{matches:12}},warehouse:{source:'betpro-private-football-warehouse'}};}

test('recalibrates every verified Bet365 line from the local 2500-fixture archive before review and can promote a candidate',async()=>{
  const {calibrateVerifiedLiveSnapshotWithHistory,SNAPSHOT_KEY}=await loadModule(),source=event({ready:false}),store=kv({[SNAPSHOT_KEY]:JSON.stringify(snapshot(source))}),calls=[];
  const result=await calibrateVerifiedLiveSnapshotWithHistory({LIVE_KV:store},{nowMs:1_788_200_000_000,historyLoader:async(_env,input,options)=>{calls.push({input,options});return context();},calibrator:{calibrateRadarWithHistoricalContext(radar){const selected={...radar.verifiedMarkets[0],modelProbability:0.61,edge:0.0837,expectedValue:0.159,selectionEligible:true,historicalCalibration:{applied:true}};return{...radar,verifiedMarkets:[selected],rankedVerifiedMarkets:[selected],discardedVerifiedMarkets:[],bestVerifiedMarket:selected,recommendedMarkets:[selected],marketCoverage:{...radar.marketCoverage,completeForPick:true,selectedLineReady:true,blocker:null},historicalCalibration:{appliedCandidates:1}};}}});
  assert.equal(result.ok,true);assert.equal(result.promotedEvents,1);assert.equal(result.picksReady,1);assert.equal(result.providerCallsExecuted,0);assert.equal(calls.length,1);assert.equal(calls[0].input.limit,2500);assert.equal(calls[0].options.allowProviderFallback,false);
  const persisted=JSON.parse(await store.get(SNAPSHOT_KEY));assert.equal(persisted.result.picksReady,1);assert.equal(persisted.result.verifiedCandidates.length,1);assert.equal(persisted.result.events[0].deepHistoryCalibration.promoted,true);assert.equal(persisted.result.events[0].radar.bestVerifiedMarket.edge,0.0837);assert.equal(persisted.result.deepHistoryCalibration.localWarehouseOnly,true);assert.equal(persisted.result.deepHistoryCalibration.thresholdsUnchanged,true);
});

test('candidateEvent resolves leagueId using the same fallback order already established for this event shape by live-radar-verified-scan.js, and forwards it to the history loader',async()=>{
  const {calibrateVerifiedLiveSnapshotWithHistory,SNAPSHOT_KEY,candidateEvent}=await loadModule();
  assert.equal(candidateEvent({league:{id:39,season:2026}}).leagueId,'39');
  assert.equal(candidateEvent({competitionId:61}).leagueId,'61');
  assert.equal(candidateEvent({fixture:{league:{id:78}}}).leagueId,'78');
  assert.equal(candidateEvent({}).leagueId,null);

  const source={...event({ready:false})};source.league={id:39,season:2026};
  const store=kv({[SNAPSHOT_KEY]:JSON.stringify(snapshot(source))}),calls=[];
  await calibrateVerifiedLiveSnapshotWithHistory({LIVE_KV:store},{historyLoader:async(_env,input)=>{calls.push(input);return context();},calibrator:{calibrateRadarWithHistoricalContext:radar=>radar}});
  assert.equal(calls[0].leagueId,'39');
});

test('deep history can veto an initially ready candidate instead of forcing more picks',async()=>{
  const {calibrateVerifiedLiveSnapshotWithHistory,SNAPSHOT_KEY}=await loadModule(),source=event({ready:true}),store=kv({[SNAPSHOT_KEY]:JSON.stringify(snapshot(source))});
  const result=await calibrateVerifiedLiveSnapshotWithHistory({LIVE_KV:store},{historyLoader:async()=>context(),calibrator:{calibrateRadarWithHistoricalContext(radar){const rejected={...radar.verifiedMarkets[0],modelProbability:0.48,edge:-0.0463,expectedValue:-0.088,selectionEligible:false,rejectionReasons:['MINIMUM_LIVE_EDGE_REQUIRED','MINIMUM_LIVE_EXPECTED_VALUE_REQUIRED'],historicalCalibration:{applied:true}};return{...radar,verifiedMarkets:[rejected],rankedVerifiedMarkets:[],discardedVerifiedMarkets:[rejected],bestVerifiedMarket:null,recommendedMarkets:[rejected],marketCoverage:{...radar.marketCoverage,completeForPick:false,selectedLineReady:false,blocker:'POSITIVE_EXPECTED_VALUE_REQUIRED'},historicalCalibration:{appliedCandidates:1}};}}});
  assert.equal(result.vetoedEvents,1);assert.equal(result.picksReady,0);const persisted=JSON.parse(await store.get(SNAPSHOT_KEY));assert.equal(persisted.result.verifiedCandidates.length,0);assert.equal(persisted.result.events[0].deepHistoryCalibration.vetoed,true);assert.equal(persisted.result.marketCoverage.blocker,'POSITIVE_EXPECTED_VALUE_REQUIRED');
});