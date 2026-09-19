#!/usr/bin/env node
// FASE O: npm run db:status
// Reports schema version, migration status, and integrity of the
// standalone database. Read-only - never writes.
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import { SqliteKVNamespace } from '../src/storage/sqlite-kv-namespace.js';

async function main() {
  const dbPath = process.env.BETPRO_SQLITE_PATH || path.resolve(process.cwd(), 'data/betpro-standalone.sqlite');

  if (!fs.existsSync(dbPath)) {
    console.log(JSON.stringify({ ok: false, error: 'database_not_found', dbPath }, null, 2));
    process.exitCode = 1;
    return;
  }

  const store = new SqliteKVNamespace(dbPath, { readonly: true });
  const schema = store.schemaStatus();
  const integrity = store.integrityCheck();
  const rowCount = store.size();
  const stat = fs.statSync(dbPath);
  store.close();

  const report = {
    ok: integrity.ok && schema.migrationStatus !== 'newer_than_code',
    dbPath,
    sizeBytes: stat.size,
    rowCount,
    schemaVersion: schema.schemaVersion,
    currentSchemaVersion: schema.currentSchemaVersion,
    migrationStatus: schema.migrationStatus,
    integrity,
  };

  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: 'db_status_failed', message: err?.message || String(err) }));
  process.exitCode = 1;
});
