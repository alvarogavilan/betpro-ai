// Local, Cloudflare-independent test suite for the standalone server
// (FASE 10 of the Cloudflare-exit migration). Run with `npm test` or
// `node --test test/standalone/standalone-server.test.js`.
//
// Each test spawns a real `node src/standalone/server.js` child process
// (no mocks) on its own port and SQLite file, talks to it over real HTTP,
// and kills it afterwards. Deliberately does NOT set any CF_*/wrangler
// environment variable, and does not require network access to Cloudflare
// or to real sports-data providers - this is the local evidence the
// migration explicitly requires.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const ADMIN_TOKEN = 'test-admin-token-fixture';

async function startServer({ port, dbPath, maxWritesPerCycle } = {}) {
  const resolvedDbPath = dbPath || path.join(os.tmpdir(), `betpro-standalone-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
  const child = spawn(
    process.execPath,
    ['src/standalone/server.js'],
    {
      cwd: REPO_ROOT,
      env: {
        // Deliberately minimal - proves Cloudflare/Wrangler config is not
        // required for this process to start and serve traffic.
        PATH: process.env.PATH,
        BETPRO_ADMIN_TOKEN: ADMIN_TOKEN,
        BETPRO_STANDALONE_PORT: String(port),
        BETPRO_STANDALONE_HOST: '127.0.0.1',
        BETPRO_SQLITE_PATH: resolvedDbPath,
        ...(maxWritesPerCycle ? { BETPRO_MAX_WRITES_PER_CYCLE: String(maxWritesPerCycle) } : {}),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });

  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10000;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.status === 200) {
        return { child, base, dbPath: resolvedDbPath, getLogs: () => ({ stdout, stderr }) };
      }
    } catch (err) {
      lastErr = err;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill('SIGKILL');
  throw new Error(`server on port ${port} never became healthy: ${lastErr}\nstdout:\n${stdout}\nstderr:\n${stderr}`);
}

async function stopServer(handle) {
  if (!handle) return;
  handle.child.kill('SIGTERM');
  await Promise.race([once(handle.child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
  if (!handle.child.killed) handle.child.kill('SIGKILL');
  try { fs.rmSync(handle.dbPath, { force: true }); fs.rmSync(`${handle.dbPath}-wal`, { force: true }); fs.rmSync(`${handle.dbPath}-shm`, { force: true }); } catch { /* best effort cleanup */ }
}

test('GET /health returns 200 without any Cloudflare/Wrangler configuration', async () => {
  const server = await startServer({ port: 18787 });
  try {
    assert.equal(process.env.CLOUDFLARE_API_TOKEN, undefined, 'no CF token was set for this test process');
    const res = await fetch(`${server.base}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.cloudflareRequired, false);
  } finally {
    await stopServer(server);
  }
});

test('GET /ready returns 200 when admin token and storage are configured', async () => {
  const server = await startServer({ port: 18788 });
  try {
    const res = await fetch(`${server.base}/ready`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.checks.adminTokenConfigured, true);
    assert.equal(body.checks.sqliteReadable, true);
  } finally {
    await stopServer(server);
  }
});

test('GET /ready does not write a row to the database (read-only probe)', async () => {
  const server = await startServer({ port: 18794 });
  try {
    const { SqliteKVNamespace } = await import('../../src/storage/sqlite-kv-namespace.js');
    const before = new SqliteKVNamespace(server.dbPath);
    const sizeBefore = before.size();
    before.close();

    await fetch(`${server.base}/ready`);
    await fetch(`${server.base}/ready`);
    await fetch(`${server.base}/ready`);

    const after = new SqliteKVNamespace(server.dbPath);
    const sizeAfter = after.size();
    after.close();

    assert.equal(sizeAfter, sizeBefore, 'three /ready calls must not add any row to the database');
  } finally {
    await stopServer(server);
  }
});

test('POST /api/admin/picks/scan-now without a token is rejected with 401', async () => {
  const server = await startServer({ port: 18789 });
  try {
    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ confirmRemote: true }),
    });
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.ok, false);
  } finally {
    await stopServer(server);
  }
});

test('POST /api/admin/picks/scan-now with a token but without confirmRemote is rejected with 409', async () => {
  const server = await startServer({ port: 18790 });
  try {
    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.error, 'confirm_remote_required');
  } finally {
    await stopServer(server);
  }
});

test('a scan already recorded as in-flight blocks a new scan-now call (409 scan_lock_held)', async () => {
  const server = await startServer({ port: 18791 });
  try {
    const { SqliteKVNamespace } = await import('../../src/storage/sqlite-kv-namespace.js');
    const store = new SqliteKVNamespace(server.dbPath);
    const now = Date.now();
    await store.put('betpro:standalone:scan-lock:v1', JSON.stringify({
      holderId: 'simulated-other-process',
      acquiredAt: new Date(now).toISOString(),
      acquiredAtMs: now,
      expiresAt: new Date(now + 60000).toISOString(),
      expiresAtMs: now + 60000,
    }));
    store.close();

    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ confirmRemote: true }),
    });
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.equal(body.error, 'scan_lock_held');
    assert.equal(body.heldBy, 'simulated-other-process');
  } finally {
    await stopServer(server);
  }
});

test('two truly concurrent acquire() calls in the same process resolve to exactly one winner (no race)', async () => {
  const { SqliteKVNamespace } = await import('../../src/storage/sqlite-kv-namespace.js');
  const { ScanLock, ScanLockHeldError } = await import('../../src/standalone/scan-lock.js');
  const store = new SqliteKVNamespace(':memory:');
  const lock = new ScanLock(store, { lockTtlSeconds: 60 });

  const [r1, r2] = await Promise.allSettled([lock.acquire('racer-1'), lock.acquire('racer-2')]);
  const fulfilledCount = [r1, r2].filter((r) => r.status === 'fulfilled').length;
  const rejectedWithLockHeld = [r1, r2].some((r) => r.status === 'rejected' && r.reason instanceof ScanLockHeldError);

  assert.equal(fulfilledCount, 1, 'exactly one of the two same-tick acquire() calls should win');
  assert.equal(rejectedWithLockHeld, true, 'the loser should be rejected with ScanLockHeldError');
});

test('a scan cycle that exceeds the write budget fails closed with 503 write_budget_exceeded', async () => {
  const server = await startServer({ port: 18792, maxWritesPerCycle: 1 });
  try {
    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ confirmRemote: true }),
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.error, 'write_budget_exceeded');
    assert.equal(body.code, 'WRITE_BUDGET_EXCEEDED');
  } finally {
    await stopServer(server);
  }
});

test('the global kill switch fails closed on scan-now with 503 before any work happens', async () => {
  const dbPath = path.join(os.tmpdir(), `betpro-standalone-killswitch-${Date.now()}.sqlite`);
  const child = spawn(process.execPath, ['src/standalone/server.js'], {
    cwd: REPO_ROOT,
    env: {
      PATH: process.env.PATH,
      BETPRO_ADMIN_TOKEN: ADMIN_TOKEN,
      BETPRO_STANDALONE_PORT: '18793',
      BETPRO_STANDALONE_HOST: '127.0.0.1',
      BETPRO_SQLITE_PATH: dbPath,
      BETPRO_GLOBAL_KILL_SWITCH: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = 'http://127.0.0.1:18793';
  try {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${base}/health`);
        if (res.status === 200) break;
      } catch { /* keep polling */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const res = await fetch(`${base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ confirmRemote: true }),
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.error, 'global_kill_switch_engaged');
  } finally {
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    try { fs.rmSync(dbPath, { force: true }); } catch { /* best effort */ }
  }
});
