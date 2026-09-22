#!/usr/bin/env node
// Phase 8: RAW rescue archive <-> rescue SQLite archive reconciliation. Read-only against both.
//
// The migration can never be declared MIGRATION VERIFIED on the strength of "the importer ran
// without throwing" alone - this script independently recomputes, from the two artifacts on disk,
// whether every RAW-recovered row actually landed in SQLite with a matching hash, and reports any
// gap explicitly rather than assuming success.
//
// Usage: node scripts/verify-cloudflare-rescue.mjs [--rescue-dir cloudflare-rescue] [--db data/betpro-cloudflare-rescue.sqlite] [--sample-every 500]
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { openRescueDb, listNamespaceRecordFiles, readRecords } from './import-cloudflare-rescue.mjs';

const DEFAULT_RESCUE_DIR = 'cloudflare-rescue';
const DEFAULT_RESCUE_DB_PATH = 'data/betpro-cloudflare-rescue.sqlite';
const DEFAULT_SAMPLE_EVERY = 500; // deterministic: every Nth recovered row by sorted key, not random

function text(value) { return String(value ?? '').trim(); }
function sha256Hex(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

function parseArgs(argv) {
  const args = {
    rescueDir: process.env.BETPRO_CLOUDFLARE_RESCUE_DIR || DEFAULT_RESCUE_DIR,
    db: process.env.BETPRO_CLOUDFLARE_RESCUE_DB_PATH || DEFAULT_RESCUE_DB_PATH,
    sampleEvery: DEFAULT_SAMPLE_EVERY,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--rescue-dir' && argv[i + 1]) { args.rescueDir = argv[i + 1]; i += 1; }
    else if (argv[i] === '--db' && argv[i + 1]) { args.db = argv[i + 1]; i += 1; }
    else if (argv[i] === '--sample-every' && argv[i + 1]) { args.sampleEvery = Math.max(1, Number(argv[i + 1]) || DEFAULT_SAMPLE_EVERY); i += 1; }
  }
  return args;
}

/**
 * Compares one namespace's RAW records.jsonl against what actually landed in the rescue SQLite
 * database. Every RAW row must end up accounted for as exactly one of: MATCHED (SQLite has it with
 * the same hash/status), HASH_MISMATCH (present but different), or MISSING_FROM_SQLITE (never
 * imported). Nothing is allowed to just not appear in the tally.
 */
function reconcileNamespace(db, rescueDir, recordFilePath) {
  const records = readRecords(recordFilePath);
  const namespaceId = records[0]?.namespaceId;
  const lookup = db.prepare('SELECT value_hash, status FROM cloudflare_rescue_kv WHERE source_namespace_id = ? AND original_key = ?');
  let matched = 0, hashMismatch = 0, missingFromSqlite = 0;
  const problems = [];
  for (const record of records) {
    const row = lookup.get(record.namespaceId, record.key);
    if (!row) { missingFromSqlite += 1; problems.push({ key: record.key, issue: 'MISSING_FROM_SQLITE' }); continue; }
    if (row.status !== record.status || (record.sha256 && row.value_hash !== record.sha256)) {
      hashMismatch += 1; problems.push({ key: record.key, issue: 'HASH_OR_STATUS_MISMATCH', rawStatus: record.status, rawHash: record.sha256, sqliteStatus: row.status, sqliteHash: row.value_hash });
      continue;
    }
    matched += 1;
  }
  const accountedFor = records.length === matched + hashMismatch + missingFromSqlite; // every RAW row landed in exactly one bucket - a sanity check on this function itself, not on the migration
  // The actual Phase 8 pass/fail gate: EVERY row must be a clean match. Being merely "accounted
  // for" (tallied somewhere) is not enough - that would stay true even if every single row were a
  // mismatch, which is exactly the silent-success bug this function exists to prevent.
  const complete = accountedFor && hashMismatch === 0 && missingFromSqlite === 0;
  return { namespaceId, rawRecordCount: records.length, matched, hashMismatch, missingFromSqlite, problems: problems.slice(0, 50), accountedFor, complete };
}

/** Deterministic (never random) spot-check: re-hashes every Nth RAW value file and compares against both the manifest and SQLite. */
function sampleVerify(db, rescueDir, recordFilePath, sampleEvery) {
  const records = readRecords(recordFilePath).filter((r) => r.status === 'RECOVERED').sort((a, b) => a.key.localeCompare(b.key));
  const lookup = db.prepare('SELECT value, is_binary, value_hash FROM cloudflare_rescue_kv WHERE source_namespace_id = ? AND original_key = ?');
  let sampled = 0, ok = 0;
  const failures = [];
  for (let i = 0; i < records.length; i += sampleEvery) {
    const record = records[i];
    sampled += 1;
    const buffer = fs.readFileSync(path.join(rescueDir, record.valueFile));
    const actualHash = sha256Hex(buffer);
    const row = lookup.get(record.namespaceId, record.key);
    const sqliteBuffer = row ? (row.is_binary ? Buffer.from(row.value, 'base64') : Buffer.from(row.value, 'utf8')) : null;
    const sqliteHash = sqliteBuffer ? sha256Hex(sqliteBuffer) : null;
    if (actualHash === record.sha256 && sqliteHash === actualHash) ok += 1;
    else failures.push({ key: record.key, manifestHash: record.sha256, rawFileHash: actualHash, sqliteHash });
  }
  return { sampled, ok, failures };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(args.db)) {
    console.log(`[verify-cloudflare-rescue] BLOCKED: rescue database not found at ${args.db}. Run scripts/import-cloudflare-rescue.mjs first.`);
    process.exitCode = 3;
    return;
  }
  const db = openRescueDb(args.db);

  const integrity = db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check);
  const integrityOk = integrity.length === 1 && integrity[0] === 'ok';
  console.log(`[verify-cloudflare-rescue] PRAGMA integrity_check: ${integrityOk ? 'ok' : `FAILED: ${integrity.join(', ')}`}`);

  const recordFiles = listNamespaceRecordFiles(args.rescueDir);
  const namespaceResults = [];
  const sampleResults = [];
  for (const filePath of recordFiles) {
    const reconciliation = reconcileNamespace(db, args.rescueDir, filePath);
    namespaceResults.push(reconciliation);
    console.log(`[verify-cloudflare-rescue] ${reconciliation.namespaceId}: matched=${reconciliation.matched} hashMismatch=${reconciliation.hashMismatch} missing=${reconciliation.missingFromSqlite} complete=${reconciliation.complete}`);
    const sample = sampleVerify(db, args.rescueDir, filePath, args.sampleEvery);
    sampleResults.push({ namespaceId: reconciliation.namespaceId, ...sample });
    if (sample.failures.length) console.log(`[verify-cloudflare-rescue]   sample check: ${sample.ok}/${sample.sampled} ok, ${sample.failures.length} FAILED`);
  }

  const allComplete = namespaceResults.every((r) => r.complete);
  const allSamplesOk = sampleResults.every((r) => r.failures.length === 0);
  const verified = integrityOk && allComplete && allSamplesOk;

  const reportPath = path.join(args.rescueDir, 'reports', 'verification.json');
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, JSON.stringify({ generatedAt: new Date().toISOString(), integrityOk, integrity, namespaces: namespaceResults, samples: sampleResults, verified }, null, 2));

  db.close();
  console.log(`[verify-cloudflare-rescue] ${verified ? 'VERIFIED: RAW recovered rows == SQLite accounted rows for every namespace, zero silent differences.' : 'NOT VERIFIED: see ' + reportPath + ' for exact gaps.'}`);
  if (!verified) process.exitCode = 1;
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMainModule) {
  main().catch((err) => {
    console.error('[verify-cloudflare-rescue] FAILED:', text(err?.message || err));
    process.exitCode = 1;
  });
}

export { parseArgs, reconcileNamespace, sampleVerify };
