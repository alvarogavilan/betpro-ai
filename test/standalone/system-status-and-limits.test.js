// FASE K (observability) and FASE L (extra cost/resource circuit
// breakers: MAX_DB_SIZE_MB, MIN_FREE_DISK_MB, MAX_SCAN_DURATION_MS)
// evidence.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const ADMIN_TOKEN = 'system-status-test-token';

async function startServer({ port, extraEnv = {} }) {
  const dbPath = path.join(os.tmpdir(), `betpro-status-${port}-${Date.now()}.sqlite`);
  const child = spawn(process.execPath, ['src/standalone/server.js'], {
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
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.status === 200) return { child, base, dbPath };
    } catch { /* keep polling */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill('SIGKILL');
  throw new Error('server never became healthy');
}

async function stop(server) {
  server.child.kill('SIGTERM');
  await Promise.race([once(server.child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
  for (const p of [server.dbPath, `${server.dbPath}-wal`, `${server.dbPath}-shm`]) {
    try { fs.rmSync(p, { force: true }); } catch { /* best effort */ }
  }
}

test('GET /api/admin/system/status requires the admin token', async () => {
  const server = await startServer({ port: 18830 });
  try {
    const res = await fetch(`${server.base}/api/admin/system/status`);
    assert.equal(res.status, 401);
  } finally {
    await stop(server);
  }
});

test('GET /api/admin/system/status reports db/disk/cost-safety/provider/readiness fields, with NOTHING secret-shaped', async () => {
  const server = await startServer({ port: 18831, extraEnv: { BETPRO_THE_ODDS_API_KEY: 'a-real-looking-secret-value-should-never-appear-12345' } });
  try {
    const res = await fetch(`${server.base}/api/admin/system/status`, { headers: { 'x-admin-token': ADMIN_TOKEN } });
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(typeof body.uptimeSeconds, 'number');
    assert.equal(body.cloudflareRequired, false);
    assert.ok(body.db);
    assert.equal(body.db.schemaVersion, 1);
    assert.equal(body.db.integrityOk, true);
    assert.ok(body.costSafety);
    assert.equal(body.costSafety.maxWritesPerCycle, 50);
    assert.equal(body.costSafety.maxProviderCallsPerCycle, 10);
    assert.equal(body.costSafety.maxCandidatesPerCycle, 3);
    assert.ok('maxDbSizeMb' in body.costSafety);
    assert.ok('minFreeDiskMb' in body.costSafety);
    assert.ok('maxScanDurationMs' in body.costSafety);
    assert.equal(body.globalKillSwitchEngaged, false);
    assert.ok(body.scanLock);
    assert.equal(body.scanLock.held, false);
    assert.ok(Array.isArray(body.providers));
    const theOddsApi = body.providers.find((p) => p.name === 'the-odds-api');
    assert.equal(theOddsApi.providerConfigured, true);
    assert.equal(typeof body.scanReady, 'boolean');
    assert.equal(typeof body.publicationReady, 'boolean');

    // Never leak the actual configured key value anywhere in the response.
    const serialized = JSON.stringify(body);
    assert.equal(serialized.includes('a-real-looking-secret-value-should-never-appear-12345'), false);
    assert.equal(serialized.toLowerCase().includes(ADMIN_TOKEN.toLowerCase()), false);
  } finally {
    await stop(server);
  }
});

test('FASE L: a scan is blocked (fail closed) when the database exceeds BETPRO_MAX_DB_SIZE_MB, without deleting anything', async () => {
  const server = await startServer({ port: 18832, extraEnv: { BETPRO_MAX_DB_SIZE_MB: '1' } });
  try {
    // Seed >1MB of real data so the file genuinely exceeds the 1MB ceiling
    // (a fresh, empty database can be well under 1MB, so the ceiling must
    // be exercised against real size, not assumed from an empty file).
    const { SqliteKVNamespace } = await import('../../src/storage/sqlite-kv-namespace.js');
    const seedStore = new SqliteKVNamespace(server.dbPath);
    const padding = 'x'.repeat(50000);
    for (let i = 0; i < 30; i += 1) {
      await seedStore.put(`betpro:test-padding:${i}`, padding);
    }
    seedStore.close();

    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ confirmRemote: true }),
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.error, 'db_size_limit_exceeded');
    assert.ok(fs.existsSync(server.dbPath), 'the database file must still exist - the limit blocks new scans, it never deletes data');
  } finally {
    await stop(server);
  }
});

test('FASE L: a scan is blocked (fail closed) when free disk is below BETPRO_MIN_FREE_DISK_MB', async () => {
  // An absurdly high floor (more free disk than any real machine has)
  // deterministically triggers the low-disk path without needing to
  // actually fill the disk.
  const server = await startServer({ port: 18833, extraEnv: { BETPRO_MIN_FREE_DISK_MB: String(1024 * 1024 * 1024) } });
  try {
    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ confirmRemote: true }),
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.error, 'disk_space_limit_exceeded');
  } finally {
    await stop(server);
  }
});

test('FASE L: default MAX_DB_SIZE_MB/MIN_FREE_DISK_MB do not block a normal-sized scan on a machine with reasonable free disk', async () => {
  const server = await startServer({ port: 18834 });
  try {
    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ confirmRemote: true }),
    });
    assert.notEqual(res.status, 503, 'default resource ceilings must not block a normal scan attempt');
  } finally {
    await stop(server);
  }
});

test('/api/admin/system/status is included in the root endpoint listing', async () => {
  const server = await startServer({ port: 18835 });
  try {
    const res = await fetch(`${server.base}/`);
    const body = await res.json();
    assert.ok(body.endpoints.some((e) => e.includes('/api/admin/system/status')));
  } finally {
    await stop(server);
  }
});
