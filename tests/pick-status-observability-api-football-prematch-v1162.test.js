const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const esbuild=require('esbuild');

const dir=mkdtempSync(join(tmpdir(),'betpro-api-football-observability-'));
const outfile=join(dir,'module.cjs');
esbuild.buildSync({entryPoints:['src/operations/pick-status-observability.js'],bundle:true,platform:'node',format:'cjs',outfile,logLevel:'silent'});
const {buildPickStatusObservability}=require(outfile);
process.on('exit',()=>rmSync(dir,{recursive:true,force:true}));

function provider(result,name){return result.providers.find(entry=>entry.provider===name);}
function status({selectedProvider=null,prematch={},live={}}={}){
  return{
    version:'v1168',
    scheduler:{selectedProvider},
    metrics:{picksReadyForReview:0},
    pickLanes:{prematch,live},
    safety:{readOnly:true}
  };
}

test('PREMATCH API-Football selection is attributed without a LIVE attempt',()=>{
  const result=buildPickStatusObservability(status({
    selectedProvider:'api-football',
    prematch:{attempted:true,eventsReceived:30,nearestBlocker:'stale_quote'},
    live:{attempted:false,fixturesReceived:0,nearestBlocker:'LIVE_NOT_ATTEMPTED'}
  }));
  const apiFootball=provider(result,'API_FOOTBALL');
  const theOddsApi=provider(result,'THE_ODDS_API');
  assert.equal(apiFootball.attempted,true);
  assert.equal(apiFootball.response,'OK');
  assert.equal(apiFootball.freshDataObtained,true);
  assert.equal(theOddsApi.attempted,false);
  assert.equal(theOddsApi.response,'NOT_ATTEMPTED');
  assert.equal(theOddsApi.freshDataObtained,false);
});

test('PREMATCH The Odds API selection is attributed explicitly',()=>{
  const result=buildPickStatusObservability(status({
    selectedProvider:'the-odds-api',
    prematch:{attempted:true,eventsReceived:30,nearestBlocker:'stale_quote'},
    live:{attempted:false,fixturesReceived:0,nearestBlocker:'LIVE_NOT_ATTEMPTED'}
  }));
  const apiFootball=provider(result,'API_FOOTBALL');
  const theOddsApi=provider(result,'THE_ODDS_API');
  assert.equal(apiFootball.attempted,false);
  assert.equal(apiFootball.response,'NOT_ATTEMPTED');
  assert.equal(theOddsApi.attempted,true);
  assert.equal(theOddsApi.response,'OK');
  assert.equal(theOddsApi.freshDataObtained,true);
});

test('PREMATCH API-Football provider error is attributed only when API-Football was selected',()=>{
  const apiFootballResult=buildPickStatusObservability(status({
    selectedProvider:'api-football',
    prematch:{attempted:true,eventsReceived:0,providerError:'API_FOOTBALL_HTTP_500'},
    live:{attempted:false,fixturesReceived:0}
  }));
  assert.equal(provider(apiFootballResult,'API_FOOTBALL').attempted,true);
  assert.equal(provider(apiFootballResult,'API_FOOTBALL').response,'ERROR');
  assert.equal(provider(apiFootballResult,'THE_ODDS_API').response,'NOT_ATTEMPTED');

  const theOddsResult=buildPickStatusObservability(status({
    selectedProvider:'the-odds-api',
    prematch:{attempted:true,eventsReceived:0,providerError:'THE_ODDS_API_HTTP_500'},
    live:{attempted:false,fixturesReceived:0}
  }));
  assert.equal(provider(theOddsResult,'API_FOOTBALL').attempted,false);
  assert.equal(provider(theOddsResult,'API_FOOTBALL').response,'NOT_ATTEMPTED');
});

test('LIVE API-Football rate limit retains priority over PREMATCH provider attribution',()=>{
  const result=buildPickStatusObservability(status({
    selectedProvider:'api-football',
    prematch:{attempted:true,eventsReceived:12,providerError:'API_FOOTBALL_HTTP_500'},
    live:{attempted:true,fixturesReceived:0,nearestBlocker:'API_FOOTBALL_RATE_LIMITED'}
  }));
  const apiFootball=provider(result,'API_FOOTBALL');
  const theOddsApi=provider(result,'THE_ODDS_API');
  assert.equal(apiFootball.attempted,true);
  assert.equal(apiFootball.response,'RATE_LIMITED');
  assert.equal(apiFootball.rateLimit.limited,true);
  assert.equal(theOddsApi.attempted,false);
  assert.equal(theOddsApi.response,'NOT_ATTEMPTED');
});

test('odds-api.io failures never contaminate API-Football or The Odds API status',()=>{
  const result=buildPickStatusObservability(status({
    selectedProvider:'api-football',
    prematch:{attempted:true,eventsReceived:12},
    live:{attempted:true,fixturesReceived:3,bet365QueryTargets:1,nearestBlocker:'ODDS_API_IO_RATE_LIMITED'}
  }));
  const apiFootball=provider(result,'API_FOOTBALL');
  const theOddsApi=provider(result,'THE_ODDS_API');
  const oddsApiIo=provider(result,'ODDS_API_IO');
  assert.equal(apiFootball.response,'OK');
  assert.equal(apiFootball.rateLimit.limited,false);
  assert.equal(theOddsApi.attempted,false);
  assert.equal(theOddsApi.response,'NOT_ATTEMPTED');
  assert.equal(oddsApiIo.response,'RATE_LIMITED');
  assert.equal(oddsApiIo.rateLimit.limited,true);
});

test('The Odds API provider error is only attributed when The Odds API was selected',()=>{
  const apiFootballResult=buildPickStatusObservability(status({
    selectedProvider:'api-football',
    prematch:{attempted:true,eventsReceived:0,providerError:'API_FOOTBALL_HTTP_500'},
    live:{attempted:false,fixturesReceived:0}
  }));
  assert.equal(provider(apiFootballResult,'THE_ODDS_API').response,'NOT_ATTEMPTED');

  const theOddsResult=buildPickStatusObservability(status({
    selectedProvider:'the-odds-api',
    prematch:{attempted:true,eventsReceived:0,providerError:'OUT_OF_USAGE_CREDITS'},
    live:{attempted:false,fixturesReceived:0}
  }));
  assert.equal(provider(theOddsResult,'THE_ODDS_API').response,'ERROR');
});

test('PREMATCH odds-api.io recovery reports fresh data only after a successful join',()=>{
  const recovered=buildPickStatusObservability(status({
    selectedProvider:'api-football',
    prematch:{
      attempted:true,
      eventsReceived:12,
      bet365ReferenceRecovery:{requested:true,joined:2,rateLimited:false}
    },
    live:{attempted:false,fixturesReceived:0}
  }));
  const recoveredOddsApiIo=provider(recovered,'ODDS_API_IO');
  assert.equal(recoveredOddsApiIo.attempted,true);
  assert.equal(recoveredOddsApiIo.response,'OK');
  assert.equal(recoveredOddsApiIo.freshDataObtained,true);

  const emptyRecovery=buildPickStatusObservability(status({
    selectedProvider:'api-football',
    prematch:{
      attempted:true,
      eventsReceived:12,
      bet365ReferenceRecovery:{requested:true,joined:0,rateLimited:false}
    },
    live:{attempted:false,fixturesReceived:0}
  }));
  const emptyOddsApiIo=provider(emptyRecovery,'ODDS_API_IO');
  assert.equal(emptyOddsApiIo.attempted,true);
  assert.equal(emptyOddsApiIo.response,'OK');
  assert.equal(emptyOddsApiIo.freshDataObtained,false);
});
