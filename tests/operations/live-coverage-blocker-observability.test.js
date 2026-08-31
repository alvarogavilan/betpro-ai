const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/live-radar-verified-scan.js?coverageBlocker=${sequence}`);}

test('providerQuoteCount understands current odds-api.io match diagnostics',async()=>{
  const {providerQuoteCount}=await loadModule();
  const diagnostics={matches:[
    {fixtureId:1,matched:true,bet365Payload:true,returnedBookmakers:['Bet365','Winamax FR']},
    {fixtureId:2,matched:true,bet365Payload:true,returnedBookmakers:['Bet365']}
  ]};
  assert.equal(providerQuoteCount(diagnostics),2);
});

test('coverage blocker reports missing LIVE stats when quotes exist but statistics recovery is empty',async()=>{
  const {resolveCoverageBlocker}=await loadModule();
  const blocker=resolveCoverageBlocker(
    {picksReady:0,signalsGenerated:0,normalizedQuotes:4,bet365NormalizedQuotes:2,quotedMarkets:0,bet365VerifiedMarkets:0},
    {needsStatisticsRecovery:1,recoveredFixtureIds:[],failed:[{fixtureId:777,stage:'statistics',error:'LIVE_STATS_EMPTY'}]},
    {matches:[{fixtureId:777,matched:true,bet365Payload:true,returnedBookmakers:['Bet365']}]}
  );
  assert.equal(blocker,'LIVE_STATS_MISSING');
});

test('coverage blocker reports signal gap when provider quotes exist and stats are not the missing stage',async()=>{
  const {resolveCoverageBlocker}=await loadModule();
  const blocker=resolveCoverageBlocker(
    {picksReady:0,signalsGenerated:0,normalizedQuotes:3,bet365NormalizedQuotes:1,quotedMarkets:0,bet365VerifiedMarkets:0},
    {needsStatisticsRecovery:0,recoveredFixtureIds:[],failed:[]},
    {}
  );
  assert.equal(blocker,'LIVE_MARKET_SIGNAL_REQUIRED');
});

test('coverage blocker keeps quote blocker when no normalized or provider quotes exist',async()=>{
  const {resolveCoverageBlocker}=await loadModule();
  assert.equal(resolveCoverageBlocker({picksReady:0,signalsGenerated:0,normalizedQuotes:0,bet365NormalizedQuotes:0},{failed:[]},{}),'LIVE_MARKET_QUOTES_REQUIRED');
});
