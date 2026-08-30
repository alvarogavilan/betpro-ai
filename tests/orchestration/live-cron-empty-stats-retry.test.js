const test=require('node:test');
const assert=require('node:assert/strict');

// Regression boundary: this exercises the natural governed LIVE lane, not the admin scan endpoint.
let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/orchestration/governed-pick-review-cycle.js?cron-empty-stats=${sequence}`);}

function successfulEmptyScan(){
  return {
    ok:true,
    liveFixturesReceived:1,
    eventsAnalyzed:1,
    verifiedCandidates:[],
    picksReady:0,
    providerErrors:[],
    marketCoverage:{},
    bet365Verification:{}
  };
}

test('automatic LIVE lane propagates the configured bounded empty-statistics retry count',async()=>{
  const {liveLane}=await loadModule();
  let receivedOptions=null;
  const result=await liveLane({
    env:{
      BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'true',
      BETPRO_LIVE_EMPTY_STATS_ATTEMPTS:'2'
    },
    runLiveScan:async(_env,options)=>{
      receivedOptions=options;
      return successfulEmptyScan();
    }
  });

  assert.equal(result.attempted,true);
  assert.equal(receivedOptions.emptyStatisticsAttempts,2);
});

test('automatic LIVE lane caps empty-statistics retries at two',async()=>{
  const {liveLane}=await loadModule();
  let receivedOptions=null;
  await liveLane({
    env:{
      BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'true',
      BETPRO_LIVE_EMPTY_STATS_ATTEMPTS:'99'
    },
    runLiveScan:async(_env,options)=>{
      receivedOptions=options;
      return successfulEmptyScan();
    }
  });

  assert.equal(receivedOptions.emptyStatisticsAttempts,2);
});
