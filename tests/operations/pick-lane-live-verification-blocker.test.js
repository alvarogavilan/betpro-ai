const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/pick-lane-operational-status.js?live-verification=${sequence}`);}

function governedCycle(scan){
  return{prematch:[],live:{enabled:true,attempted:true,scan,results:[],blocked:[]},combination:{enabled:true,attempted:false,recordIds:[],blockers:[]},metrics:{liveReviewsRequested:0,liveBlocked:0}};
}

test('reports Bet365 event matching failure instead of the generic zero verified blocker',async()=>{
  const {buildPickLaneOperationalStatus,buildPickLaneOperationalTelegramMessage,STATUS_VERSION}=await loadModule();
  const status=buildPickLaneOperationalStatus({governedCycle:governedCycle({
    liveFixturesReceived:3,
    eventsAnalyzed:3,
    verifiedCandidates:0,
    picksReady:0,
    providerErrors:[],
    events:[],
    bet365Verification:{
      payloadFixturesReceived:0,
      automaticFeed:{attempted:true,error:null,diagnostics:{catalogEvents:8,suppressedByCooldown:false,matches:[
        {matched:false,reason:'BET365_LIVE_EVENT_NOT_FOUND'},
        {matched:false,reason:'BET365_LIVE_EVENT_NOT_FOUND'},
        {matched:false,reason:'BET365_LIVE_EVENT_NOT_FOUND'}
      ]}}
    },
    matchedStatisticsRecovery:{eligibleFixtures:0,recoveredFixtureIds:[],failed:[]}
  })});
  assert.equal(status.version,STATUS_VERSION);
  assert.equal(status.live.nearestBlocker,'BET365_LIVE_EVENT_NOT_FOUND');
  assert.equal(status.live.bet365CatalogEvents,8);
  assert.equal(status.live.bet365MatchedFixtures,0);
  assert.equal(status.live.bet365PayloadFixtures,0);
  const message=buildPickLaneOperationalTelegramMessage(status);
  assert.match(message,/catálogo Bet365 8/);
  assert.match(message,/emparejados 0\/3/);
  assert.match(message,/bloqueo BET365_LIVE_EVENT_NOT_FOUND/);
});

test('reports the empty Bet365 live catalog even when providerErrors is absent',async()=>{
  const {buildPickLaneOperationalStatus,buildPickLaneOperationalTelegramMessage}=await loadModule();
  const status=buildPickLaneOperationalStatus({governedCycle:governedCycle({
    liveFixturesReceived:9,
    eventsAnalyzed:9,
    verifiedCandidates:0,
    picksReady:0,
    events:[],
    bet365Verification:{payloadFixturesReceived:0,automaticFeed:{attempted:true,error:null,diagnostics:{catalogEvents:0,suppressedByCooldown:false,matches:[]}}},
    matchedStatisticsRecovery:{eligibleFixtures:0,recoveredFixtureIds:[],failed:[]}
  })});
  assert.equal(status.live.nearestBlocker,'BET365_LIVE_CATALOG_EMPTY');
  assert.equal(status.live.bet365CatalogEvents,0);
  assert.equal(status.live.bet365QueryTargets,0);
  const message=buildPickLaneOperationalTelegramMessage(status);
  assert.match(message,/bloqueo BET365_LIVE_CATALOG_EMPTY/);
});

test('reports the exact quote blocker after every targeted event and payload matched',async()=>{
  const {buildPickLaneOperationalStatus}=await loadModule();
  const status=buildPickLaneOperationalStatus({governedCycle:governedCycle({
    liveFixturesReceived:2,
    eventsAnalyzed:2,
    verifiedCandidates:0,
    picksReady:0,
    providerErrors:[],
    events:[{radar:{blockers:[],marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'}}}],
    marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'},
    bet365Verification:{payloadFixturesReceived:2,automaticFeed:{attempted:true,error:null,diagnostics:{catalogEvents:12,suppressedByCooldown:false,matches:[{matched:true,bet365Payload:true},{matched:true,bet365Payload:true}]}}},
    matchedStatisticsRecovery:{eligibleFixtures:2,recoveredFixtureIds:[1,2],failed:[]}
  })});
  assert.equal(status.live.nearestBlocker,'LIVE_MARKET_QUOTES_REQUIRED');
  assert.equal(status.live.bet365MatchedFixtures,2);
  assert.equal(status.live.bet365PayloadFixtures,2);
  assert.equal(status.live.statisticsRecovered,2);
});

test('keeps provider rate limits above downstream verification blockers',async()=>{
  const {buildPickLaneOperationalStatus}=await loadModule();
  const status=buildPickLaneOperationalStatus({governedCycle:governedCycle({
    liveFixturesReceived:3,
    eventsAnalyzed:3,
    verifiedCandidates:0,
    picksReady:0,
    providerErrors:[{error:'API_FOOTBALL_RATE_LIMITED'}],
    events:[{radar:{marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'}}}],
    marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'},
    bet365Verification:{payloadFixturesReceived:0,automaticFeed:{attempted:true,error:null,diagnostics:{catalogEvents:0,suppressedByCooldown:false,matches:[]}}},
    matchedStatisticsRecovery:{eligibleFixtures:0,recoveredFixtureIds:[],failed:[]}
  })});
  assert.equal(status.live.nearestBlocker,'API_FOOTBALL_RATE_LIMITED');
});
