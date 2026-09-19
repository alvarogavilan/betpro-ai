// FASE I evidence: hourly/daily/weekly retention actually works, and the
// most recent backup is never pruned even if every bucket is exhausted.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { SqliteKVNamespace } from '../../src/storage/sqlite-kv-namespace.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

function tmpDir(name) {
  const dir = path.join(os.tmpdir(), `${name}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function runRotate(dbPath, backupDir, extraEnv = {}) {
  return execFileSync(process.execPath, ['scripts/rotate-backups.mjs'], {
    cwd: REPO_ROOT,
    env: { PATH: process.env.PATH, BETPRO_SQLITE_PATH: dbPath, BETPRO_BACKUP_DIR: backupDir, ...extraEnv },
    encoding: 'utf8',
  });
}

test('rotate-backups: no database yet -> no-op, no crash', () => {
  const dir = tmpDir('betpro-rotate-nodb');
  const output = runRotate(path.join(dir, 'missing.sqlite'), path.join(dir, 'backups'));
  assert.match(output, /nothing to back up/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rotate-backups: takes a real, verifiable backup on each run', () => {
  const dir = tmpDir('betpro-rotate-basic');
  const dbPath = path.join(dir, 'db.sqlite');
  const backupDir = path.join(dir, 'backups');
  const store = new SqliteKVNamespace(dbPath);
  store.put('betpro:shadow:picks:X', 'v');
  store.close();

  runRotate(dbPath, backupDir);
  const files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.sqlite'));
  assert.equal(files.length, 1);
  const backup = new SqliteKVNamespace(path.join(backupDir, files[0]), { readonly: true });
  assert.equal(backup.integrityCheck().ok, true);
  backup.close();

  fs.rmSync(dir, { recursive: true, force: true });
});

test('rotate-backups: hourly/daily/weekly retention bounds the total count, and the newest backup always survives', () => {
  const dir = tmpDir('betpro-rotate-policy');
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const dbPath = path.join(dir, 'db.sqlite');
  const seed = new SqliteKVNamespace(dbPath);
  seed.put('k', 'v');
  seed.close();

  // Simulate 90 days of hourly backups (2160 files) by creating real
  // sqlite files with manipulated mtimes - proves the retention math
  // against a realistic, long-running deployment's backup history.
  const now = Date.now();
  const HOUR = 60 * 60 * 1000;
  const totalHours = 90 * 24;
  for (let i = 1; i <= totalHours; i += 1) {
    const t = now - i * HOUR;
    const p = path.join(backupDir, `betpro-standalone-backup-${new Date(t).toISOString().replace(/[:.]/g, '-')}.sqlite`);
    fs.writeFileSync(p, 'not a real sqlite file - retention only inspects mtime/filename, not content');
    fs.utimesSync(p, new Date(t), new Date(t));
  }
  const beforeCount = fs.readdirSync(backupDir).length;
  assert.equal(beforeCount, totalHours);

  // Now run the real rotate script - it takes ONE new real backup (t=now)
  // then prunes the 2160 synthetic ones per the hourly=24/daily=14/weekly=8 policy.
  const output = runRotate(dbPath, backupDir, {
    BETPRO_BACKUP_HOURLY_KEEP: '24',
    BETPRO_BACKUP_DAILY_KEEP: '14',
    BETPRO_BACKUP_WEEKLY_KEEP: '8',
  });
  console.log(output);

  const remaining = fs.readdirSync(backupDir).filter((f) => f.endsWith('.sqlite'));
  // Upper bound: 1 (newest, always kept) + 24 hourly + 14 daily + 8 weekly,
  // with overlap between buckets meaning the real count is <= this sum.
  assert.ok(remaining.length <= 1 + 24 + 14 + 8, `expected a bounded retained set, got ${remaining.length}`);
  // Lower bound sanity: retention must have actually pruned something out
  // of 2160+1 candidates down to a small bounded set.
  assert.ok(remaining.length < 100, `retention must meaningfully prune a 90-day hourly history, got ${remaining.length} remaining`);

  // The single newest (real) backup just taken must never be pruned.
  const newest = fs.readdirSync(backupDir)
    .map((f) => ({ f, mtime: fs.statSync(path.join(backupDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)[0];
  assert.ok(Date.now() - newest.mtime < 60000, 'the just-created backup must be the newest surviving file');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('rotate-backups: even with a tiny retention policy (hourly=0 effectively via 1), the single newest backup is never deleted', () => {
  const dir = tmpDir('betpro-rotate-minimal');
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const dbPath = path.join(dir, 'db.sqlite');
  const seed = new SqliteKVNamespace(dbPath);
  seed.put('k', 'v');
  seed.close();

  runRotate(dbPath, backupDir, { BETPRO_BACKUP_HOURLY_KEEP: '1', BETPRO_BACKUP_DAILY_KEEP: '1', BETPRO_BACKUP_WEEKLY_KEEP: '1' });
  const files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.sqlite'));
  assert.equal(files.length, 1, 'at least the newest backup must always survive');

  fs.rmSync(dir, { recursive: true, force: true });
});
