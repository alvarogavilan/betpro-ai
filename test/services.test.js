import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker.js';
import { appendList, getList, putList, todayKey } from '../src/services/memory-service.js';
import { buildFounderRequest, createFounderRequest, nextFounderId, updateFounderStatus } from '../src/services/revenue-service.js';

function kv(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) { store.set(key, value); }
  };
}

function env(initial = {}) {
  const memory = kv(initial);
  return { BETPRO_MEMORY: memory, LIVE_KV: memory };
}

function form(entries) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

test('MemoryService preserves list storage semantics and event keys', async () => {
  const e = env();
  assert.equal(todayKey('events', new Date('2026-07-12T10:00:00.000Z')), 'events:2026-07-12');
  assert.deepEqual(await getList(e, 'missing'), []);
  assert.equal(await putList(e, 'items', [{ id: 1 }]), true);
  assert.deepEqual(await getList(e, 'items'), [{ id: 1 }]);
  assert.equal(await appendList(e, 'items', { id: 2 }), 2);
  assert.deepEqual(await getList(e, 'items'), [{ id: 2 }, { id: 1 }]);
});

test('RevenueService builds founder requests with legacy payload shape', () => {
  const now = new Date('2026-07-12T12:34:56.000Z');
  const item = buildFounderRequest(form({ name: ' Álvaro ', contact: ' tg ', source: 'x' }), [], now);
  assert.deepEqual(item, {
    id: 'FOUNDER-000001',
    name: 'Álvaro',
    contact: 'tg',
    plan: 'founder_monthly',
    paymentMethod: 'bizum',
    source: 'x',
    note: '',
    status: 'pending_payment',
    createdAt: '2026-07-12T12:34:56.000Z',
    updatedAt: '2026-07-12T12:34:56.000Z',
    events: [{ type: 'request.created', at: '2026-07-12T12:34:56.000Z' }]
  });
  assert.equal(nextFounderId([{}, {}]), 'FOUNDER-000003');
});

test('RevenueService creates and updates founder requests in KV', async () => {
  const e = env();
  const now = new Date('2026-07-12T12:34:56.000Z');
  const created = await createFounderRequest(e, form({ name: 'A', contact: 'B', paymentMethod: 'paypal' }), now);
  assert.equal(created.id, 'FOUNDER-000001');
  assert.equal(created.paymentMethod, 'paypal');
  const updated = await updateFounderStatus(e, form({ id: created.id, status: 'active' }), now);
  assert.equal(updated.found, true);
  assert.equal(updated.request.status, 'active');
  assert.equal(updated.request.events.at(-1).type, 'status.active');
});

test('characterization: revenue request route keeps 303 redirect and persisted payload', async () => {
  const e = env();
  const body = new URLSearchParams({ name: 'Ada', contact: '@ada', plan: 'founder_monthly', paymentMethod: 'bizum', source: 'direct', note: 'hi' });
  const response = await worker.fetch(new Request('https://example.com/api/revenue/request', { method: 'POST', body }), e, {});
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), 'https://example.com/success?id=FOUNDER-000001');
  const saved = JSON.parse(await e.BETPRO_MEMORY.get('revenue:founder_requests'));
  assert.equal(saved[0].name, 'Ada');
  assert.equal(saved[0].status, 'pending_payment');
});

test('characterization: admin revenue update keeps 404 json and 303 redirect behavior', async () => {
  const e = env({ 'revenue:founder_requests': JSON.stringify([{ id: 'FOUNDER-000001', events: [] }]) });
  const missing = await worker.fetch(new Request('https://example.com/api/admin/revenue/update', { method: 'POST', body: new URLSearchParams({ id: 'x', status: 'active' }) }), e, {});
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { ok: false, error: 'not_found' });

  const ok = await worker.fetch(new Request('https://example.com/api/admin/revenue/update', { method: 'POST', body: new URLSearchParams({ id: 'FOUNDER-000001', status: 'active' }) }), e, {});
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('location'), 'https://example.com/admin/revenue');
  const saved = JSON.parse(await e.BETPRO_MEMORY.get('revenue:founder_requests'));
  assert.equal(saved[0].status, 'active');
});
