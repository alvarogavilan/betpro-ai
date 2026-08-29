import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVideoResearchWorkQueue,
  canPromoteVideoFinding,
  classifyVideoResearchSource
} from '../../src/intelligence/video-intelligence-department.js';

test('prioritizes provider/rate-limit research at P0 when LIVE payload is blocked', () => {
  const queue = buildVideoResearchWorkQueue({
    currentLiveBlocker: 'ODDS_API_IO_RATE_LIMITED',
    sources: [
      { videoId: 'a', url: 'https://youtube.test/a', title: 'API rate limit caching and backoff', topics: ['provider', 'cache'] },
      { videoId: 'b', url: 'https://youtube.test/b', title: 'Expected goals and shots in live football', topics: ['xg', 'shots'] },
      { videoId: 'c', url: 'https://youtube.test/c', title: 'X growth for sports analytics', topics: ['growth'] }
    ]
  });

  assert.equal(queue.currentLiveStage, 'BET365_PAYLOAD');
  assert.equal(queue.counts.p0, 1);
  assert.equal(queue.tasks[0].videoId, 'a');
  assert.equal(queue.tasks[0].priority, 'P0');
  assert.equal(queue.tasks[1].priority, 'P1');
  assert.equal(queue.tasks[2].priority, 'P2');
});

test('deduplicates videos and rejects magic winning systems at triage', () => {
  const source = { videoId: 'magic', url: 'https://youtube.test/magic', title: '100% winning sure bet guaranteed profit' };
  const queue = buildVideoResearchWorkQueue({ sources: [source, source] });
  assert.equal(queue.counts.unique, 1);
  assert.equal(queue.counts.rejected, 1);
  assert.equal(queue.tasks[0].state, 'REJECTED');
  assert.equal(queue.tasks[0].productionEligible, false);
});

test('maps live-statistics material without treating a video as production authority', () => {
  const result = classifyVideoResearchSource({
    videoId: 'stats',
    url: 'https://youtube.test/stats',
    title: 'Live football xG, shots on target, red cards and substitutions'
  });
  assert.equal(result.stage, 'LIVE_STATISTICS');
  assert.equal(result.canChangeProductionDirectly, false);
  assert.equal(result.admissibleForDiscovery, true);
});

test('promotion fails closed until corroboration and frozen OOS validation pass', () => {
  const blocked = canPromoteVideoFinding({ state: 'SUMMARISED' });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.blockers.includes('VALIDATED_OOS_REQUIRED'));
  assert.ok(blocked.blockers.includes('INDEPENDENT_CORROBORATION_REQUIRED'));

  const allowed = canPromoteVideoFinding({
    state: 'VALIDATED_OOS',
    independentCorroboration: true,
    frozenOutOfSampleValidated: true,
    hardPickGatesUnchanged: true,
    automaticBetting: false
  });
  assert.deepEqual(allowed, { ok: true, nextState: 'PRODUCTION_CANDIDATE', blockers: [] });
});

test('logical workforce is explicitly virtual and can shard to large work queues', () => {
  const queue = buildVideoResearchWorkQueue({ sources: [], maxLogicalTasks: 1_000_000 });
  assert.equal(queue.logicalWorkforce.literalEmployeesClaimed, false);
  assert.equal(queue.logicalWorkforce.horizontallyShardable, true);
  assert.equal(queue.logicalWorkforce.maxLogicalTasks, 1_000_000);
});
