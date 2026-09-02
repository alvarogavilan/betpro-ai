import test from 'node:test';
import assert from 'node:assert/strict';
import { nearestLiveBlocker, runFastLiveCycle } from '../../src/runtime/live-fast-cycle-v53.js';

test('FAST status reports positive EV rejection instead of an aggregate quote blocker',()=>{
  const scan={
    marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'},
    events:[{radar:{bet365SignalDiagnostics:{
      finalBlocker:'POSITIVE_EXPECTED_VALUE_REQUIRED',
      totalBet365Quotes:30
    }}}]
  };
  assert.equal(nearestLiveBlocker(scan),'POSITIVE_EXPECTED_VALUE_REQUIRED');
});

test('FAST status preserves exact quote blocker when no later gate was reached',()=>{
  const scan={
    marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'},
    events:[{radar:{bet365SignalDiagnostics:{finalBlocker:'LIVE_MARKET_QUOTES_REQUIRED'}}}]
  };
  assert.equal(nearestLiveBlocker(scan),'LIVE_MARKET_QUOTES_REQUIRED');
});

test('FAST status and audit input retain every evaluated fixture in the bounded 20-event slice',async()=>{
  const values=new Map();
  const LIVE_KV={
    async get(key){return values.get(key)??null;},
    async put(key,value){values.set(key,value);},
    async list(){return{keys:[],list_complete:true};}
  };
  const events=Array.from({length:7},(_,index)=>({
    fixtureId:index+1,
    radar:{
      bet365SignalDiagnostics:{finalBlocker:'POSITIVE_EXPECTED_VALUE_REQUIRED',totalNormalizedQuotes:1,totalBet365Quotes:1,candidateFilters:[]},
      verifiedMarkets:[{market:'total_goals',selection:'over',line:2.5,period:'live',modelProbability:0.51,edge:-0.02,expectedValue:-0.03,rejectionReasons:['POSITIVE_EXPECTED_VALUE_REQUIRED']}]
    }
  }));
  const status=await runFastLiveCycle(
    {LIVE_KV},
    {
      nowMs:Date.parse('2026-09-02T14:31:00.000Z'),
      scan:async()=>({ok:true,mode:'test',liveFixturesReceived:7,eventsAnalyzed:7,actionableEvents:0,picksReady:0,events,bet365Verification:{payloadFixturesReceived:7,automaticFeed:{diagnostics:{matches:[]}}}}),
      playerProps:async()=>({ok:true,skipped:true,reason:'test'}),
      notify:async()=>({ok:true,skipped:true,reason:'test'})
    }
  );

  assert.equal(status.scan.candidateFilterDiagnostics.length,7);
});
