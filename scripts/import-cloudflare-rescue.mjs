#!/usr/bin/env node
// Provenance-safe importer: RAW Cloudflare rescue archive (scripts/cloudflare-rescue.mjs's
// output) -> a dedicated SQLite archive database. Never mixes keys from different Cloudflare KV
// namespaces silently - every row keeps sourceNamespace/sourceNamespaceId/originalKey/
// originalExpiration/retrievedAt/valueHash, and any two namespaces that both used the same key
// text with DIFFERENT content are reported as a collision, never resolved by last-write-wins.
//
// This importer writes to its OWN database (default data/betpro-cloudflare-rescue.sqlite), never
// the live standalone server's kv_store database (data/betpro-standalone.sqlite) - keeping "what
// Cloudflare had" and "what the running server reads" as two separate, explicit facts. Only
// --project-canonical explicitly mirrors the one namespace that mapped to production LIVE_KV
// (betpro-ai-os-dev-live-kv) into the real kv_store table, reusing
// src/storage/sqlite-kv-namespace.js's own put() so it goes through the exact same code path
// production already trusts.
//
// Usage:
//   node scripts/import-cloudflare-rescue.mjs [--rescue-dir cloudflare-rescue] [--db data/betpro-cloudflare-rescue.sqlite]
//   node scripts/import-cloudflare-rescue.mjs --project-canonical [--live-db data/betpro-standalone.sqlite]
//
// See docs/CLOUDFLARE_RESCUE.md.
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { SqliteKVNamespace } from '../src/storage/sqlite-kv-namespace.js';
import { LIVE_KV_CANONICAL_NAMESPACE_NAME } from './cloudflare-rescue.mjs';

const DEFAULT_RESCUE_DIR = 'cloudflare-rescue';
const DEFAULT_RESCUE_DB_PATH = 'data/betpro-cloudflare-rescue.sqlite';
const DEFAULT_LIVE_DB_PATH = 'data/betpro-standalone.sqlite';

