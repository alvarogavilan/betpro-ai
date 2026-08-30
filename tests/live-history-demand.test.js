import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLiveHistoryDemand, persistLiveHistoryDemand, LIVE_HISTORY_DEMAND_KEY } from '../src/knowledge/live-history-demand.js';

test('deep live league gets the same maximum priority and a three-season target', () => {
  const snapshot = buildLiveHistoryDemand([
    { fixtureId:501, competitionId:999, competition:'5. deild', country:'Iceland', season:2026 }
  ],null,{ nowMs:Date.UTC(2026,7,30,12,0,0) });

  assert.equal(snapshot.demands.length,1);
  assert.deepEqual(snapshot.demands[0].seasons,[2026,2025,2024]);
  assert.equal(snapshot.demands[0].priority.score,1000);
  assert.equal(snapshot.demands[0].priority.leagueTierAgnostic,true);
  assert.equal(snapshot.demands[0].status,'QUEUED');
  assert.equal(snapshot.policy.hotPathProviderCalls,0);
});

test('missing season is never fabricated', () => {
  const snapshot = buildLiveHistoryDemand([
    { fixtureId:502, competitionId:1000, competition:'Remote Division' }
  ]);

  assert.deepEqual(snapshot.demands[0].seasons,[]);
  assert.equal(snapshot.demands[0].currentSeason,null);
  assert.equal(snapshot.demands[0].status,'METADATA_REQUIRED');
});

test('repeated live fixtures deduplicate by competition and preserve fixture evidence', () => {
  const first = buildLiveHistoryDemand([
    { fixtureId:1, competitionId:55, competition:'League', season:2026 }
  ],null,{ nowMs:1_800_000_000_000 });
  const second = buildLiveHistoryDemand([
    { fixtureId:2, competitionId:55, competition:'League', season:2026 }
  ],first,{ nowMs:1_800_000_001_000 });

  assert.equal(second.demands.length,1);
  assert.deepEqual(second.demands[0].fixtureRefs,[2,1]);
  assert.equal(second.demands[0].firstSeenAt,first.demands[0].firstSeenAt);
});

test('persistence writes only local KV and executes zero provider calls', async () => {
  const state = new Map();
  const env = { LIVE_KV:{
    async get(key){ return state.get(key) || null; },
    async put(key,value){ state.set(key,value); }
  } };

  const result = await persistLiveHistoryDemand([
    { fixtureId:7, competitionId:77, competition:'5. deild', country:'Iceland', season:2026 }
  ],env,{ nowMs:1_800_000_000_000 });

  assert.equal(result.persisted,true);
  assert.equal(result.providerCallsExecuted,0);
  assert.ok(state.has(LIVE_HISTORY_DEMAND_KEY));
});
