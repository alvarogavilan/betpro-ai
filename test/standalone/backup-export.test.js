// P0-9 (SQLite durability/backup) and P0-10 (portable export) hardening
// evidence.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SqliteKVNamespace } from '../../src/storage/sqlite-kv-namespace.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

function tmpPath(name) {
  return path.join(os.tmpdir(), `${name}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
}

test('P0-9: WAL mode and busy_timeout are actually set on a live database', () => {
  const dbPath = tmpPath('betpro-durability') + '.sqlite';
  const store = new SqliteKVNamespace(dbPath);
  try {
    const journalMode = store.db.prepare('PRAGMA journal_mode').get();
    const busyTimeout = store.db.prepare('PRAGMA busy_timeout').get();
    assert.equal(String(journalMode.journal_mode).toLowerCase(), 'wal');
    assert.equal(busyTimeout.timeout, 5000);
  } finally {
    store.close();
    fs.rmSync(dbPath, { force: true });
    fs.rmSync(`${dbPath}-wal`, { force: true });
    fs.rmSync(`${dbPath}-shm`, { force: true });
  }
});

test('P0-9: integrityCheck() reports ok:true on a healthy database', () => {
  const store = new SqliteKVNamespace(':memory:');
  try {
    const result = store.integrityCheck();
    assert.equal(result.ok, true);
    assert.deepEqual(result.issues, []);
  } finally {
    store.close();
  }
});

test('P0-9: backupTo() produces a consistent, independently-verifiable snapshot while writes continue against the source', async () => {
  const dbPath = tmpPath('betpro-backup-src') + '.sqlite';
  const backupPath = tmpPath('betpro-backup-dst') + '.sqlite';
  const store = new SqliteKVNamespace(dbPath);
  try {
    for (let i = 0; i < 50; i += 1) {
      await store.put(`betpro:shadow:picks:CAND-${i}`, JSON.stringify({ id: i }));
    }
    const backupPromise = (async () => store.backupTo(backupPath))();
    // Concurrent writes against the SAME live connection while the backup
    // runs - proves backupTo() does not require stopping the process.
    await Promise.all([
      backupPromise,
      (async () => {
        for (let i = 50; i < 60; i += 1) {
          await store.put(`betpro:shadow:picks:CAND-${i}`, JSON.stringify({ id: i }));
        }
      })(),
    ]);

    assert.ok(fs.existsSync(backupPath), 'backup file must exist');
    const restored = new SqliteKVNamespace(backupPath, { readonly: true });
    const integrity = restored.integrityCheck();
    assert.equal(integrity.ok, true, 'restored backup must pass integrity_check');
    assert.ok(restored.size() >= 50, 'backup must contain at least the rows written before the backup started');
    const sample = await restored.get('betpro:shadow:picks:CAND-0', 'json');
    assert.deepEqual(sample, { id: 0 });
    restored.close();
  } finally {
    store.close();
    for (const p of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`, backupPath]) fs.rmSync(p, { force: true });
  }
});

test('P0-9: backup-standalone.mjs (the real npm run backup:standalone script) runs end to end and verifies its own output', () => {
  const dbPath = tmpPath('betpro-backup-script-src') + '.sqlite';
  const outDir = tmpPath('betpro-backup-script-out');
  // Seed data with a tiny subprocess, then run the real backup script as a
  // subprocess exactly as `npm run backup:standalone` would.
  execFileSync(process.execPath, ['-e', `
    import('${path.join(REPO_ROOT, 'src/storage/sqlite-kv-namespace.js').replace(/\\/g, '/')}').then(async ({SqliteKVNamespace}) => {
      const s = new SqliteKVNamespace('${dbPath.replace(/\\/g, '/')}');
      await s.put('betpro:shadow:picks:X', JSON.stringify({ok:true}));
      s.close();
    });
  `], { encoding: 'utf8' });

  const output = execFileSync(process.execPath, ['scripts/backup-standalone.mjs', '--out', outDir], {
    cwd: REPO_ROOT,
    env: { ...process.env, BETPRO_SQLITE_PATH: dbPath },
    encoding: 'utf8',
  });
  assert.match(output, /integrity_check: ok/);
  assert.match(output, /verification: ok/);
  assert.match(output, /DONE:/);

  const files = fs.readdirSync(outDir);
  assert.equal(files.length, 1);
  const backedUp = new SqliteKVNamespace(path.join(outDir, files[0]), { readonly: true });
  assert.equal(backedUp.integrityCheck().ok, true);
  backedUp.close();

  fs.rmSync(dbPath, { force: true });
  fs.rmSync(`${dbPath}-wal`, { force: true });
  fs.rmSync(`${dbPath}-shm`, { force: true });
  fs.rmSync(outDir, { recursive: true, force: true });
});

