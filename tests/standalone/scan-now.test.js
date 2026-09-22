import test from 'node:test';
import assert from 'node:assert/strict';
import { scanNow, buildUrl } from '../../scripts/scan-now.mjs';

function withEnv(overrides, fn) {
  const originals = {};
  for (const key of Object.keys(overrides)) originals[key] = process.env[key];
  Object.assign(process.env, overrides);
  try { return fn(); } finally {
    for (const key of Object.keys(overrides)) {
      if (originals[key] === undefined) delete process.env[key]; else process.env[key] = originals[key];
    }
  }
}

test('buildUrl targets loopback even when BETPRO_STANDALONE_HOST is 0.0.0.0 (a valid bind address, not a valid destination)', () => {
  withEnv({ BETPRO_STANDALONE_HOST: '0.0.0.0', BETPRO_STANDALONE_PORT: '9000' }, () => {
    assert.equal(buildUrl(), 'http://127.0.0.1:9000/api/admin/picks/scan-now');
  });
});

test('buildUrl uses the documented defaults when unset', () => {
  withEnv({ BETPRO_STANDALONE_HOST: '', BETPRO_STANDALONE_PORT: '' }, () => {
    assert.equal(buildUrl(), 'http://127.0.0.1:8787/api/admin/picks/scan-now');
  });
});

test('scanNow refuses to call out at all when BETPRO_ADMIN_TOKEN is unset, and never touches fetch', async () => {
  await withEnv({ BETPRO_ADMIN_TOKEN: '' }, async () => {
    let called = false;
    const result = await scanNow({ fetchImpl: async () => { called = true; return { ok: true, json: async () => ({}) }; } });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'BETPRO_ADMIN_TOKEN_NOT_SET');
    assert.equal(called, false);
  });
});

test('scanNow sends the token only as the x-admin-token header, and returns the server\'s real response body', async () => {
  await withEnv({ BETPRO_ADMIN_TOKEN: 'fake-test-admin-token' }, async () => {
    let capturedHeaders = null, capturedMethod = null;
    const result = await scanNow({
      fetchImpl: async (url, init) => {
        capturedHeaders = init.headers;
        capturedMethod = init.method;
        return { ok: true, status: 200, json: async () => ({ scanned: 12, blockers: {} }) };
      },
    });
    assert.equal(capturedMethod, 'POST');
    assert.equal(capturedHeaders['x-admin-token'], 'fake-test-admin-token');
    assert.equal(result.ok, true);
    assert.deepEqual(result.body, { scanned: 12, blockers: {} });
  });
});

test('scanNow reports TIMEOUT distinctly from a real network error, and never throws', async () => {
  await withEnv({ BETPRO_ADMIN_TOKEN: 'fake-test-admin-token', BETPRO_SCAN_NOW_TIMEOUT_MS: '5' }, async () => {
    const timedOut = await scanNow({
      fetchImpl: (url, init) => new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => { const err = new Error('aborted'); err.name = 'AbortError'; reject(err); });
      }),
    });
    assert.equal(timedOut.ok, false);
    assert.equal(timedOut.error, 'TIMEOUT');
  });

  await withEnv({ BETPRO_ADMIN_TOKEN: 'fake-test-admin-token' }, async () => {
    const networkError = await scanNow({ fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
    assert.equal(networkError.ok, false);
    assert.equal(networkError.error, 'ECONNREFUSED');
  });
});

test('scanNow surfaces a non-2xx response as ok:false with the real status code, not a thrown error', async () => {
  await withEnv({ BETPRO_ADMIN_TOKEN: 'fake-test-admin-token' }, async () => {
    const result = await scanNow({ fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ error: 'unauthorized' }) }) });
    assert.equal(result.ok, false);
    assert.equal(result.status, 401);
    assert.deepEqual(result.body, { error: 'unauthorized' });
  });
});
