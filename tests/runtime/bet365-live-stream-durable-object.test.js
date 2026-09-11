import test from 'node:test';
import assert from 'node:assert/strict';
import { Bet365LiveStreamDurableObject, reconnectDelayMs, RECONNECT_BASE_DELAY_MS, RECONNECT_MAX_DELAY_MS, ALARM_INTERVAL_MS, wakeBet365LiveStreamDurableObject } from '../../src/runtime/bet365-live-stream-durable-object.js';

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

test('reconnectDelayMs backs off exponentially and caps at the max delay', () => {
  assert.equal(reconnectDelayMs(0), RECONNECT_BASE_DELAY_MS);
  assert.equal(reconnectDelayMs(1), RECONNECT_BASE_DELAY_MS * 2);
  assert.equal(reconnectDelayMs(2), RECONNECT_BASE_DELAY_MS * 4);
  assert.equal(reconnectDelayMs(20), RECONNECT_MAX_DELAY_MS);
});

test('ensureConnected opens a real socket to the Bet365 websocket feed and schedules a health-check alarm', async () => {
  const { durableObject, storage, sockets } = makeDO();
  const result = await durableObject.ensureConnected();
  assert.equal(result.connecting, true);
  assert.equal(sockets.length, 1);
  assert.equal(durableObject.connectionState, 'CONNECTING');
  assert.equal(storage.alarmAt !== null, true);
  const status = await storage.get('durable_object:bet365-live-stream:status:v1');
  assert.equal(status.connectionState, 'CONNECTING');
});

test('a second ensureConnected call while already open never opens a duplicate socket', async () => {
  const { durableObject, sockets } = makeDO();
  await durableObject.ensureConnected();
  sockets[0].readyState = 1;
  sockets[0].emit('open');
  const result = await durableObject.ensureConnected();
  assert.equal(result.alreadyOpen, true);
  assert.equal(sockets.length, 1, 'no second socket constructed');
});

test('a real Bet365 market update message is persisted via the shared persistStreamMessage path and counted', async () => {
  const persisted = [];
  const persistMessage = async (env, msg) => { persisted.push(msg); return { ok: true }; };
  const { durableObject, sockets } = makeDO({ persistMessage });
  await durableObject.ensureConnected();
  sockets[0].readyState = 1;
  sockets[0].emit('open');
  const message = { type: 'updated', bookie: 'Bet365', id: 'evt-1', seq: 42, markets: [{ name: 'Match Winner' }] };
  sockets[0].emit('message', { data: JSON.stringify(message) });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(durableObject.messages, 1);
  assert.equal(durableObject.bet365Messages, 1);
  assert.equal(durableObject.lastSeq, 42);
  assert.equal(persisted.length, 1);
  assert.deepEqual(persisted[0], message);
});

test('a non-Bet365 message is counted but never persisted', async () => {
  const persisted = [];
  const persistMessage = async (env, msg) => { persisted.push(msg); return { ok: true }; };
  const { durableObject, sockets } = makeDO({ persistMessage });
  await durableObject.ensureConnected();
  sockets[0].readyState = 1;
  sockets[0].emit('open');
  sockets[0].emit('message', { data: JSON.stringify({ type: 'updated', bookie: 'Unibet', id: 'evt-2', markets: [] }) });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(durableObject.messages, 1);
  assert.equal(durableObject.bet365Messages, 0);
  assert.equal(persisted.length, 0, 'a non-Bet365 quote must never reach persistence');
});

test('a welcome/informational message never gets persisted as if it were a real market update', async () => {
  const persisted = [];
  const persistMessage = async (env, msg) => { persisted.push(msg); return { ok: true }; };
  const { durableObject, sockets } = makeDO({ persistMessage });
  await durableObject.ensureConnected();
  sockets[0].readyState = 1;
  sockets[0].emit('open');
  sockets[0].emit('message', { data: JSON.stringify({ type: 'welcome', bookmakers: ['Bet365'] }) });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(persisted.length, 0);
});

test('a socket close schedules a reconnect with backoff instead of leaving the stream dead', async () => {
  const { durableObject, storage, sockets } = makeDO();
  await durableObject.ensureConnected();
  sockets[0].readyState = 1;
  sockets[0].emit('open');
  sockets[0].emit('close', { code: 1006 });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(durableObject.connectionState, 'CLOSED');
  assert.equal(durableObject.reconnectAttempts, 1);
  assert.equal(storage.alarmAt !== null, true);
});

test('a known upstream odds-api.io rate limit is respected instead of hammering the provider', async () => {
  const cooldown = { resetAt: '2026-09-12T00:00:00.000Z', remainingMs: 60000 };
  const knownUpstreamRateLimit = async () => cooldown;
  const { durableObject, storage, sockets } = makeDO({ knownUpstreamRateLimit });
  const result = await durableObject.ensureConnected();
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'KNOWN_UPSTREAM_RATE_LIMIT');
  assert.equal(sockets.length, 0, 'must never even attempt a connection during a known cooldown');
  assert.equal(durableObject.connectionState, 'RATE_LIMIT_COOLDOWN');
  assert.ok(storage.alarmAt >= Date.now() + ALARM_INTERVAL_MS - 5000);
});

test('the /status route reports the real current connection state without opening a new socket', async () => {
  const { durableObject, sockets } = makeDO();
  const response = await durableObject.fetch(new Request('https://durable-object.test/status'));
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(sockets.length, 0, 'a status read must never itself open a connection');
});

test('the /start route triggers a connection attempt and /stop cleanly closes it', async () => {
  const { durableObject, sockets } = makeDO();
  await durableObject.fetch(new Request('https://durable-object.test/start'));
  assert.equal(sockets.length, 1);
  sockets[0].readyState = 1;
  const stopResponse = await durableObject.fetch(new Request('https://durable-object.test/stop'));
  assert.equal(stopResponse.status, 200);
  assert.equal(sockets[0].closeCalls.length, 1);
  assert.equal(durableObject.connectionState, 'STOPPED');
});

test('alarm() re-attempts a connection, the same mechanism Cloudflare uses to wake a hibernated Durable Object', async () => {
  const { durableObject, sockets } = makeDO();
  await durableObject.alarm();
  assert.equal(sockets.length, 1);
});

test('wakeBet365LiveStreamDurableObject reports honestly when the binding is not configured yet', async () => {
  const result = await wakeBet365LiveStreamDurableObject({});
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'BET365_LIVE_STREAM_BINDING_MISSING');
});

test('wakeBet365LiveStreamDurableObject calls /start on the singleton stub and returns its status', async () => {
  const calls = [];
  const stub = { fetch: async url => { calls.push(String(url)); return { json: async () => ({ ok: true, status: { connectionState: 'OPEN' } }) }; } };
  const namespace = { idFromName: name => ({ name }), get: id => { assert.equal(id.name, 'singleton'); return stub; } };
  const result = await wakeBet365LiveStreamDurableObject({ BET365_LIVE_STREAM: namespace });
  assert.equal(result.ok, true);
  assert.equal(result.status.connectionState, 'OPEN');
  assert.equal(calls.length, 1);
  assert.match(calls[0], /\/start$/);
});