function text(value) { return String(value ?? '').trim(); }
function sha256Hex(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

function parseArgs(argv) {
  const args = {
    rescueDir: process.env.BETPRO_CLOUDFLARE_RESCUE_DIR || DEFAULT_RESCUE_DIR,
    db: process.env.BETPRO_CLOUDFLARE_RESCUE_DB_PATH || DEFAULT_RESCUE_DB_PATH,
    liveDb: process.env.BETPRO_SQLITE_PATH || DEFAULT_LIVE_DB_PATH,
    projectCanonical: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--rescue-dir' && argv[i + 1]) { args.rescueDir = argv[i + 1]; i += 1; }
    else if (arg === '--db' && argv[i + 1]) { args.db = argv[i + 1]; i += 1; }
    else if (arg === '--live-db' && argv[i + 1]) { args.liveDb = argv[i + 1]; i += 1; }
    else if (arg === '--project-canonical') { args.projectCanonical = true; }
  }
  return args;
}

/** Opens (creating if needed) the dedicated rescue-archive database with its own small schema. */
function openRescueDb(dbPath) {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS cloudflare_rescue_kv (
      source_namespace_id TEXT NOT NULL,
      source_namespace_name TEXT NOT NULL,
      original_key TEXT NOT NULL,
      value TEXT,
      is_binary INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT,
      original_expiration INTEGER,
      retrieved_at TEXT NOT NULL,
      value_hash TEXT,
      content_length INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      imported_at INTEGER NOT NULL,
      PRIMARY KEY (source_namespace_id, original_key)
    );
  `);
  db.exec('CREATE INDEX IF NOT EXISTS cloudflare_rescue_kv_key_idx ON cloudflare_rescue_kv(original_key);');
  db.exec(`
    CREATE TABLE IF NOT EXISTS cloudflare_rescue_import_anomaly (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_namespace_id TEXT NOT NULL,
      original_key TEXT NOT NULL,
      kind TEXT NOT NULL,
      detail TEXT,
      detected_at INTEGER NOT NULL
    );
  `);
  return db;
}

function listNamespaceRecordFiles(rescueDir) {
  const namespacesDir = path.join(rescueDir, 'namespaces');
  if (!fs.existsSync(namespacesDir)) return [];
  return fs.readdirSync(namespacesDir).filter((name) => name.endsWith('.records.jsonl')).map((name) => path.join(namespacesDir, name));
}

function readRecords(filePath) {
  return fs.readFileSync(filePath, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/**
 * Imports one namespace's RAW records into the rescue archive DB. Idempotent: re-running with the
 * same RAW archive upserts identical rows (a true no-op in effect); if a row's value_hash would
 * change from what's already stored, that is logged as an anomaly instead of silently overwritten
 * - the RAW archive is supposed to be immutable, so a changed hash means something is wrong
 * upstream (a corrupted re-extraction, or RAW files edited by hand) and deserves a human look.
 */
function importNamespaceRecords(db, rescueDir, recordFilePath, report) {
  const records = readRecords(recordFilePath);
  const upsert = db.prepare(`
    INSERT INTO cloudflare_rescue_kv
      (source_namespace_id, source_namespace_name, original_key, value, is_binary, metadata_json, original_expiration, retrieved_at, value_hash, content_length, status, imported_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source_namespace_id, original_key) DO UPDATE SET
      value = excluded.value, is_binary = excluded.is_binary, metadata_json = excluded.metadata_json,
      original_expiration = excluded.original_expiration, retrieved_at = excluded.retrieved_at,
      value_hash = excluded.value_hash, content_length = excluded.content_length,
      status = excluded.status, imported_at = excluded.imported_at
  `);
  const existingHash = db.prepare('SELECT value_hash FROM cloudflare_rescue_kv WHERE source_namespace_id = ? AND original_key = ?');
  const insertAnomaly = db.prepare('INSERT INTO cloudflare_rescue_import_anomaly (source_namespace_id, original_key, kind, detail, detected_at) VALUES (?, ?, ?, ?, ?)');

  for (const record of records) {
    report.recordsSeen += 1;
    let valueText = null;
    let isBinary = 0;
    if (record.status === 'RECOVERED' && record.valueFile) {
      const absoluteValuePath = path.join(rescueDir, record.valueFile);
      const buffer = fs.readFileSync(absoluteValuePath);
      const actualHash = sha256Hex(buffer);
      if (record.sha256 && actualHash !== record.sha256) {
        insertAnomaly.run(record.namespaceId, record.key, 'RAW_FILE_HASH_MISMATCH', `manifest sha256=${record.sha256} actual=${actualHash}`, Date.now());
        report.hashMismatches += 1;
      }
      // Prefer decoding as UTF-8 text (the overwhelmingly common case for this codebase's JSON KV
      // values); only fall back to base64-encoded storage when the bytes don't round-trip cleanly
      // as UTF-8, so we never silently corrupt a binary value by forcing it through text columns.
      const asUtf8 = buffer.toString('utf8');
      if (Buffer.from(asUtf8, 'utf8').equals(buffer)) {
        valueText = asUtf8;
      } else {
        valueText = buffer.toString('base64');
        isBinary = 1;
      }
    }

    const previous = existingHash.get(record.namespaceId, record.key);
    if (previous && previous.value_hash && record.sha256 && previous.value_hash !== record.sha256) {
      insertAnomaly.run(record.namespaceId, record.key, 'VALUE_HASH_CHANGED_ON_REIMPORT', `was=${previous.value_hash} now=${record.sha256}`, Date.now());
      report.hashMismatches += 1;
    }

    upsert.run(
      record.namespaceId, record.namespaceName, record.key, valueText, isBinary,
      record.metadata ? JSON.stringify(record.metadata) : null, record.expiration ?? null,
      record.retrievedAt, record.sha256 ?? null, record.contentLength ?? 0, record.status, Date.now()
    );
    report.recordsImported += 1;
  }
}

/**
 * Cross-namespace collision check: the same key TEXT recovered from more than one namespace with
 * DIFFERENT content. Never resolved automatically - every collision is reported so a human decides
 * which (if either) is canonical.
 */
function findCollisions(db) {
  const rows = db.prepare(`
    SELECT original_key, source_namespace_id, source_namespace_name, value_hash
    FROM cloudflare_rescue_kv
    WHERE status = 'RECOVERED'
    ORDER BY original_key
  `).all();
  const byKey = new Map();
  for (const row of rows) {
    if (!byKey.has(row.original_key)) byKey.set(row.original_key, []);
    byKey.get(row.original_key).push(row);
  }
  const collisions = [];
  for (const [key, entries] of byKey) {
    const distinctHashes = new Set(entries.map((e) => e.value_hash));
    const distinctNamespaces = new Set(entries.map((e) => e.source_namespace_id));
    if (distinctNamespaces.size > 1 && distinctHashes.size > 1) {
      collisions.push({ key, entries: entries.map((e) => ({ namespaceId: e.source_namespace_id, namespaceName: e.source_namespace_name, valueHash: e.value_hash })) });
    }
  }
  return collisions;
}

/**
 * Explicit, separate step: mirrors only the namespace that mapped to production LIVE_KV into the
 * real standalone kv_store database, through SqliteKVNamespace's own put() (same code path the
 * running server already trusts) - never invoked unless --project-canonical is passed.
 */
function projectCanonicalLiveKv(rescueDb, liveDbPath) {
  const rows = rescueDb.prepare(`
    SELECT original_key, value, is_binary, original_expiration
    FROM cloudflare_rescue_kv
    WHERE source_namespace_name = ? AND status = 'RECOVERED'
  `).all(LIVE_KV_CANONICAL_NAMESPACE_NAME);
  const live = new SqliteKVNamespace(liveDbPath, { readonly: false });
  let projected = 0, skippedBinary = 0;
  for (const row of rows) {
    if (row.is_binary) { skippedBinary += 1; continue; } // the KV interface this codebase calls against is string-only; see docs/CLOUDFLARE_RESCUE.md.
    const options = {};
    if (Number.isFinite(row.original_expiration)) options.expiration = row.original_expiration;
    live.put(row.original_key, row.value, options);
    projected += 1;
  }
  live.close();
  return { projected, skippedBinary, totalCandidates: rows.length };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const recordFiles = listNamespaceRecordFiles(args.rescueDir);
  if (recordFiles.length === 0) {
    console.log(`[import-cloudflare-rescue] No *.records.jsonl files found under ${path.join(args.rescueDir, 'namespaces')} - nothing to import yet. Run scripts/cloudflare-rescue.mjs --confirm-full-extraction first.`);
    return;
  }

  const db = openRescueDb(args.db);
  const report = { recordsSeen: 0, recordsImported: 0, hashMismatches: 0, namespacesImported: recordFiles.length };
  for (const filePath of recordFiles) {
    console.log(`[import-cloudflare-rescue] importing ${filePath}...`);
    importNamespaceRecords(db, args.rescueDir, filePath, report);
  }
  console.log(`[import-cloudflare-rescue] imported ${report.recordsImported}/${report.recordsSeen} records across ${report.namespacesImported} namespace file(s). hashMismatches=${report.hashMismatches}`);

  const collisions = findCollisions(db);
  const reportsDir = path.join(args.rescueDir, 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(path.join(reportsDir, 'collisions.json'), JSON.stringify({ generatedAt: new Date().toISOString(), collisionCount: collisions.length, collisions }, null, 2));
  if (collisions.length > 0) {
    console.log(`[import-cloudflare-rescue] WARNING: ${collisions.length} cross-namespace key collision(s) found (same key, different content, different namespaces). See ${path.join(reportsDir, 'collisions.json')} - none were auto-resolved.`);
  } else {
    console.log('[import-cloudflare-rescue] no cross-namespace collisions found.');
  }

  if (args.projectCanonical) {
    console.log(`[import-cloudflare-rescue] projecting namespace "${LIVE_KV_CANONICAL_NAMESPACE_NAME}" into live db ${args.liveDb}...`);
    const result = projectCanonicalLiveKv(db, args.liveDb);
    console.log(`[import-cloudflare-rescue] projected ${result.projected}/${result.totalCandidates} keys into the live standalone database (skippedBinary=${result.skippedBinary}).`);
  }

  db.close();
  console.log(`[import-cloudflare-rescue] DONE. rescue archive db: ${args.db}`);
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMainModule) {
  main().catch((err) => {
    console.error('[import-cloudflare-rescue] FAILED:', text(err?.message || err));
    process.exitCode = 1;
  });
}

export { parseArgs, openRescueDb, listNamespaceRecordFiles, readRecords, importNamespaceRecords, findCollisions, projectCanonicalLiveKv };
