const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const esbuild=require('esbuild');

const dir=mkdtempSync(join(tmpdir(),'betpro-observability-'));
const outfile=join(dir,'module.cjs');
esbuild.buildSync({entryPoints:['src/operations/pick-status-observability.js'],bundle:true,platform:'node',format:'cjs',outfile,logLevel:'silent'});
const observability=require(outfile);
process.on('exit',()=>rmSync(dir,{recursive:true,force:true}));

function status(prematch={},live={},selectedProvider=null){return{version:'v89',scheduler:{selectedProvider},metrics:{picksReadyForReview:0},pickLanes:{prematch,live},privateReview:null,safety:{readOnly:true}};}

test('preserves a versioned additive schema without receipt identifiers',()=>{
  const result=observability.buildPickStatusObservability(status(),{BETPRO_RUNTIME_BUILD:'v89'});
  assert.equal(result.schemaVersion,'pick-status-observability-v1');
  assert.equal(result.runtimeVersion,'v89');
  assert.equal(result.privacy.telegramReceiptIdsExposed,false);
  assert.equal('messageId' in result,false);
  assert.equal('chatId' in result,false);
});

test('THE_ODDS_API reports attempted:true only when PREMATCH actually selected it',()=>{
  const skipped=observability.buildPickStatusObservability(status({attempted:false,fixturesReceived:0,nearestBlocker:'PREMATCH_DISABLED_LIVE_ONLY_ISOLATION'},{}));
  const theOddsApiSkipped=skipped.providers.find(entry=>entry.provider==='THE_ODDS_API');
  assert.equal(theOddsApiSkipped.attempted,false);
  assert.equal(theOddsApiSkipped.response,'NOT_ATTEMPTED');

  const attempted=observability.buildPickStatusObservability(status({attempted:true,fixturesReceived:9,nearestBlocker:null},{},'the-odds-api'));
  const theOddsApiAttempted=attempted.providers.find(entry=>entry.provider==='THE_ODDS_API');
  assert.equal(theOddsApiAttempted.attempted,true,'a PREMATCH cycle that selected The Odds API must report that provider as attempted');
  assert.equal(theOddsApiAttempted.freshDataObtained,true);
});

test('zero fixtures creates cycle blocker but no ghost candidate',()=>{
  const result=observability.buildPickStatusObservability(status({fixturesReceived:0,nearestBlocker:'THE_ODDS_API_RATE_LIMITED'},{}));
  assert.equal(result.funnel.prematch.fixturesReceived,0);
  assert.equal(result.furthestCandidate.prematch,null);
  assert.ok(Object.values(result.candidateBlockerCounts.prematch).every(value=>value===0));
  assert.equal(result.nearestBlocker.prematch.route,'PREMATCH_NO_CANDIDATE');
  assert.equal(result.nearestBlocker.prematch.blockerCode,'THE_ODDS_API_RATE_LIMITED');
});

test('live API Football failure does not contaminate prematch',()=>{
  const result=observability.buildPickStatusObservability(status(
    {fixturesReceived:3,eventsAnalyzed:2,nearestBlocker:'BET365_NOT_FRESH'},
    {fixturesReceived:0,nearestBlocker:'API_FOOTBALL_RATE_LIMITED'}
  ));
  assert.equal(result.nearestBlocker.live.blockerCode,'API_FOOTBALL_RATE_LIMITED');
  assert.notEqual(result.nearestBlocker.prematch.blockerCode,'API_FOOTBALL_RATE_LIMITED');
  assert.equal(result.funnel.prematch.fixturesReceived,3);
});

test('fixture identity and exact market identity remain separate',()=>{
  const funnel=observability.laneCounts({fixturesReceived:5,eventsAnalyzed:3,quotedMarkets:2,verifiedMarkets:1},'PREMATCH');
  assert.equal(funnel.fixturesIdentityMatched,3);
  assert.equal(funnel.marketsReceived,2);
  assert.equal(funnel.exactMarketsMatched,1);
});

test('live contains explicit statistics and signal stages',()=>{
  const funnel=observability.laneCounts({fixturesReceived:2,eventsAnalyzed:2,statisticsRecovered:1,marketSignals:0},'LIVE');
  assert.equal(funnel.currentStatisticsComplete,1);
  assert.equal(funnel.currentSignalsGenerated,0);
  assert.ok(observability.LIVE_STAGES.indexOf('currentStatisticsComplete')<observability.LIVE_STAGES.indexOf('probabilitiesCalculated'));
  assert.ok(observability.LIVE_STAGES.indexOf('currentSignalsGenerated')<observability.LIVE_STAGES.indexOf('probabilitiesCalculated'));
});

test('internal independent model absence is evaluated failure',()=>{
  assert.equal(observability.inferStatusFromBlocker('INDEPENDENT_MODEL_NOT_SUPPORTED'),'EVALUATED_AND_FAILED');
  assert.equal(observability.inferStatusFromBlocker('ODDS_API_IO_RATE_LIMITED'),'PROVIDER_UNAVAILABLE');
});

test('one real candidate contributes to at most one blocker',()=>{
  const counts=observability.candidateBlockerCounts({fixturesReceived:1,nearestBlocker:'BET365_NOT_FRESH'},observability.COMMON_STAGES);
  assert.equal(counts.bet365Fresh,1);
  assert.equal(Object.values(counts).reduce((sum,value)=>sum+value,0),1);
});

test('furthest candidate selection is based on consecutive passed stages',()=>{
  const funnel=observability.zeroStages(observability.COMMON_STAGES);
  funnel.fixturesReceived=4;
  funnel.fixturesIdentityMatched=3;
  funnel.fixturesWithinWindow=2;
  const candidate=observability.furthestCandidate({},funnel,observability.COMMON_STAGES);
  assert.equal(candidate.stageReached,'fixturesWithinWindow');
  assert.equal(candidate.nextRequiredStage,'marketsReceived');
});

test('downstream stages remain distinct from nearest blocker',()=>{
  const funnel=observability.zeroStages(observability.COMMON_STAGES);
  funnel.fixturesReceived=1;
  funnel.fixturesIdentityMatched=1;
  const candidate=observability.furthestCandidate({},funnel,observability.COMMON_STAGES);
  const downstream=observability.downstream(candidate,observability.COMMON_STAGES);
  assert.equal(candidate.nextRequiredStage,'fixturesWithinWindow');
  assert.equal(downstream[0],'fixturesWithinWindow');
  assert.ok(downstream.includes('telegramDelivered'));
});

test('value is null unless edge and fair price both exist',()=>{
  const funnel=observability.zeroStages(observability.COMMON_STAGES);
  funnel.fixturesReceived=1;
  const partial=observability.furthestCandidate({edge:0.04},funnel,observability.COMMON_STAGES);
  assert.equal(partial.value.calculated,false);
  assert.equal(partial.value.edge,0.04);
  assert.equal(partial.value.fairPrice,null);
  const complete=observability.furthestCandidate({edge:0.04,fairPrice:2.1},funnel,observability.COMMON_STAGES);
  assert.equal(complete.value.calculated,true);
});