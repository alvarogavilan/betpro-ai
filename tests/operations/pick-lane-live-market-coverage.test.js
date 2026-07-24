const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/operations/pick-lane-operational-status.js?live-market-coverage=${sequence}`);}

function governedCycle(scan){
  return{prematch:[],live:{enabled:true,attempted:true,scan,results:[],blocked:[]},combination:{enabled:true,attempted:false,recordIds:[],blockers:[]},metrics:{liveReviewsRequested:0,liveBlocked:0}};
}

test('exposes the complete LIVE market catalogue and variants in operational status',async()=>{
  const {buildPickLaneOperationalStatus,buildPickLaneOperationalTelegramMessage,STATUS_VERSION}=await loadModule();
  const status=buildPickLaneOperationalStatus({governedCycle:governedCycle({
    liveFixturesReceived:2,
    eventsAnalyzed:2,
    verifiedCandidates:0,
    picksReady:0,
    providerErrors:[],
    events:[],
    marketCoverage:{
      fullMarketCatalog:{definitions:35,families:['goals','result','handicap','corners','cards','shots','players'],periods:['live','full_match','first_half','second_half'],selections:178},
      signalsGenerated:6,
      quotedMarkets:4,
      bet365VerifiedMarkets:2,
      blocker:'LIVE_MARKET_QUOTES_REQUIRED'
    },
    bet365Verification:{payloadFixturesReceived:0,automaticFeed:{attempted:true,error:null,diagnostics:{catalogEvents:0,suppressedByCooldown:false,matches:[]}}},
    matchedStatisticsRecovery:{eligibleFixtures:0,recoveredFixtureIds:[],failed:[]}
  })});

  assert.equal(status.version,STATUS_VERSION);
  assert.equal(status.live.marketDefinitions,35);
  assert.equal(status.live.marketVariants,178);
  assert.deepEqual(status.live.marketFamilies,['goals','result','handicap','corners','cards','shots','players']);
  assert.deepEqual(status.live.marketPeriods,['live','full_match','first_half','second_half']);
  assert.equal(status.live.marketSignals,6);
  assert.equal(status.live.quotedMarkets,4);
  assert.equal(status.live.verifiedMarkets,2);

  const message=buildPickLaneOperationalTelegramMessage(status);
  assert.match(message,/Cobertura LIVE: mercados 35 · variantes 178/);
  assert.match(message,/familias goals,result,handicap,corners,cards,shots,players/);
  assert.match(message,/periodos live,full_match,first_half,second_half/);
  assert.match(message,/señales 6 · cotizados 4 · Bet365 verificados 2/);
});
