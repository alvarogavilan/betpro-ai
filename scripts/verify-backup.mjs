#!/usr/bin/env node
// FASE C: npm run verify:backup
// Proves a backup file is actually trustworthy, not just "exists":
//   1. exists
//   2. integrity_check = OK
//   3. can be opened
//   4. contains the expected schema (schema_meta + kv_store)
//   5. can be restored to a temporary DB (real file copy + independent open)
//   6. essential data matches between the backup and its restored copy
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { SqliteKVNamespace } from '../src/storage/sqlite-kv-namespace.js';

function parseArgs(argv) {
  const args = { file: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--file' && argv[i + 1]) {
      args.file = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function findLatestBackup(dir) {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite'));
  if (!files.length) return null;
  let newest = null;
  for (const name of files) {
    const stat = fs.statSync(path.join(dir, name));
    if (!newest || stat.mtimeMs > newest.mtimeMs) newest = { name, mtimeMs: stat.mtimeMs };
  }
  return path.join(dir, newest.name);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const backupDir = process.env.BETPRO_BACKUP_DIR || path.resolve(process.cwd(), 'backups');
  const backupFile = args.file || findLatestBackup(backupDir);

  const checks = [];
  function check(name, ok, detail) {
    checks.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail ? ` - ${detail}` : ''}`);
  }

  // 1. exists
  const exists = Boolean(backupFile) && fs.existsSync(backupFile);
  check('backup file exists', exists, backupFile || '(none found)');
  if (!exists) {
    console.error('\nverify:backup FAILED - no backup file found or given.');
    process.exitCode = 1;
    return;
  }

  let source;
  try {
    source = new SqliteKVNamespace(backupFile, { readonly: true });
    check('backup can be opened', true);
  } catch (err) {
    check('backup can be opened', false, err?.message);
    process.exitCode = 1;
    return;
  }

  // 2. integrity_check
  const integrity = source.integrityCheck();
  check('integrity_check = OK', integrity.ok, integrity.ok ? undefined : JSON.stringify(integrity.issues));

  // 4. expected schema
  const schema = source.schemaStatus();
  const schemaOk = schema.schemaVersion !== null && schema.migrationStatus !== 'newer_than_code';
  check('contains expected schema (schema_meta + kv_store, recognized version)', schemaOk, `schemaVersion=${schema.schemaVersion}, migrationStatus=${schema.migrationStatus}`);

  const sourceRowCount = source.size();
  source.close();

  // 5. can be restored to a temporary DB - a real file copy, opened independently.
  const tempPath = path.join(os.tmpdir(), `betpro-verify-backup-restore-${Date.now()}.sqlite`);
  let restoreOk = false;
  let restoredRowCount = -1;
  let restoredIntegrityOk = false;
  try {
    fs.copyFileSync(backupFile, tempPath);
    const restored = new SqliteKVNamespace(tempPath, { readonly: true });
    restoredRowCount = restored.size();
    restoredIntegrityOk = restored.integrityCheck().ok;
    restoreOk = true;
    restored.close();
  } catch (err) {
    check('can be restored to a temporary DB', false, err?.message);
  } finally {
    fs.rmSync(tempPath, { force: true });
  }
  if (restoreOk) check('can be restored to a temporary DB', restoredIntegrityOk, `restored copy integrity_check=${restoredIntegrityOk}`);

  // 6. essential data matches between the backup and its restored copy.
  const dataMatches = restoreOk && restoredRowCount === sourceRowCount;
  check('essential data matches (row count) between backup and restored copy', dataMatches, `backup=${sourceRowCount}, restored=${restoredRowCount}`);

  const ok = checks.every((c) => c.ok);
  console.log(`\nverify:backup ${ok ? 'PASSED' : 'FAILED'} (${checks.filter((c) => c.ok).length}/${checks.length} checks)`);
  if (!ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error('verify:backup FAILED:', err?.message || err);
  process.exitCode = 1;
});
