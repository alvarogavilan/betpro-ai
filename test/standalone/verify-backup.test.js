// FASE C evidence: npm run verify:backup actually proves a backup is
// trustworthy, and actually fails on a bad one.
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

test('verify:backup passes all 6 checks against a real, healthy backup', () => {
  const dir = tmpDir('betpro-verify-backup-good');
  const srcPath = path.join(dir, 'source.sqlite');
  const backupDir = path.join(dir, 'backups');
  const store = new SqliteKVNamespace(srcPath);
  store.put('betpro:shadow:picks:A', JSON.stringify({ id: 'A' }));
  store.backupTo(path.join(backupDir, 'b1.sqlite'));
  store.close();

  const output = execFileSync(process.execPath, ['scripts/verify-backup.mjs'], {
    cwd: REPO_ROOT,
    env: { PATH: process.env.PATH, BETPRO_BACKUP_DIR: backupDir },
    encoding: 'utf8',
  });
  assert.match(output, /verify:backup PASSED \(6\/6 checks\)/);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('verify:backup exits 1 and reports FAIL when no backup exists', () => {
  const dir = tmpDir('betpro-verify-backup-empty');
  assert.throws(() => {
    execFileSync(process.execPath, ['scripts/verify-backup.mjs'], {
      cwd: REPO_ROOT,
      env: { PATH: process.env.PATH, BETPRO_BACKUP_DIR: path.join(dir, 'nope') },
      stdio: 'pipe',
    });
  }, (err) => err.status === 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('verify:backup exits 1 and reports FAIL on a corrupted/non-sqlite backup file', () => {
  const dir = tmpDir('betpro-verify-backup-corrupt');
  const backupDir = path.join(dir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  fs.writeFileSync(path.join(backupDir, 'broken.sqlite'), 'this is not a real sqlite file');

  let threw = null;
  try {
    execFileSync(process.execPath, ['scripts/verify-backup.mjs'], {
      cwd: REPO_ROOT,
      env: { PATH: process.env.PATH, BETPRO_BACKUP_DIR: backupDir },
      encoding: 'utf8',
      stdio: 'pipe',
    });
  } catch (err) {
    threw = err;
  }
  assert.ok(threw, 'a corrupted backup must cause a nonzero exit');
  assert.equal(threw.status, 1);
  assert.match(threw.stdout.toString(), /FAIL: backup can be opened/);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('verify:backup --file picks an explicit backup file over BETPRO_BACKUP_DIR auto-discovery', () => {
  const dir = tmpDir('betpro-verify-backup-explicit');
  const srcPath = path.join(dir, 'source.sqlite');
  const explicitPath = path.join(dir, 'explicit-backup.sqlite');
  const store = new SqliteKVNamespace(srcPath);
  store.put('k', 'v');
  store.backupTo(explicitPath);
  store.close();

  const output = execFileSync(process.execPath, ['scripts/verify-backup.mjs', '--file', explicitPath], {
    cwd: REPO_ROOT,
    env: { PATH: process.env.PATH, BETPRO_BACKUP_DIR: path.join(dir, 'unrelated-empty-dir') },
    encoding: 'utf8',
  });
  assert.match(output, /verify:backup PASSED/);
  assert.match(output, new RegExp(explicitPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  fs.rmSync(dir, { recursive: true, force: true });
});
