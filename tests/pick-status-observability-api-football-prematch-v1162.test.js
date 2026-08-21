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
    version:'v1162',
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
  assert.equal(apiFootball.attempted,true);
  assert.equal(apiFootball.response,'OK');
  assert.equal(apiFootball.freshDataObtained,true);
});

test('PREMATCH with another selected provider does not create an API-Football attempt',()=>{
  const result=buildPickStatusObservability(status({
    selectedProvider:'the-odds-api',
    prematch:{attempted:true,eventsReceived:30,nearestBlocker:'stale_quote'},
    live:{attempted:false,fixturesReceived:0,nearestBlocker:'LIVE_NOT_ATTEMPTED'}
  }));
  const apiFootball=provider(result,'API_FOOTBALL');
  assert.equal(apiFootball.attempted,false);
  assert.equal(apiFootball.response,'NOT_ATTEMPTED');
  assert.equal(apiFootball.freshDataObtained,false);
});

test('LIVE API-Football rate limit retains priority over PREMATCH provider attribution',()=>{
  const result=buildPickStatusObservability(status({
    selectedProvider:'api-football',
    prematch:{attempted:true,eventsReceived:12},
    live:{attempted:true,fixturesReceived:0,nearestBlocker:'API_FOOTBALL_RATE_LIMITED'}
  }));
  const apiFootball=provider(result,'API_FOOTBALL');
  assert.equal(apiFootball.attempted,true);
  assert.equal(apiFootball.response,'RATE_LIMITED');
  assert.equal(apiFootball.rateLimit.limited,true);
});

test('odds-api.io failures never contaminate API-Football status',()=>{
  const result=buildPickStatusObservability(status({
    selectedProvider:'api-football',
    prematch:{attempted:true,eventsReceived:12},
    live:{attempted:true,fixturesReceived:3,bet365QueryTargets:1,nearestBlocker:'ODDS_API_IO_RATE_LIMITED'}
  }));
  const apiFootball=provider(result,'API_FOOTBALL');
  const oddsApiIo=provider(result,'ODDS_API_IO');
  assert.equal(apiFootball.response,'OK');
  assert.equal(apiFootball.rateLimit.limited,false);
  assert.equal(oddsApiIo.response,'RATE_LIMITED');
  assert.equal(oddsApiIo.rateLimit.limited,true);
});
