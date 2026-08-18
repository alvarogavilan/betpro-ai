const test = require('node:test');
const assert = require('node:assert/strict');

let sequence=0;
async function loadModule(){ sequence+=1; return import(`../../src/operations/live-bet365-matching-diagnostics-admin.js?test=${sequence}`); }

test('operational live fallback preserves aggregate evidence when the detailed scan snapshot is unavailable',async()=>{
  const { operationalLiveSummary }=await loadModule();
  const summary=operationalLiveSummary({
    lastRealLiveRunAt:'2026-08-18T02:40:43.629Z',
    live:{
      fixturesReceived:5,
      eventsAnalyzed:5,
      bet365CatalogEvents:5,
      bet365QueryTargets:5,
      bet365MatchedFixtures:3,
      bet365PayloadFixtures:2,
      statisticsRecovered:0,
      marketSignals:0,
      quotedMarkets:0,
      verifiedMarkets:0,
      blockers:['BET365_LIVE_EVENT_NOT_FOUND','LIVE_MARKET_QUOTES_REQUIRED'],
      nearestBlocker:'BET365_LIVE_EVENT_NOT_FOUND'
    }
  });
  assert.deepEqual(summary,{
    lastRealRunAt:'2026-08-18T02:40:43.629Z',
    fixturesReceived:5,
    eventsAnalyzed:5,
    catalogEvents:5,
    queryTargets:5,
    matchedFixtures:3,
    payloadFixtures:2,
    statisticsRecovered:0,
    marketSignals:0,
    quotedMarkets:0,
    verifiedMarkets:0,
    blockers:['BET365_LIVE_EVENT_NOT_FOUND','LIVE_MARKET_QUOTES_REQUIRED'],
    nearestBlocker:'BET365_LIVE_EVENT_NOT_FOUND'
  });
});
