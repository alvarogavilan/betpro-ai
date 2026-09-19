// P0-12 hardening evidence: simulates a real process crash (SIGKILL, not
// graceful shutdown) while the scan lock is held, restarts the standalone
// server against the SAME SQLite file, and proves:
//   1. before the lock's TTL expires, a new scan is still blocked
//      (the crash did not silently drop the persisted lock),
//   2. after the TTL expires, a new scan is recoverable (the crash did NOT
//      wedge scanning shut forever),
//   3. data written before the crash is intact after the restart.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { SqliteKVNamespace } from '../../src/storage/sqlite-kv-namespace.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const ADMIN_TOKEN = 'crash-restart-test-token';

function startServer({ port, dbPath, extraEnv = {} }) {
  return spawn(process.execPath, ['src/standalone/server.js'], {
    cwd: REPO_ROOT,
    env: {
      PATH: process.env.PATH,
      BETPRO_ADMIN_TOKEN: ADMIN_TOKEN,
      BETPRO_STANDALONE_PORT: String(port),
      BETPRO_STANDALONE_HOST: '127.0.0.1',
      BETPRO_SQLITE_PATH: dbPath,
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitHealthy(port, timeoutMs = 10000) {
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.status === 200) return true;
    } catch { /* keep polling */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

test('crash while lock held: restart before TTL blocks a new scan, restart after TTL recovers, and data survives the crash', async () => {
  const dbPath = path.join(os.tmpdir(), `betpro-crash-restart-${Date.now()}.sqlite`);
  const port = 18797;

  // 1. Start the server and acquire the scan lock with a SHORT TTL by
  // seeding the lock row directly (deterministic - avoids depending on the
  // real pipeline's timing to actually hold the lock long enough).
  let child = startServer({ port, dbPath, extraEnv: { BETPRO_SCAN_LOCK_TTL_SECONDS: '2' } });
  try {
    assert.equal(await waitHealthy(port), true, 'server should start');

    // Write some pre-crash data and acquire the lock (simulating a scan in
    // progress at the moment of the crash).
    const store = new SqliteKVNamespace(dbPath);
    await store.put('betpro:shadow:picks:PRE-CRASH', JSON.stringify({ id: 'PRE-CRASH', ok: true }));
    const now = Date.now();
    await store.put('betpro:standalone:scan-lock:v1', JSON.stringify({
      holderId: 'about-to-crash',
      acquiredAt: new Date(now).toISOString(),
      acquiredAtMs: now,
      expiresAt: new Date(now + 2000).toISOString(),
      expiresAtMs: now + 2000,
    }));
    store.close();

    // 2. Simulate a hard crash - SIGKILL, no graceful shutdown, no
    // release() ever runs.
    child.kill('SIGKILL');
    await once(child, 'exit');

    // 3. Restart the process against the SAME database file.
    child = startServer({ port, dbPath, extraEnv: { BETPRO_SCAN_LOCK_TTL_SECONDS: '2' } });
    assert.equal(await waitHealthy(port), true, 'server should restart and become healthy against the same db file');

    // 4. Before the TTL has elapsed, a new scan must still be blocked -
    // the crash must not have silently dropped the persisted lock.
    const blockedRes = await fetch(`http://127.0.0.1:${port}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ confirmRemote: true }),
    });
    assert.equal(blockedRes.status, 409, 'a scan must be blocked before the crashed lock\'s TTL expires');
    const blockedBody = await blockedRes.json();
    assert.equal(blockedBody.error, 'scan_lock_held');
    assert.equal(blockedBody.heldBy, 'about-to-crash');

    // 5. Data written before the crash must be intact after the restart.
    const verifyStore = new SqliteKVNamespace(dbPath, { readonly: true });
    const survived = await verifyStore.get('betpro:shadow:picks:PRE-CRASH', 'json');
    assert.deepEqual(survived, { id: 'PRE-CRASH', ok: true });
    verifyStore.close();

    // 6. Wait past the TTL, then confirm a new scan is recoverable (not
    // wedged shut forever by the crashed process's abandoned lock).
    await new Promise((resolve) => setTimeout(resolve, 2200));
    const recoveredRes = await fetch(`http://127.0.0.1:${port}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ confirmRemote: true }),
    });
    assert.notEqual(recoveredRes.status, 409, `a scan must be recoverable once the crashed lock's TTL has expired, got ${recoveredRes.status}`);
  } finally {
    child.kill('SIGKILL');
    await Promise.race([once(child, 'exit').catch(() => {}), new Promise((resolve) => setTimeout(resolve, 2000))]);
    for (const p of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
      try { fs.rmSync(p, { force: true }); } catch { /* best effort */ }
    }
  }
});
