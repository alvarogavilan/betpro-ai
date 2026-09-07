const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){
  sequence+=1;
  return import(`../../src/operations/pick-lane-operational-status.js?live-prepass-stats=${sequence}`);
}

function governedCycle(scan){
  return {
    prematch:[],
    live:{enabled:true,attempted:true,scan,results:[],blocked:[]},
    combination:{enabled:true,attempted:false,recordIds:[],blockers:[]},
    metrics:{liveReviewsRequested:0,liveBlocked:0}
  };
}

test('LIVE telemetry counts statistics recovered in the pre-automatic-feed pass',async()=>{
  const {buildPickLaneOperationalStatus}=await loadModule();
  const status=buildPickLaneOperationalStatus({governedCycle:governedCycle({
    liveFixturesReceived:1,
    eventsAnalyzed:1,
    verifiedCandidates:0,
    picksReady:0,
    providerErrors:[],
    events:[{fixtureId:101,radar:{blockers:['LIVE_STATS_MISSING'],marketCoverage:{blocker:'LIVE_MARKET_SIGNAL_REQUIRED'}}}],
    marketCoverage:{signalsGenerated:0,quotedMarkets:0,bet365VerifiedMarkets:0,blocker:'LIVE_MARKET_SIGNAL_REQUIRED'},
    bet365Verification:{
      payloadFixturesReceived:1,
      automaticFeed:{attempted:true,error:null,diagnostics:{catalogEvents:3,matches:[{matched:true,bet365Payload:true}]}}
    },
    preAutomaticFeedStatisticsRecovery:{eligibleFixtures:1,recoveredFixtureIds:[101],failed:[]},
    matchedStatisticsRecovery:{eligibleFixtures:0,recoveredFixtureIds:[],failed:[]}
  })});

  assert.equal(status.live.bet365PayloadFixtures,1);
  assert.equal(status.live.statisticsEligible,1);
  assert.equal(status.live.statisticsRecovered,1);
  assert.notEqual(status.live.nearestBlocker,'LIVE_STATS_RECOVERY_NOT_ELIGIBLE');
  assert.equal(status.live.nearestBlocker,'LIVE_MARKET_SIGNAL_REQUIRED');
});

test('LIVE telemetry deduplicates a fixture recovered in both passes',async()=>{
  const {buildPickLaneOperationalStatus}=await loadModule();
  const status=buildPickLaneOperationalStatus({governedCycle:governedCycle({
    liveFixturesReceived:1,
    eventsAnalyzed:1,
    verifiedCandidates:0,
    picksReady:0,
    providerErrors:[],
    events:[],
    marketCoverage:{signalsGenerated:0,quotedMarkets:0,bet365VerifiedMarkets:0,blocker:'LIVE_MARKET_SIGNAL_REQUIRED'},
    bet365Verification:{payloadFixturesReceived:1,automaticFeed:{attempted:true,error:null,diagnostics:{catalogEvents:2,matches:[{matched:true,bet365Payload:true}]}}},
    preAutomaticFeedStatisticsRecovery:{eligibleFixtures:1,recoveredFixtureIds:[101],failed:[]},
    matchedStatisticsRecovery:{eligibleFixtures:1,recoveredFixtureIds:[101],failed:[]}
  })});

  assert.equal(status.live.statisticsEligible,1);
  assert.equal(status.live.statisticsRecovered,1);
});
