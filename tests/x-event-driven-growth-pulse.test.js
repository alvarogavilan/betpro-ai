import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleFollowerGrowthPost } from '../src/marketing/x-growth-engine-v2.js';

function kv() {
  const store = new Map();
  return {
    async get(key) { return store.get(key) ?? null; },
    async put(key, value) { store.set(key, value); }
  };
}

function env() {
  return {
    LIVE_KV: kv(),
    BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED: 'true',
    BETPRO_X_CONSUMER_KEY: 'consumer',
    BETPRO_X_CONSUMER_SECRET: 'secret',
    BETPRO_X_ACCESS_TOKEN: 'token',
    BETPRO_X_ACCESS_TOKEN_SECRET: 'token-secret',
    BETPRO_X_AUTOMATIC_MIN_SPACING_MINUTES: '30'
  };
}

function status({ received = 1, rejected = 1, blocker = 'INSUFFICIENT_BOOKMAKERS' } = {}) {
  return {
    observedAt: '2026-08-03T15:38:00.000Z',
    pickLanes: {
      prematch: { eventsReceived: 0, opportunitiesRejected: 0 },
      live: {
        fixturesReceived: received,
        opportunitiesRejected: rejected,
        opportunitiesAccepted: 0,
        nearestBlocker: blocker
      }
    }
  };
}

function fetchStatus(payload) {
  return async () => ({ ok: true, status: 200, async json() { return payload; } });
}

test('publishes verified pipeline proof on a non-slot minute', async () => {
  const runtime = env();
  const result = await scheduleFollowerGrowthPost(runtime, {
    now: '2026-08-03T15:38:00.000Z',
    fetchImpl: fetchStatus(status())
  });

  assert.equal(result.ok, true);
  assert.equal(result.scheduled, true);
  assert.equal(result.eventDriven, true);
  assert.equal(result.slot, null);
  assert.equal(result.evidenceSource, 'PUBLIC_PICK_STATUS');
});

test('does not queue the same event proof twice', async () => {
  const runtime = env();
  const options = {
    now: '2026-08-03T15:38:00.000Z',
    fetchImpl: fetchStatus(status())
  };

  const first = await scheduleFollowerGrowthPost(runtime, options);
  const second = await scheduleFollowerGrowthPost(runtime, {
    ...options,
    now: '2026-08-03T15:53:00.000Z'
  });

  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  assert.ok(second.blockers.includes('X_DUPLICATE_CONTENT'));
});

test('material pipeline change creates different event content', async () => {
  const runtime = env();
  const first = await scheduleFollowerGrowthPost(runtime, {
    now: '2026-08-03T15:38:00.000Z',
    fetchImpl: fetchStatus(status({ received: 1, rejected: 1 }))
  });
  const second = await scheduleFollowerGrowthPost(runtime, {
    now: '2026-08-03T16:10:00.000Z',
    fetchImpl: fetchStatus(status({ received: 2, rejected: 2 }))
  });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.eventDriven, true);
});
