const test=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const esbuild=require('esbuild');

const dir=mkdtempSync(join(tmpdir(),'betpro-live-identity-observability-'));
const outfile=join(dir,'module.cjs');
esbuild.buildSync({entryPoints:['src/operations/pick-status-observability.js'],bundle:true,platform:'node',format:'cjs',outfile,logLevel:'silent'});
const {laneCounts}=require(outfile);
process.on('exit',()=>rmSync(dir,{recursive:true,force:true}));

test('LIVE identity funnel uses verified Bet365 matches instead of all analyzed fixtures',()=>{
  const funnel=laneCounts({
    fixturesReceived:9,
    eventsAnalyzed:9,
    bet365MatchedFixtures:4,
    quotedMarkets:3,
    verifiedMarkets:3
  },'LIVE');
  assert.equal(funnel.fixturesReceived,9);
  assert.equal(funnel.fixturesIdentityMatched,4);
  assert.equal(funnel.fixturesWithinWindow,4);
});

test('explicit identity metric remains authoritative when supplied',()=>{
  const funnel=laneCounts({
    fixturesReceived:9,
    eventsAnalyzed:9,
    bet365MatchedFixtures:4,
    fixturesIdentityMatched:3
  },'LIVE');
  assert.equal(funnel.fixturesIdentityMatched,3);
});

test('PREMATCH retains eventsAnalyzed fallback semantics',()=>{
  const funnel=laneCounts({fixturesReceived:5,eventsAnalyzed:3,bet365MatchedFixtures:1},'PREMATCH');
  assert.equal(funnel.fixturesIdentityMatched,3);
});
