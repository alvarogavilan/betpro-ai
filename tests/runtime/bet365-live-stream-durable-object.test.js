import test from 'node:test';
import assert from 'node:assert/strict';
import { Bet365LiveStreamDurableObject, reconnectDelayMs, RECONNECT_BASE_DELAY_MS, RECONNECT_MAX_DELAY_MS } from '../../src/runtime/bet365-live-stream-durable-object.js';

// P0 2026-09-17 (real CEO emergency: Cloudflare billed $27,411.91 for Aug 17 - Sep 16, 2026,
// $27,229.00 of it "Durable Objects Storage Rows Written"). Root cause: persistStatus() called
// this.state.storage.put() unconditionally on every single websocket message this always-on
// connection ever received. FAIL_CLOSED_COST_EMERGENCY in the source file now hard-stops every
// connection, write and alarm reschedule. These tests verify that fail-closed reality, replacing
// the previous tests that verified the (currently disabled) connect/reconnect/persist design --
// see git history for those if this is ever safely re-enabled after a real fix (throttling/
// batching persistStatus() instead of calling it per-message) is designed and reviewed.

class FakeSocket {
  constructor() { this.listeners = new Map(); this.readyState = 0; this.closeCalls = []; }
  addEventListener(type, handler) { if (!this.listeners.has(type)) this.listeners.set(type, []); this.listeners.get(type).push(handler); }
  emit(type, event = {}) { for (const handler of this.listeners.get(type) || []) handler(event); }
  close(code, reason) { this.closeCalls.push({ code, reason }); this.readyState = 3; }
}

class FakeStorage {
  constructor() { this.map = new Map(); this.alarmAt = null; }
  async get(key) { return this.map.get(key) ?? null; }
  async put(key, value) { this.map.set(key, value); }
  async setAlarm(at) { this.alarmAt = at; }
  async getAlarm() { return this.alarmAt; }
}

class MemoryKV { constructor() { this.map = new Map(); } async get(key) { return this.map.get(key) ?? null; } async put(key, value) { this.map.set(key, value); } }

function makeDO(overrides = {}) {
  const storage = new FakeStorage();
  const state = { storage };
  const env = { BETPRO_ODDS_API_IO_KEY: 'real-production-key', LIVE_KV: new MemoryKV() };
  const sockets = [];
  const createSocket = () => { const socket = new FakeSocket(); sockets.push(socket); return socket; };
  const persistMessage = overrides.persistMessage || (async () => ({ ok: true }));
  const durableObject = new Bet365LiveStreamDurableObject(state, env, { createSocket, persistMessage, ...overrides });
  return { durableObject, storage, env, sockets };
}

test('reconnectDelayMs backs off exponentially and caps at the max delay (pure function, unaffected by the fail-closed gate)', () => {
  assert.equal(reconnectDelayMs(0), RECONNECT_BASE_DELAY_MS);
  assert.equal(reconnectDelayMs(1), RECONNECT_BASE_DELAY_MS * 2);
  assert.equal(reconnectDelayMs(2), RECONNECT_BASE_DELAY_MS * 4);
  assert.equal(reconnectDelayMs(20), RECONNECT_MAX_DELAY_MS);
});

test('ensureConnected never opens a socket, never writes storage, never schedules an alarm', async () => {
  const { durableObject, storage, sockets } = makeDO();
  const result = await durableObject.ensureConnected();
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'FAIL_CLOSED_COST_EMERGENCY');
  assert.equal(sockets.length, 0, 'must never construct a socket while the cost emergency gate is on');
  assert.equal(durableObject.connectionState, 'FAIL_CLOSED_COST_EMERGENCY');
  assert.equal(storage.alarmAt, null, 'must never schedule a future alarm, which would perpetuate the loop');
  assert.equal(storage.map.size, 0, 'must never write to Durable Object storage');
});

test('a known upstream rate-limit cooldown path also stays fully inert under the cost emergency gate', async () => {
  const cooldown = { resetAt: '2026-09-12T00:00:00.000Z', remainingMs: 60000 };
  const knownUpstreamRateLimit = async () => cooldown;
  const { durableObject, storage, sockets } = makeDO({ knownUpstreamRateLimit });
  const result = await durableObject.ensureConnected();
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'FAIL_CLOSED_COST_EMERGENCY');
  assert.equal(sockets.length, 0);
  assert.equal(storage.alarmAt, null);
});

test('alarm() disconnects any existing socket and never re-attempts a connection', async () => {
  const { durableObject, storage, sockets } = makeDO();
  const socket = new FakeSocket();
  socket.readyState = 1;
  durableObject.socket = socket;
  await durableObject.alarm();
  assert.equal(socket.closeCalls.length, 1, 'any existing connection must be actively closed, not left running');
  assert.equal(durableObject.socket, null);
  assert.equal(sockets.length, 0, 'must never construct a new socket');
  assert.equal(storage.alarmAt, null, 'must never reschedule itself, which is exactly what perpetuated the cost');
});

test('persistStatus computes the real in-memory status but never writes it to Durable Object storage or KV', async () => {
  const { durableObject, storage, env } = makeDO();
  durableObject.connectionState = 'SOME_STATE';
  const status = await durableObject.persistStatus();
  assert.equal(status.mode, 'FAIL_CLOSED_COST_EMERGENCY');
  assert.equal(status.connectionState, 'SOME_STATE');
  assert.equal(storage.map.size, 0, 'must never write to Durable Object storage');
  assert.equal(env.LIVE_KV.map.size, 0, 'must never write to KV either');
});

test('a stray message on an already-open socket from before the fail-closed deploy never persists or writes status', async () => {
  const persisted = [];
  const persistMessage = async (env, msg) => { persisted.push(msg); return { ok: true }; };
  const { durableObject, storage } = makeDO({ persistMessage });
  const socket = new FakeSocket();
  durableObject.wireSocket(socket);
  socket.readyState = 1;
  socket.emit('message', { data: JSON.stringify({ type: 'updated', bookie: 'Bet365', id: 'evt-1', seq: 42, markets: [{ name: 'Match Winner' }] }) });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(persisted.length, 0, 'even a real Bet365 market update must never be persisted while the cost emergency gate is on');
  assert.equal(storage.map.size, 0);
});

test('the /status route reports the real current connection state without opening a new socket', async () => {
  const { durableObject, sockets } = makeDO();
  const response = await durableObject.fetch(new Request('https://durable-object.test/status'));
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(sockets.length, 0, 'a status read must never itself open a connection');
});

test('the /start route no longer opens a connection while the cost emergency gate is on', async () => {
  const { durableObject, sockets, storage } = makeDO();
  await durableObject.fetch(new Request('https://durable-object.test/start'));
  assert.equal(sockets.length, 0);
  assert.equal(storage.alarmAt, null);
});

test('the /stop route still cleanly closes any existing socket and never writes storage', async () => {
  const { durableObject, storage } = makeDO();
  const socket = new FakeSocket();
  socket.readyState = 1;
  durableObject.socket = socket;
  const stopResponse = await durableObject.fetch(new Request('https://durable-object.test/stop'));
  assert.equal(stopResponse.status, 200);
  assert.equal(socket.closeCalls.length, 1);
  assert.equal(durableObject.connectionState, 'STOPPED');
  assert.equal(storage.map.size, 0);
});
