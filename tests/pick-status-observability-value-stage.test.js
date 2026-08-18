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
