const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../src/operations/live-radar-verified-admin.js?test=${sequence}`); }

test('diagnostics report live statistics as the blocker when fresh Bet365 quotes exist but no signals can be generated',async()=>{
  const { verifiedLiveDiagnostics }=await loadModule();
  const diagnostics=verifiedLiveDiagnostics({
    bet365Verification:{
      payloadFixturesReceived:1,
      automaticFeed:{ diagnostics:{ bookmakerQuoteCount:40,bet365QuoteCount:40,lineCount:40 } }
    },
    matchedStatisticsRecovery:{
      attempted:true,
      targetedFixtureIds:[1601403],
      recoveredFixtureIds:[],
      failed:[{ fixtureId:1601403,stage:'statistics',attempt:1,error:'LIVE_STATS_EMPTY' }]
    },
    events:[{ fixtureId:1601403,statisticsError:'LIVE_STATS_DEFERRED' }],
    marketCoverage:{ quotedMarkets:0,signalsGenerated:0,blocker:'LIVE_MARKET_QUOTES_REQUIRED' }
  });
  assert.deepEqual(diagnostics,{
    providerQuoteCount:40,
    bet365QuoteCount:40,
    payloadFixturesReceived:1,
    signalsGenerated:0,
    quotedMarkets:0,
    statisticsRecoveryAttempted:true,
    statisticsTargetedFixtures:1,
    statisticsRecoveredFixtures:0,
    statisticsEmpty:true,
    nearestBlocker:'LIVE_STATS_MISSING'
  });
});

test('diagnostics keep quote acquisition as the blocker when no provider quotes were received',async()=>{
  const { verifiedLiveDiagnostics }=await loadModule();
  const diagnostics=verifiedLiveDiagnostics({
    bet365Verification:{ payloadFixturesReceived:0,automaticFeed:{ diagnostics:{ bookmakerQuoteCount:0,bet365QuoteCount:0,lineCount:0 } } },
    matchedStatisticsRecovery:{ attempted:false,targetedFixtureIds:[],recoveredFixtureIds:[],failed:[] },
    events:[],
    marketCoverage:{ quotedMarkets:0,signalsGenerated:0,blocker:'LIVE_MARKET_QUOTES_REQUIRED' }
  });
  assert.equal(diagnostics.providerQuoteCount,0);
  assert.equal(diagnostics.nearestBlocker,'LIVE_MARKET_QUOTES_REQUIRED');
  assert.equal(diagnostics.statisticsEmpty,false);
});
