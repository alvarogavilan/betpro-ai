import test from 'node:test';
import assert from 'node:assert/strict';
import { xPublishIdempotencyKey, readXPublicationLock, writeXPublicationLock } from '../../src/marketing/x-publish-idempotency.js';

function kv() {
  const store = new Map();
  return { store, async get(key) { return store.get(key) ?? null; }, async put(key, value) { store.set(key, String(value)); } };
}

test('xPublishIdempotencyKey is a stable, safe key derived from the real recordId', () => {
  assert.equal(xPublishIdempotencyKey('shadow-abc-123'), 'betpro:x:published:v1:shadow-abc-123');
  assert.match(xPublishIdempotencyKey('Weird ID!!'), /^betpro:x:published:v1:[a-z0-9:_-]+$/);
});

test('readXPublicationLock returns null when no path has published this recordId yet -- never fabricates a false lock', async () => {
  const env = { LIVE_KV: kv() };
  assert.equal(await readXPublicationLock(env, 'never-published'), null);
});

test('a lock written by one path is visible to a read from any other path for the same real recordId', async () => {
  const env = { LIVE_KV: kv() };
  const written = await writeXPublicationLock(env, 'shared-record-1', { postId: '999', source: 'live_direct_publication' });
  assert.equal(written, true);
  const read = await readXPublicationLock(env, 'shared-record-1');
  assert.equal(read.postId, '999');
  assert.equal(read.source, 'live_direct_publication');
  assert.equal(read.recordId, 'shared-record-1');
});

test('gracefully returns null/false when LIVE_KV is unavailable -- never throws and never blocks a real publish attempt', async () => {
  assert.equal(await readXPublicationLock({}, 'x'), null);
  assert.equal(await writeXPublicationLock({}, 'x', {}), false);
});
