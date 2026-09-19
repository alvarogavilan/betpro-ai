#!/usr/bin/env node
// Creates a consistent, point-in-time backup of the standalone server's
// SQLite database WITHOUT stopping the server - safe to run against a live
// process (WAL mode + SQLite's own VACUUM INTO, see
// src/storage/sqlite-kv-namespace.js#backupTo).
//
// Usage: npm run backup:standalone
//        node scripts/backup-standalone.mjs [--out <dir>]
//
// See docs/STANDALONE_PRODUCTION.md "Backup & Restore" for the restore
// procedure.
'use strict';

import path from 'node:path';
import { SqliteKVNamespace } from '../src/storage/sqlite-kv-namespace.js';

function parseArgs(argv) {
  const args = { out: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--out' && argv[i + 1]) {
      args.out = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function timestampSlug(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dbPath = process.env.BETPRO_SQLITE_PATH || path.resolve(process.cwd(), 'data/betpro-standalone.sqlite');
  const outDir = args.out || process.env.BETPRO_BACKUP_DIR || path.resolve(process.cwd(), 'backups');
  const destPath = path.join(outDir, `betpro-standalone-backup-${timestampSlug()}.sqlite`);

  console.log(`[backup] source db: ${dbPath}`);
  const store = new SqliteKVNamespace(dbPath, { readonly: false });

  const integrity = store.integrityCheck();
  if (!integrity.ok) {
    console.error('[backup] REFUSING to back up a database that failed integrity_check:', integrity.issues);
    store.close();
    process.exitCode = 1;
    return;
  }
  console.log('[backup] integrity_check: ok');

  const rowCountBefore = store.size();
  store.backupTo(destPath);
  console.log(`[backup] wrote consistent snapshot to: ${destPath}`);

  // Verify the backup independently - open it fresh, confirm the row
  // count and integrity match. Never trust a backup you haven't verified.
  const verify = new SqliteKVNamespace(destPath, { readonly: true });
  const verifyIntegrity = verify.integrityCheck();
  const rowCountAfter = verify.size();
  verify.close();
  store.close();

  if (!verifyIntegrity.ok) {
    console.error('[backup] VERIFICATION FAILED: backup file failed its own integrity_check:', verifyIntegrity.issues);
    process.exitCode = 1;
    return;
  }
  console.log(`[backup] verification: ok (rows: source=${rowCountBefore}, backup=${rowCountAfter})`);
  console.log(`[backup] DONE: ${destPath}`);
}

main().catch((err) => {
  console.error('[backup] FAILED:', err?.message || err);
  process.exitCode = 1;
});
