// FASE J evidence: the watchdog reports HEALTHY (exit 0) against a real
// running server with a fresh backup, and FAILs CLOSED (exit 1) when the
// server is down - never writing anything, never attempting a scan.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { once } from 'node:events';
import { SqliteKVNamespace } from '../../src/storage/sqlite-kv-namespace.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const ADMIN_TOKEN = 'watchdog-test-token';

function runWatchdog(env) {
  try {
    const stdout = execFileSync(process.execPath, ['scripts/watchdog-standalone.mjs'], {
      cwd: REPO_ROOT,
      env: { PATH: process.env.PATH, ...env },
      encoding: 'utf8',
    });
    return { exitCode: 0, stdout };
  } catch (err) {
    return { exitCode: err.status, stdout: err.stdout?.toString() || '' };
  }
}

test('watchdog fails closed (exit 1) when nothing is listening on the target port', () => {
  const result = runWatchdog({ BETPRO_STANDALONE_PORT: '18962', BETPRO_SQLITE_PATH: '/tmp/does-not-exist-watchdog-db.sqlite', BETPRO_BACKUP_DIR: '/tmp/does-not-exist-watchdog-backups' });
  assert.equal(result.exitCode, 1);
  assert.match(result.stdout, /FAIL: process \(TCP connect\)/);
  assert.match(result.stdout, /watchdog: FAIL CLOSED/);
});

test('watchdog reports HEALTHY (exit 0) against a real running server with a fresh backup', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'betpro-watchdog-healthy-'));
  const dbPath = path.join(dir, 'db.sqlite');
  const backupDir = path.join(dir, 'backups');
  const port = 18963;

  const child = spawn(process.execPath, ['src/standalone/server.js'], {
    cwd: REPO_ROOT,
    env: { PATH: process.env.PATH, BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_STANDALONE_PORT: String(port), BETPRO_STANDALONE_HOST: '127.0.0.1', BETPRO_SQLITE_PATH: dbPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const deadline = Date.now() + 10000;
    let healthy = false;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`);
        if (res.status === 200) { healthy = true; break; }
      } catch { /* keep polling */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(healthy, true, 'test setup: server must start');

    // Take a real, fresh backup so the "last backup age" check passes.
    const store = new SqliteKVNamespace(dbPath);
    store.close();
    execFileSync(process.execPath, ['scripts/backup-standalone.mjs', '--out', backupDir], {
      cwd: REPO_ROOT,
      env: { PATH: process.env.PATH, BETPRO_SQLITE_PATH: dbPath },
    });

    const result = runWatchdog({ BETPRO_STANDALONE_PORT: String(port), BETPRO_SQLITE_PATH: dbPath, BETPRO_BACKUP_DIR: backupDir });
    assert.equal(result.exitCode, 0, result.stdout);
    assert.match(result.stdout, /PASS: process \(TCP connect\)/);
    assert.match(result.stdout, /PASS: \/health - status=200/);
    assert.match(result.stdout, /PASS: \/ready/);
    assert.match(result.stdout, /PASS: DB integrity/);
    assert.match(result.stdout, /watchdog: HEALTHY \(6\/6 checks passed\)/);
  } finally {
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('watchdog fails closed on a stale backup (older than BETPRO_WATCHDOG_MAX_BACKUP_AGE_HOURS)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'betpro-watchdog-stale-'));
  const dbPath = path.join(dir, 'db.sqlite');
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const port = 18964;

  // A backup that is deliberately 100 hours old.
  const staleBackupPath = path.join(backupDir, 'betpro-standalone-backup-stale.sqlite');
  fs.writeFileSync(staleBackupPath, 'stale backup placeholder');
  const staleTime = new Date(Date.now() - 100 * 60 * 60 * 1000);
  fs.utimesSync(staleBackupPath, staleTime, staleTime);

  const child = spawn(process.execPath, ['src/standalone/server.js'], {
    cwd: REPO_ROOT,
    env: { PATH: process.env.PATH, BETPRO_ADMIN_TOKEN: ADMIN_TOKEN, BETPRO_STANDALONE_PORT: String(port), BETPRO_STANDALONE_HOST: '127.0.0.1', BETPRO_SQLITE_PATH: dbPath },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`);
        if (res.status === 200) break;
      } catch { /* keep polling */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    const result = runWatchdog({ BETPRO_STANDALONE_PORT: String(port), BETPRO_SQLITE_PATH: dbPath, BETPRO_BACKUP_DIR: backupDir, BETPRO_WATCHDOG_MAX_BACKUP_AGE_HOURS: '48' });
    assert.equal(result.exitCode, 1);
    assert.match(result.stdout, /FAIL: last backup age/);
  } finally {
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('watchdog never writes to the database (read-only checks only)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'betpro-watchdog-nowrite-'));
  const dbPath = path.join(dir, 'db.sqlite');
  const store = new SqliteKVNamespace(dbPath);
  store.put('betpro:shadow:picks:X', 'v');
  const before = store.size();
  store.close();

  runWatchdog({ BETPRO_STANDALONE_PORT: '18965', BETPRO_SQLITE_PATH: dbPath, BETPRO_BACKUP_DIR: path.join(dir, 'backups') });

  const after = new SqliteKVNamespace(dbPath, { readonly: true });
  const afterCount = after.size();
  after.close();
  assert.equal(afterCount, before, 'the watchdog must never add or remove rows');

  fs.rmSync(dir, { recursive: true, force: true });
});
