import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPickStatusObservability } from '../src/operations/pick-status-observability.js';

test('sparse PREMATCH counters report a Value blocker at valuePassed without inventing intermediate passes', () => {
  const result=buildPickStatusObservability({
    pickLanes:{
      prematch:{
        attempted:true,
        eventsReceived:11,
        eventsAnalyzed:0,
        nearestBlocker:'NON_POSITIVE_EXPECTED_VALUE'
      }
    }
  });

  assert.equal(result.furthestCandidate.prematch.stageReached,'fixturesReceived');
  assert.equal(result.furthestCandidate.prematch.nextRequiredStage,'fixturesIdentityMatched');
  assert.equal(result.nearestBlocker.prematch.blockerCode,'NON_POSITIVE_EXPECTED_VALUE');
  assert.equal(result.nearestBlocker.prematch.stage,'valuePassed');
  assert.equal(result.candidateBlockerCounts.prematch.valuePassed,1);
  assert.equal(result.funnel.prematch.fixturesIdentityMatched,0);
  assert.equal(result.funnel.prematch.probabilitiesCalculated,0);
  assert.equal(result.funnel.prematch.valuePassed,0);
});

test('edge-only blockers are also classified at the governed Value stage', () => {
  const result=buildPickStatusObservability({
    pickLanes:{prematch:{eventsReceived:3,nearestBlocker:'EDGE_NOT_POSITIVE'}}
  });
  assert.equal(result.nearestBlocker.prematch.stage,'valuePassed');
  assert.equal(result.candidateBlockerCounts.prematch.valuePassed,1);
});

test('LIVE Bet365 identity count keeps using matched fixtures rather than analyzed fixtures', () => {
  const result=buildPickStatusObservability({
    pickLanes:{
      live:{
        attempted:true,
        fixturesReceived:9,
        eventsAnalyzed:9,
        bet365MatchedFixtures:4,
        nearestBlocker:'BET365_LIVE_EVENT_NOT_FOUND'
      }
    }
  });

  assert.equal(result.funnel.live.fixturesReceived,9);
  assert.equal(result.funnel.live.fixturesIdentityMatched,4);
});

test('LIVE with zero fixtures reports NO_LIVE_FIXTURES before downstream quote blockers', () => {
  const result=buildPickStatusObservability({
    pickLanes:{
      live:{
        attempted:true,
        fixturesReceived:0,
        nearestBlocker:'LIVE_MARKET_QUOTES_REQUIRED',
        providerErrors:[]
      }
    }
  });

  assert.equal(result.furthestCandidate.live,null);
  assert.equal(result.cycleBlockers.live[0].code,'NO_LIVE_FIXTURES');
  assert.equal(result.nearestBlocker.live.stage,'fixturesReceived');
  assert.equal(result.nearestBlocker.live.blockerCode,'NO_LIVE_FIXTURES');
});

test('ODDS_API_IO rate limit never marks API_FOOTBALL as rate limited', () => {
  const result=buildPickStatusObservability({
    pickLanes:{
      live:{
        attempted:true,
        fixturesReceived:12,
        bet365QueryTargets:12,
        nearestBlocker:'ODDS_API_IO_RATE_LIMITED',
        providerErrors:[]
      }
    }
  });

  const apiFootball=result.providers.find(row=>row.provider==='API_FOOTBALL');
  const oddsApiIo=result.providers.find(row=>row.provider==='ODDS_API_IO');
  assert.equal(apiFootball.response,'OK');
  assert.equal(apiFootball.rateLimit.limited,false);
  assert.equal(apiFootball.freshDataObtained,true);
  assert.equal(oddsApiIo.response,'RATE_LIMITED');
  assert.equal(oddsApiIo.rateLimit.limited,true);
});

test('API_FOOTBALL provider error still marks only API_FOOTBALL as rate limited', () => {
  const result=buildPickStatusObservability({
    pickLanes:{
      live:{
        attempted:true,
        fixturesReceived:0,
        bet365QueryTargets:0,
        nearestBlocker:'API_FOOTBALL_RATE_LIMITED',
        providerErrors:['API_FOOTBALL_RATE_LIMITED']
      }
    }
  });

  const apiFootball=result.providers.find(row=>row.provider==='API_FOOTBALL');
  const oddsApiIo=result.providers.find(row=>row.provider==='ODDS_API_IO');
  assert.equal(apiFootball.response,'RATE_LIMITED');
  assert.equal(apiFootball.rateLimit.limited,true);
  assert.equal(oddsApiIo.response,'NOT_ATTEMPTED');
  assert.equal(oddsApiIo.rateLimit.limited,false);
});

test('selected PREMATCH The Odds API with returned events is reported OK instead of NOT_ATTEMPTED', () => {
  const result=buildPickStatusObservability({
    scheduler:{selectedProvider:'the-odds-api'},
    pickLanes:{prematch:{attempted:true,eventsReceived:104,providerError:null}}
  });

  const theOddsApi=result.providers.find(row=>row.provider==='THE_ODDS_API');
  assert.equal(theOddsApi.attempted,true);
  assert.equal(theOddsApi.response,'OK');
  assert.equal(theOddsApi.freshDataObtained,true);
});

test('PREMATCH provider remains NOT_ATTEMPTED when the lane was not attempted', () => {
  const result=buildPickStatusObservability({
    pickLanes:{prematch:{attempted:false,eventsReceived:0}}
  });

  const theOddsApi=result.providers.find(row=>row.provider==='THE_ODDS_API');
  assert.equal(theOddsApi.attempted,false);
  assert.equal(theOddsApi.response,'NOT_ATTEMPTED');
  assert.equal(theOddsApi.freshDataObtained,false);
});

test('successful odds-api.io attempt is reported OK after provider access resumes', () => {
  const result=buildPickStatusObservability({
    pickLanes:{
      live:{
        attempted:true,
        fixturesReceived:4,
        bet365QueryTargets:2,
        bet365PayloadFixtures:1,
        nearestBlocker:'LIVE_STATS_MISSING',
        providerErrors:[]
      }
    }
  });

  const oddsApiIo=result.providers.find(row=>row.provider==='ODDS_API_IO');
  assert.equal(oddsApiIo.attempted,true);
  assert.equal(oddsApiIo.response,'OK');
  assert.equal(oddsApiIo.rateLimit.limited,false);
  assert.equal(oddsApiIo.freshDataObtained,true);
});

test('odds-api.io remains NOT_ATTEMPTED when no recovery query was attempted', () => {
  const result=buildPickStatusObservability({
    pickLanes:{
      live:{
        attempted:true,
        fixturesReceived:4,
        bet365QueryTargets:0,
        bet365PayloadFixtures:0,
        nearestBlocker:'BET365_LIVE_EVENT_NOT_FOUND',
        providerErrors:[]
      },
      prematch:{quotedMarkets:0}
    }
  });

  const oddsApiIo=result.providers.find(row=>row.provider==='ODDS_API_IO');
  assert.equal(oddsApiIo.attempted,false);
  assert.equal(oddsApiIo.response,'NOT_ATTEMPTED');
  assert.equal(oddsApiIo.rateLimit.limited,false);
});