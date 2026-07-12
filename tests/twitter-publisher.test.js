import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

class MemoryKV {
  constructor(){ this.store = new Map(); }
  async get(key){ return this.store.get(key) ?? null; }
  async put(key, value){ this.store.set(key, String(value)); }
  async list({ prefix = '' } = {}){ return { keys: [...this.store.keys()].filter((name)=>name.startsWith(prefix)).map((name)=>({ name })) }; }
}

function env(extra = {}){
  return { LIVE_KV: new MemoryKV(), BETPRO_ADMIN_TOKEN: 'test', ...extra };
}

async function body(response){ return response.json(); }

function req(path, init = {}){
  return new Request(`https://betpro.test${path}`, init);
}

test('preview is safe and dry-run by default', async () => {
  const res = await worker.fetch(req('/api/twitter/publish-preview'), env(), {});
  assert.equal(res.status, 200);
  const data = await body(res);
  assert.equal(data.ok, true);
  assert.equal(data.dryRun, true);
  assert.equal(data.autopublish, false);
  assert.equal(data.withinLimit, true);
  assert.equal(data.chars <= 280, true);
  assert.equal(typeof data.fingerprint, 'string');
  assert.equal(typeof data.text, 'string');
});

test('real publishing is blocked without explicit confirmation', async () => {
  const res = await worker.fetch(req('/api/twitter/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer test' },
    body: JSON.stringify({ dryRun: false, action: 'publish' })
  }), env({ BETPRO_X_PUBLISH_ENABLED: 'true', X_OAUTH2_BEARER_TOKEN: 'test' }), {});
  assert.equal(res.status, 403);
  const data = await body(res);
  assert.equal(data.published, false);
  assert.equal(data.error, 'publish_blocked');
  assert.equal(data.blockers.includes('explicit_confirmation_required'), true);
});

test('deduplicates a confirmed real publish by fingerprint', async () => {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.equal(String(url), 'https://api.twitter.com/2/tweets');
    return new Response(JSON.stringify({ data: { id: 'tweet-1' } }), { status: 201, headers: { 'content-type': 'application/json' } });
  };
  try {
    const sharedEnv = env({ BETPRO_X_PUBLISH_ENABLED: 'true', X_OAUTH2_BEARER_TOKEN: 'test' });
    const init = {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer test' },
      body: JSON.stringify({ dryRun: false, action: 'publish', confirm: 'BETPRO_PUBLISH_X' })
    };
    const first = await body(await worker.fetch(req('/api/twitter/publish', init), sharedEnv, {}));
    assert.equal(first.published, true);
    const second = await worker.fetch(req('/api/twitter/publish', init), sharedEnv, {});
    assert.equal(second.status, 409);
    const duplicate = await body(second);
    assert.equal(duplicate.error, 'duplicate');
    assert.equal(duplicate.duplicate, true);
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('composed X text respects the 280-character unicode limit', async () => {
  const data = await body(await worker.fetch(req('/api/twitter/publish-preview'), env(), {}));
  assert.equal(Array.from(data.text).length, data.chars);
  assert.equal(data.chars <= 280, true);
});

test('publish attempts write auditable records', async () => {
  const sharedEnv = env();
  const res = await worker.fetch(req('/api/twitter/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({})
  }), sharedEnv, {});
  assert.equal(res.status, 200);
  const last = JSON.parse(await sharedEnv.LIVE_KV.get('x:publish:last-audit'));
  assert.equal(last.type, 'dry_run');
  assert.equal(typeof last.fingerprint, 'string');
  const auditKeys = (await sharedEnv.LIVE_KV.list({ prefix: 'x:publish:audit:' })).keys;
  assert.equal(auditKeys.length >= 2, true);
});