test('P0-12 (data durability half): data written before a process restart is still readable after reopening the same SQLite file', async () => {
  const dbPath = tmpPath('betpro-restart-durability') + '.sqlite';
  const before = new SqliteKVNamespace(dbPath);
  await before.put('betpro:shadow:picks:SURVIVES', JSON.stringify({ ok: true, n: 42 }));
  before.close(); // simulates process exit

  const after = new SqliteKVNamespace(dbPath); // simulates process restart, same file
  const value = await after.get('betpro:shadow:picks:SURVIVES', 'json');
  assert.deepEqual(value, { ok: true, n: 42 });
  after.close();

  fs.rmSync(dbPath, { force: true });
  fs.rmSync(`${dbPath}-wal`, { force: true });
  fs.rmSync(`${dbPath}-shm`, { force: true });
});

test('P0-10: export-standalone.mjs produces a document with zero secrets and redacts a planted secret-shaped field', () => {
  const dbPath = tmpPath('betpro-export-src') + '.sqlite';
  const outPath = tmpPath('betpro-export-out') + '.json';

  execFileSync(process.execPath, ['-e', `
    import('${path.join(REPO_ROOT, 'src/storage/sqlite-kv-namespace.js').replace(/\\/g, '/')}').then(async ({SqliteKVNamespace}) => {
      const s = new SqliteKVNamespace('${dbPath.replace(/\\/g, '/')}');
      await s.put('betpro:shadow:picks:CAND-1', JSON.stringify({id:'CAND-1', state:'PENDING_HUMAN_REVIEW'}));
      await s.put('betpro:shadow:picks:CAND-2', JSON.stringify({id:'CAND-2', leakedToken: 'sk_live_abcdefghijklmnopqrstuvwx1234'}));
      await s.put('betpro:live-audit:v1:2026-09-19', JSON.stringify({event:'scan'}));
      await s.put('scheduler:audit:last:v1', JSON.stringify({lastRunAt: new Date().toISOString()}));
      await s.put('betpro:standalone:scan-lock:v1', JSON.stringify({holderId:'x'}));
      s.close();
    });
  `], { encoding: 'utf8' });

  const output = execFileSync(process.execPath, ['scripts/export-standalone.mjs', '--out', outPath], {
    cwd: REPO_ROOT,
    env: { ...process.env, BETPRO_SQLITE_PATH: dbPath },
    encoding: 'utf8',
  });
  assert.match(output, /DONE:/);
  assert.doesNotMatch(output, /REFUSING TO SHIP/);

  const written = fs.readFileSync(outPath, 'utf8');
  assert.equal(written.includes('sk_live_abcdefghijklmnopqrstuvwx1234'), false, 'the planted secret value must never appear verbatim in the export');
  assert.ok(written.includes('REDACTED'), 'the secret-shaped field must be redacted, not silently dropped without a trace');

  const doc = JSON.parse(written);
  assert.equal(doc.totalRows >= 3, true);
  const candidateKeys = doc.categories.shadow_ledger_and_candidates.map((r) => r.key);
  assert.ok(candidateKeys.includes('betpro:shadow:picks:CAND-1'));
  // The scan lock's own housekeeping row must be excluded - it is not
  // candidate/ledger/audit data.
  assert.equal(candidateKeys.includes('betpro:standalone:scan-lock:v1'), false);

  fs.rmSync(dbPath, { force: true });
  fs.rmSync(`${dbPath}-wal`, { force: true });
  fs.rmSync(`${dbPath}-shm`, { force: true });
  fs.rmSync(outPath, { force: true });
});

test('P0-10: export-standalone.mjs handles a non-existent database gracefully (fresh deployment, nothing scanned yet)', () => {
  const dbPath = tmpPath('betpro-export-nonexistent') + '.sqlite';
  const outPath = tmpPath('betpro-export-empty-out') + '.json';
  assert.equal(fs.existsSync(dbPath), false);

  const output = execFileSync(process.execPath, ['scripts/export-standalone.mjs', '--out', outPath], {
    cwd: REPO_ROOT,
    env: { ...process.env, BETPRO_SQLITE_PATH: dbPath },
    encoding: 'utf8',
  });
  assert.match(output, /DONE:/);
  const doc = JSON.parse(fs.readFileSync(outPath, 'utf8'));
  assert.equal(doc.totalRows, 0);

  fs.rmSync(dbPath, { force: true });
  fs.rmSync(outPath, { force: true });
});
