import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPickLaneOperationalStatus, liveFurthestCandidateBlocker } from '../../src/operations/pick-lane-operational-status.js';

function liveCycle({ eligibleFixtures=2, recoveredFixtureIds=[], failed=[{fixtureId:101,error:'LIVE_STATS_EMPTY'},{fixtureId:102,error:'LIVE_STATS_EMPTY'}] }={}) {
  return {
    prematch:[],
    metrics:{ prematchCandidates:0,prematchReviewsRequested:0,liveReviewsRequested:0,liveBlocked:1 },
    live:{
      enabled:true,
      attempted:true,
      scan:{
        liveFixturesReceived:3,
        eventsAnalyzed:3,
        verifiedCandidates:0,
        picksReady:0,
        providerErrors:[],
        events:[
          {fixtureId:101,radar:{blockers:['LIVE_STATS_MISSING'],marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'}}},
          {fixtureId:102,radar:{blockers:['LIVE_STATS_MISSING'],marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'}}},
          {fixtureId:103,radar:{blockers:[],marketCoverage:{blocker:'LIVE_MARKET_QUOTES_REQUIRED'}}}
        ],
        bet365Verification:{
          payloadFixturesReceived:2,
          automaticFeed:{
            attempted:true,
            diagnostics:{
              catalogEvents:6,
              matches:[
                {fixtureId:101,matched:true,bet365Payload:true},
                {fixtureId:102,matched:true,bet365Payload:true},
                {fixtureId:103,matched:false,reason:'BET365_LIVE_EVENT_NOT_FOUND'}
              ]
            }
          }
        },
        matchedStatisticsRecovery:{eligibleFixtures,recoveredFixtureIds,failed},
        marketCoverage:{
          signalsGenerated:0,
          quotedMarkets:0,
          bet365VerifiedMarkets:0,
          blocker:'LIVE_MARKET_QUOTES_REQUIRED',
          fullMarketCatalog:{definitions:35,selections:178,families:['goals','result'],periods:['live','full_match']}
        }
      },
      results:[],
      blocked:[{blockers:['BET365_LIVE_EVENT_NOT_FOUND','LIVE_MARKET_QUOTES_REQUIRED']}]
    },
    combination:{enabled:false,attempted:false,blockers:[]}
  };
}

test('LIVE nearest blocker follows the furthest Bet365 payload candidates, not an earlier unmatched fixture',()=>{
  const status=buildPickLaneOperationalStatus({
    schedulerResult:{ok:true,skipped:false,metrics:{eventsReceived:0,opportunitiesAccepted:0,opportunitiesRejected:0,providerError:null}},
    feedResult:{eventsReceived:0,opportunitiesAccepted:0,opportunitiesRejected:0},
    governedCycle:liveCycle(),
    privateReviewSummary:{failed:0}
  });

  assert.equal(status.live.bet365MatchedFixtures,2);
  assert.equal(status.live.bet365PayloadFixtures,2);
  assert.equal(status.live.statisticsEligible,2);
  assert.equal(status.live.statisticsRecovered,0);
  assert.ok(status.live.blockers.includes('BET365_LIVE_EVENT_NOT_FOUND'),'the unmatched fixture remains visible in diagnostics');
  assert.ok(status.live.blockers.includes('LIVE_STATS_MISSING'),'the downstream statistics blocker remains visible');
  assert.equal(status.live.nearestBlocker,'LIVE_STATS_MISSING','the closest viable LIVE candidates reached Bet365 payload and are blocked later at statistics');
});

test('payload-bearing fixtures that never become statistics-eligible surface a dedicated fail-closed diagnostic',()=>{
  const status=buildPickLaneOperationalStatus({
    schedulerResult:{ok:true,skipped:false,metrics:{providerError:null}},
    feedResult:{},
    governedCycle:liveCycle({eligibleFixtures:0,recoveredFixtureIds:[],failed:[]}),
    privateReviewSummary:{failed:0}
  });

  assert.equal(status.live.bet365PayloadFixtures,2);
  assert.equal(status.live.statisticsEligible,0);
  assert.equal(status.live.statisticsRecovered,0);
  assert.equal(status.live.nearestBlocker,'LIVE_STATS_RECOVERY_NOT_ELIGIBLE');
});

test('matching remains the nearest blocker when no fixture reaches a Bet365 match or payload',()=>{
  assert.equal(liveFurthestCandidateBlocker({
    fixturesReceived:3,
    catalogEvents:6,
    matchedFixtures:0,
    payloadFixtures:0,
    matchBlockers:['BET365_LIVE_EVENT_NOT_FOUND'],
    allBlockers:['BET365_LIVE_EVENT_NOT_FOUND','LIVE_MARKET_QUOTES_REQUIRED']
  }),'BET365_LIVE_EVENT_NOT_FOUND');
});
