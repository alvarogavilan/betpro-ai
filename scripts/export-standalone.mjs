#!/usr/bin/env node
// Produces a portable JSON export of BetPro AI's standalone data:
// candidates, Shadow Ledger, results, and audit records - the categories
// requested for P0-10. Contains NO API keys, NO admin token, NO Telegram
// token, NO secrets: those live only in process.env/.env and are never
// written into LIVE_KV/SQLite in the first place (confirmed by the P0-3
// write-path audit in docs/STANDALONE_PRODUCTION.md), and this script
// additionally redacts any row whose value looks secret-shaped as a
// defense-in-depth measure, in case that invariant is ever violated.
//
// Usage: npm run export:standalone
//        node scripts/export-standalone.mjs [--out <file>]
'use strict';

import path from 'node:path';
import fs from 'node:fs';
import { SqliteKVNamespace } from '../src/storage/sqlite-kv-namespace.js';

// Prefixes covering candidates / Shadow Ledger / results / audit, taken
// from the real key names the pipeline itself already uses (see
// src/operations/*.js - e.g. SHADOW_PREFIX='betpro:shadow:picks:' in
// duplicate-pending-pick-cleanup.js, live-direct-publication-policy.js,
// qualified-prematch-auto-publication.js, settlement-operational-status.js).
const EXPORT_PREFIXES = [
  { category: 'shadow_ledger_and_candidates', prefix: 'betpro:shadow:picks:' },
  { category: 'live_audit', prefix: 'betpro:live-audit:v1:' },
  { category: 'ceo_live_feedback_candidates', prefix: 'betpro:ceo:live-feedback:candidate:v1:' },
  { category: 'ceo_manual_live_candidates', prefix: 'betpro:ceo:manual-live:candidate:v1:' },
  { category: 'scheduler_status', prefix: 'scheduler:' },
];

// Operational housekeeping rows that are not user-facing data (the scan
// lock, write-budget/readiness probes) - excluded from the export on
// purpose, it is not "candidates/ledger/results/audit".
const EXCLUDED_EXACT_KEYS = new Set(['betpro:standalone:scan-lock:v1', 'betpro:standalone:readiness-probe:v1']);

// Defense-in-depth: even though secrets never belong in KV data (they live
// in process.env only), refuse to export anything that LOOKS like a
// token/key/secret if it were ever accidentally written.
const SECRET_LOOKING_KEY_PATTERN = /token|secret|api[_-]?key|password|authorization/i;
const SECRET_LOOKING_VALUE_PATTERN = /^[A-Za-z0-9_-]{24,}$/;

function redactIfSecretShaped(key, value) {
  if (SECRET_LOOKING_KEY_PATTERN.test(key)) return '[REDACTED:key-name-secret-shaped]';
  if (typeof value === 'string' && SECRET_LOOKING_VALUE_PATTERN.test(value)) return '[REDACTED:value-secret-shaped]';
  return value;
}

function redactDeep(key, value, depth = 0) {
  if (depth > 6) return value;
  if (value && typeof value === 'object') {
    if (Array.isArray(value)) return value.map((item) => redactDeep(key, item, depth + 1));
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_LOOKING_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED:field-name-secret-shaped]';
      } else {
        out[k] = redactDeep(k, v, depth + 1);
      }
    }
    return out;
  }
  return redactIfSecretShaped(key, value);
}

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

async function collectPrefix(store, prefix) {
  const rows = [];
  let cursor;
  do {
    const page = await store.list({ prefix, limit: 1000, cursor });
    for (const item of page?.keys || []) {
      if (EXCLUDED_EXACT_KEYS.has(item.name)) continue;
      const raw = await store.get(item.name);
      if (raw === null || raw === undefined) continue;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = raw; // not JSON - export as a redacted string
      }
      rows.push({ key: item.name, value: redactDeep(item.name, parsed) });
    }
    cursor = page?.list_complete === false ? page?.cursor : undefined;
  } while (cursor);
  return rows;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dbPath = process.env.BETPRO_SQLITE_PATH || path.resolve(process.cwd(), 'data/betpro-standalone.sqlite');
  const outPath = args.out || path.resolve(process.cwd(), `betpro-standalone-export-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);

  console.log(`[export] source db: ${dbPath}`);
  if (!fs.existsSync(dbPath)) {
    console.log('[export] no database file yet at that path - nothing has been persisted; exporting an empty (valid) document.');
  }
  const store = new SqliteKVNamespace(dbPath, { readonly: fs.existsSync(dbPath) });

  const categories = {};
  let totalRows = 0;
  for (const { category, prefix } of EXPORT_PREFIXES) {
    const rows = await collectPrefix(store, prefix);
    categories[category] = rows;
    totalRows += rows.length;
    console.log(`[export] ${category} (prefix "${prefix}"): ${rows.length} rows`);
  }
  store.close();

  const exportDoc = {
    exportedAt: new Date().toISOString(),
    source: 'betpro-ai-standalone',
    version: 'betpro-standalone-export-v1',
    totalRows,
    categories,
    excludes: ['API keys', 'admin token', 'Telegram bot token', 'any other secret - none of these are ever stored in LIVE_KV; see docs/STANDALONE_PRODUCTION.md P0-3'],
  };

  fs.writeFileSync(outPath, JSON.stringify(exportDoc, null, 2));

  // Self-check: scan the file we just wrote for anything that still looks
  // like a real secret, so the export never silently ships one.
  const written = fs.readFileSync(outPath, 'utf8');
  const suspicious = written.match(/[0-9]{8,10}:[A-Za-z0-9_-]{30,}/) // Telegram bot token shape
    || written.match(/\bBearer\s+[A-Za-z0-9._-]{20,}/i);
  if (suspicious) {
    console.error('[export] REFUSING TO SHIP: the written export still contains a secret-shaped value:', suspicious[0].slice(0, 12) + '...');
    fs.rmSync(outPath, { force: true });
    process.exitCode = 1;
    return;
  }

  console.log(`[export] DONE: ${outPath} (${totalRows} rows, zero secrets)`);
}

main().catch((err) => {
  console.error('[export] FAILED:', err?.message || err);
  process.exitCode = 1;
});
