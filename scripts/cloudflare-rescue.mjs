#!/usr/bin/env node
// Read-only Cloudflare Workers KV rescue extractor.
//
// Rescues every BetPro-related Workers KV namespace (keys + values + metadata
// + TTL) out of Cloudflare into a local, immutable RAW archive under
// cloudflare-rescue/, so it can later be imported into the standalone SQLite
// storage (scripts/import-cloudflare-rescue.mjs) without depending on
// Cloudflare being reachable ever again. Built during the Cloudflare cost
// incident (case #02331941) while account automation stays fully paused -
// this tool only ever performs GET requests against the Workers KV Storage
// API; it cannot write, delete, or reactivate anything in the account.
//
// Usage:
//   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/cloudflare-rescue.mjs
//   node scripts/cloudflare-rescue.mjs --list-only          (Phase 1: inventory + cost estimate only)
//   node scripts/cloudflare-rescue.mjs --confirm-full-extraction   (Phase 2: also download every value)
//   node scripts/cloudflare-rescue.mjs --out <dir>           (default: cloudflare-rescue/)
//   node scripts/cloudflare-rescue.mjs --concurrency <n>     (default: 5)
//
// See docs/CLOUDFLARE_RESCUE.md for the full runbook, manifest schema, and
// what "MIGRATION VERIFIED" vs "BLOCKED_BY_CREDENTIAL" mean for this tool.
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const CF_API_BASE = 'https://api.cloudflare.com/client/v4';
const DEFAULT_OUT_DIR = 'cloudflare-rescue';
const DEFAULT_CONCURRENCY = 5;
const NAMESPACE_LIST_PER_PAGE = 50;
const KEY_LIST_LIMIT = 1000; // Cloudflare's documented max per List-Keys page.
const MAX_RETRIES = 6;
const RETRY_BASE_DELAY_MS = 1000;
const RETRY_MAX_DELAY_MS = 30_000;
// Published Workers KV pricing (read/list operations), used only to print an
// approximate cost estimate before a mass extraction - not a live quote.
// Verify against the account's actual current plan before trusting this number.
const USD_PER_MILLION_READ_OPS = 0.50;

// Namespace *titles* the CEO identified from the Cloudflare dashboard. Not
// treated as the only possible BetPro namespaces - see classifyNamespace().
const KNOWN_BETPRO_NAMESPACE_NAMES = new Set([
  'betpro-ai-os-dev-live-kv', 'betpro-live-kv', 'BETPRO_MEMORY', 'betpro-picks', 'FUNDING_KV', 'smp-history'
]);
const LIVE_KV_CANONICAL_NAMESPACE_NAME = 'betpro-ai-os-dev-live-kv';
const BETPRO_NAME_HINT_PATTERN = /betpro|smp[-_]?history|funding[-_]?kv|shadow|picks|live[-_]?kv/i;

function text(value) { return String(value ?? '').trim(); }
function sha256Hex(bufferOrString) { return crypto.createHash('sha256').update(bufferOrString).digest('hex'); }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function nowIso() { return new Date().toISOString(); }

function parseArgs(argv) {
  const args = {
    out: DEFAULT_OUT_DIR,
    concurrency: DEFAULT_CONCURRENCY,
    listOnly: false,
    confirmFullExtraction: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out' && argv[i + 1]) { args.out = argv[i + 1]; i += 1; }
    else if (arg === '--concurrency' && argv[i + 1]) { args.concurrency = Math.max(1, Number(argv[i + 1]) || DEFAULT_CONCURRENCY); i += 1; }
    else if (arg === '--list-only') { args.listOnly = true; }
    else if (arg === '--confirm-full-extraction') { args.confirmFullExtraction = true; }
    else if (/^--token[=]?/.test(arg) || /^--api-key[=]?/.test(arg) || /^--secret[=]?/.test(arg)) {
      // Rule: "aceptar credenciales exclusivamente mediante variables de entorno" - a credential
      // passed as a CLI arg would land in shell history and `ps`, so this is a hard refusal, not
      // a warning.
      throw new DangerousConfigError(`Refusing to accept a credential via CLI argument (${arg.split('=')[0]}). Set CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID as environment variables instead.`);
    }
  }
  return args;
}

class DangerousConfigError extends Error {}

/** Confirms the raw-archive output directory can never be accidentally committed. */
function assertOutputDirIsIgnored(outDir) {
  try {
    // A directory-only gitignore pattern (e.g. "cloudflare-rescue/") only matches when git can
    // tell the checked path IS a directory - either because it already exists on disk, or because
    // the path itself carries a trailing slash. The output dir usually doesn't exist yet on a
    // first run, so the trailing slash is added explicitly rather than relying on mkdir order.
    const asDirectory = `${outDir.replace(/\/+$/, '')}/`;
    execFileSync('git', ['check-ignore', '-q', asDirectory], { cwd: process.cwd() });
    return true; // exit 0 = ignored
  } catch (error) {
    if (error?.status === 1) {
      throw new DangerousConfigError(
        `Refusing to run: "${outDir}" is not covered by .gitignore. Real BetPro data (and possibly ` +
        `secrets embedded in stored values) would be one \`git add -A\` away from being committed. ` +
        `Add "${outDir}/" to .gitignore first (see scripts/cloudflare-rescue.mjs's own .gitignore entry).`
      );
    }
    // git itself unavailable/not a repo - fail closed rather than silently proceeding unchecked.
    throw new DangerousConfigError(`Refusing to run: could not verify "${outDir}" is gitignored (${text(error?.message || error)}).`);
  }
}

function credentialsFromEnv() {
  const apiToken = text(process.env.CLOUDFLARE_API_TOKEN);
  const accountId = text(process.env.CLOUDFLARE_ACCOUNT_ID);
  return { apiToken, accountId, present: Boolean(apiToken && accountId) };
}

/** Classifies a namespace by its Cloudflare title - see docs/CLOUDFLARE_RESCUE.md for the full taxonomy. */
function classifyNamespaceName(title) {
  if (KNOWN_BETPRO_NAMESPACE_NAMES.has(title)) return 'MUST_MIGRATE';
  if (BETPRO_NAME_HINT_PATTERN.test(title)) return 'MUST_MIGRATE';
  return 'UNKNOWN_REQUIRES_VERIFICATION';
}

/**
 * Thin, retrying, read-only Cloudflare REST client. `fetchImpl` is
 * injectable so tests never touch the real network (see
 * tests/storage/cloudflare-rescue.test.js).
 */
function makeClient({ apiToken, fetchImpl = fetch, onRetry = () => {}, sleepImpl = sleep }) {
  async function request(urlPath, { raw = false } = {}) {
    const url = `${CF_API_BASE}${urlPath}`;
    let attempt = 0;
    for (;;) {
      attempt += 1;
      let response;
      try {
        response = await fetchImpl(url, {
          method: 'GET',
          headers: { authorization: `Bearer ${apiToken}` },
        });
      } catch (networkError) {
        if (attempt > MAX_RETRIES) throw new Error(`network error after ${MAX_RETRIES} retries: ${text(networkError?.message || networkError)}`);
        onRetry({ urlPath, attempt, reason: 'NETWORK_ERROR' });
        await sleepImpl(backoffMs(attempt));
        continue;
      }
      if (response.status === 429 || (response.status >= 500 && response.status <= 599)) {
        if (attempt > MAX_RETRIES) {
          const body = await response.text().catch(() => '');
          throw new Error(`Cloudflare API ${response.status} after ${MAX_RETRIES} retries for ${urlPath}: ${body.slice(0, 300)}`);
        }
        const retryAfterHeader = Number(response.headers?.get?.('retry-after'));
        const delayMs = Number.isFinite(retryAfterHeader) && retryAfterHeader > 0 ? retryAfterHeader * 1000 : backoffMs(attempt);
        onRetry({ urlPath, attempt, reason: `HTTP_${response.status}` });
        await sleepImpl(delayMs);
        continue;
      }
      if (response.status === 404) return { ok: false, status: 404, notFound: true };
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new Error(`Cloudflare API ${response.status} for ${urlPath}: ${body.slice(0, 300)}`);
      }
      if (raw) {
        const buffer = Buffer.from(await response.arrayBuffer());
        return { ok: true, status: response.status, buffer, contentType: response.headers?.get?.('content-type') || null };
      }
      const json = await response.json();
      return { ok: true, status: response.status, json };
    }
  }
  return { request };
}

function backoffMs(attempt) {
  const base = Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_DELAY_MS * 2 ** (attempt - 1));
  // Full jitter (AWS-style): spreads retries out so concurrent workers don't all retry in lockstep.
  return Math.floor(Math.random() * base);
}

/** Lists every KV namespace visible to the token, across all pages. */
async function listAllNamespaces(client, accountId) {
  const namespaces = [];
  let page = 1;
  for (;;) {
    const result = await client.request(`/accounts/${accountId}/storage/kv/namespaces?page=${page}&per_page=${NAMESPACE_LIST_PER_PAGE}`);
    const batch = Array.isArray(result.json?.result) ? result.json.result : [];
    namespaces.push(...batch);
    const info = result.json?.result_info;
    if (!info || page * NAMESPACE_LIST_PER_PAGE >= Number(info.total_count || 0) || batch.length === 0) break;
    page += 1;
  }
  return namespaces;
}

/** Lists every key in one namespace, across all cursor pages, resuming from a saved cursor. */
async function listAllKeys(client, accountId, namespaceId, { cursor = null, onPage = () => {} } = {}) {
  const keys = [];
  let nextCursor = cursor;
  for (;;) {
    const qs = new URLSearchParams({ limit: String(KEY_LIST_LIMIT) });
    if (nextCursor) qs.set('cursor', nextCursor);
    const result = await client.request(`/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/keys?${qs}`);
    const batch = Array.isArray(result.json?.result) ? result.json.result : [];
    keys.push(...batch);
    nextCursor = result.json?.result_info?.cursor || null;
    onPage({ batch, cursor: nextCursor, totalSoFar: keys.length });
    if (!nextCursor || batch.length === 0) break;
  }
  return keys;
}

/** Downloads one key's raw value. Returns null (not an error) on a real, confirmed 404. */
async function readValue(client, accountId, namespaceId, keyName) {
  const encoded = encodeURIComponent(keyName);
  const result = await client.request(`/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/${encoded}`, { raw: true });
  if (result.notFound) return null;
  return { buffer: result.buffer, contentType: result.contentType };
}

/** Bounded-concurrency async pool - no external dependency needed for this. */
async function runPool(items, limit, worker) {
  let cursor = 0;
  const results = new Array(items.length);
  async function runOne() {
    for (;;) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runOne));
  return results;
}

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }
function readJsonIfExists(filePath, fallback) {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { return fallback; }
}
function writeJsonAtomic(filePath, value) {
  ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, filePath);
}
function appendJsonl(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.appendFileSync(filePath, `${JSON.stringify(value)}\n`);
}
function readJsonlKeyedBy(filePath, keyField) {
  const seen = new Map();
  if (!fs.existsSync(filePath)) return seen;
  const lines = fs.readFileSync(filePath, 'utf8').split('\n').filter(Boolean);
  for (const line of lines) {
    try {
      const record = JSON.parse(line);
      seen.set(record[keyField], record);
    } catch { /* a partial last line from an interrupted run - ignore it, it will be re-written */ }
  }
  return seen;
}

const dirs = (outDir) => ({
  root: outDir,
  namespaces: path.join(outDir, 'namespaces'),
  raw: path.join(outDir, 'raw'),
  checkpoints: path.join(outDir, 'checkpoints'),
  reports: path.join(outDir, 'reports'),
});

/**
 * Phase 1 (inventory) + Phase 2 (key listing) for one namespace. Resumable:
 * re-running picks up from the saved cursor instead of re-listing from zero.
 */
async function inventoryNamespace(client, accountId, namespace, paths) {
  const checkpointPath = path.join(paths.checkpoints, `${namespace.id}.list.json`);
  const keysPath = path.join(paths.namespaces, `${namespace.id}.keys.jsonl`);
  const checkpoint = readJsonIfExists(checkpointPath, { cursor: null, complete: false, keysListed: 0 });
  if (checkpoint.complete) return { keysListed: checkpoint.keysListed, resumedFromCheckpoint: true };

  // A resumed run must not duplicate already-appended lines from a prior partial pass - start the
  // keys file fresh only when there is no cursor yet (first run), otherwise keep appending past
  // what the checkpoint already accounts for.
  if (!checkpoint.cursor && fs.existsSync(keysPath)) fs.rmSync(keysPath);

  // Each page's keys are written to disk BEFORE the checkpoint advances past it - so an
  // interruption between the two can at worst cause one page to be re-listed (and its keys
  // appended twice) on resume, never a page silently vanishing while the checkpoint still claims
  // it was listed. The resulting duplicate lines, if any, are exactly what extractNamespaceValues's
  // `duplicateKeys` count is for - never a silent loss.
  let keysListedSoFar = checkpoint.keysListed;
  await listAllKeys(client, accountId, namespace.id, {
    cursor: checkpoint.cursor,
    onPage: ({ batch, cursor }) => {
      for (const key of batch) appendJsonl(keysPath, { name: key.name, expiration: key.expiration ?? null, metadata: key.metadata ?? null });
      keysListedSoFar += batch.length;
      writeJsonAtomic(checkpointPath, { cursor, complete: false, keysListed: keysListedSoFar });
    },
  });
  writeJsonAtomic(checkpointPath, { cursor: null, complete: true, keysListed: keysListedSoFar });
  return { keysListed: keysListedSoFar, resumedFromCheckpoint: false };
}

/**
 * Phase 2 continued: downloads every listed key's value for one namespace.
 * Resumable via the records.jsonl file itself (already-recorded keys are
 * skipped, never re-downloaded or re-hashed).
 */
async function extractNamespaceValues(client, accountId, namespace, paths, { concurrency, onProgress = () => {} }) {
  const keysPath = path.join(paths.namespaces, `${namespace.id}.keys.jsonl`);
  const recordsPath = path.join(paths.namespaces, `${namespace.id}.records.jsonl`);
  const rawDir = path.join(paths.raw, namespace.id);
  ensureDir(rawDir);

  const allKeys = fs.existsSync(keysPath)
    ? fs.readFileSync(keysPath, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
    : [];
  const alreadyDone = readJsonlKeyedBy(recordsPath, 'key');
  const pending = allKeys.filter((k) => !alreadyDone.has(k.name));

  const report = {
    namespaceId: namespace.id, namespaceName: namespace.title,
    keysListed: allKeys.length, valuesRequested: allKeys.length,
    valuesRecovered: alreadyDone.size, missing: 0, expiredDuringMigration: 0,
    failures: [], retries: 0, bytesRecovered: 0, duplicateKeys: 0,
  };
  for (const record of alreadyDone.values()) report.bytesRecovered += Number(record.contentLength) || 0;

  const seenNames = new Set(allKeys.map((k) => k.name));
  report.duplicateKeys = allKeys.length - seenNames.size;

  await runPool(pending, concurrency, async (key) => {
    let outcome;
    try {
      const nowMs = Date.now();
      // key.expiration===null means "no TTL was ever set" - Number(null) is 0 (finite!), so this
      // must be checked explicitly, or every never-expiring key would be misreported as expired.
      const expirationMs = key.expiration === null || key.expiration === undefined ? null : Number(key.expiration) * 1000;
      const expiredAlready = Number.isFinite(expirationMs) && expirationMs <= nowMs;
      const value = await readValue(client, accountId, namespace.id, key.name);
      if (value === null) {
        outcome = expiredAlready ? 'EXPIRED_CONFIRMED' : 'NOT_FOUND_CONFIRMED';
      } else {
        const hash = sha256Hex(value.buffer);
        const rawFileName = `${hash}.bin`;
        fs.writeFileSync(path.join(rawDir, rawFileName), value.buffer);
        appendJsonl(recordsPath, {
          account: accountId, namespaceId: namespace.id, namespaceName: namespace.title,
          key: key.name, valueFile: path.posix.join('raw', namespace.id, rawFileName),
          metadata: key.metadata ?? null, expiration: key.expiration ?? null,
          retrievedAt: nowIso(), contentLength: value.buffer.length, contentType: value.contentType,
          sha256: hash, status: 'RECOVERED',
        });
        report.valuesRecovered += 1;
        report.bytesRecovered += value.buffer.length;
        outcome = 'RECOVERED';
      }
      if (outcome !== 'RECOVERED') {
        appendJsonl(recordsPath, {
          account: accountId, namespaceId: namespace.id, namespaceName: namespace.title,
          key: key.name, valueFile: null, metadata: key.metadata ?? null, expiration: key.expiration ?? null,
          retrievedAt: nowIso(), contentLength: 0, sha256: null, status: outcome,
        });
        if (outcome === 'EXPIRED_CONFIRMED') report.expiredDuringMigration += 1;
        else report.missing += 1;
      }
    } catch (error) {
      report.failures.push({ key: key.name, reason: text(error?.message || error) });
      appendJsonl(recordsPath, {
        account: accountId, namespaceId: namespace.id, namespaceName: namespace.title,
        key: key.name, valueFile: null, metadata: key.metadata ?? null, expiration: key.expiration ?? null,
        retrievedAt: nowIso(), contentLength: 0, sha256: null, status: 'FAILED_WITH_REASON', reason: text(error?.message || error),
      });
    }
    onProgress();
  });

  return report;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  assertOutputDirIsIgnored(args.out);
  const paths = dirs(args.out);
  ensureDir(paths.root);

  const creds = credentialsFromEnv();
  if (!creds.present) {
    console.log('[cloudflare-rescue] BLOCKED_BY_CREDENTIAL: CLOUDFLARE_API_TOKEN and/or CLOUDFLARE_ACCOUNT_ID are not set in this environment.');
    console.log('[cloudflare-rescue] Nothing else about this tool is missing - it is fully built and tested (see tests/storage/cloudflare-rescue.test.js).');
    console.log('[cloudflare-rescue] Human action needed: create a Cloudflare API token scoped to "Workers KV Storage: Read" only, for this account, and set it as CLOUDFLARE_API_TOKEN (plus CLOUDFLARE_ACCOUNT_ID) as environment variables in the environment that will run this script - never in chat, never in a committed file.');
    process.exitCode = 3;
    return;
  }

  const retries = { count: 0 };
  const client = makeClient({ apiToken: creds.apiToken, onRetry: () => { retries.count += 1; } });

  console.log('[cloudflare-rescue] Discovering all KV namespaces on this account (read-only)...');
  const namespaces = await listAllNamespaces(client, creds.accountId);
  const classified = namespaces.map((ns) => ({ id: ns.id, title: ns.title, classification: classifyNamespaceName(ns.title) }));
  const betproNamespaces = classified.filter((ns) => ns.classification === 'MUST_MIGRATE');
  const unknownNamespaces = classified.filter((ns) => ns.classification === 'UNKNOWN_REQUIRES_VERIFICATION');

  console.log(`[cloudflare-rescue] Found ${namespaces.length} namespace(s) total: ${betproNamespaces.length} classified MUST_MIGRATE, ${unknownNamespaces.length} UNKNOWN_REQUIRES_VERIFICATION.`);
  for (const ns of classified) console.log(`  - ${ns.title} (${ns.id}): ${ns.classification}`);

  console.log('[cloudflare-rescue] Phase 1: listing every key in every MUST_MIGRATE namespace...');
  const inventory = [];
  for (const ns of betproNamespaces) {
    const result = await inventoryNamespace(client, creds.accountId, ns, paths);
    inventory.push({ ...ns, ...result });
    console.log(`  - ${ns.title}: ${result.keysListed} keys listed${result.resumedFromCheckpoint ? ' (already complete, resumed from checkpoint)' : ''}`);
  }

  const totalKeys = inventory.reduce((sum, ns) => sum + ns.keysListed, 0);
  const estimatedUsd = (totalKeys / 1_000_000) * USD_PER_MILLION_READ_OPS;
  writeJsonAtomic(path.join(paths.root, 'manifest.json'), {
    generatedAt: nowIso(), account: creds.accountId,
    namespacesDiscovered: classified,
    mustMigrate: inventory.map((ns) => ({ id: ns.id, title: ns.title, keysListed: ns.keysListed })),
    totalKeysAcrossMustMigrate: totalKeys,
    costEstimate: { totalValueReadsNeeded: totalKeys, approxUsdAtPublishedListRate: Number(estimatedUsd.toFixed(4)), note: 'Based on published Workers KV read-op pricing; verify against the account\'s current plan. List requests already performed are comparatively few (one per 1000 keys).' },
  });

  console.log(`[cloudflare-rescue] Cost estimate for downloading all ${totalKeys} values: ~$${estimatedUsd.toFixed(4)} at published per-read pricing (verify against your plan).`);

  if (!args.confirmFullExtraction || args.listOnly) {
    console.log('[cloudflare-rescue] STOPPING before mass value extraction (Phase 1 inventory only).');
    console.log('[cloudflare-rescue] Re-run with --confirm-full-extraction once the cost estimate above is acceptable.');
    return;
  }

  console.log(`[cloudflare-rescue] Phase 2: downloading all ${totalKeys} values (concurrency=${args.concurrency})...`);
  const reports = [];
  for (const ns of betproNamespaces) {
    let done = 0;
    const report = await extractNamespaceValues(client, creds.accountId, ns, paths, {
      concurrency: args.concurrency,
      onProgress: () => { done += 1; if (done % 500 === 0) console.log(`  - ${ns.title}: ${done} values processed this run...`); },
    });
    report.retries = retries.count;
    writeJsonAtomic(path.join(paths.reports, `${ns.id}.json`), report);
    reports.push(report);
    console.log(`  - ${ns.title}: recovered=${report.valuesRecovered}/${report.keysListed}, missing=${report.missing}, expired=${report.expiredDuringMigration}, failed=${report.failures.length}`);
  }

  const summary = {
    generatedAt: nowIso(),
    namespaces: reports.map((r) => ({ namespaceId: r.namespaceId, namespaceName: r.namespaceName, keysListed: r.keysListed, valuesRecovered: r.valuesRecovered, missing: r.missing, expiredDuringMigration: r.expiredDuringMigration, failures: r.failures.length, bytesRecovered: r.bytesRecovered })),
    complete: reports.every((r) => r.keysListed === r.valuesRecovered + r.missing + r.expiredDuringMigration + r.failures.length),
  };
  writeJsonAtomic(path.join(paths.reports, 'summary.json'), summary);
  console.log(`[cloudflare-rescue] DONE. complete=${summary.complete}. See ${path.join(paths.reports, 'summary.json')}`);
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMainModule) {
  main().catch((err) => {
    if (err instanceof DangerousConfigError) {
      console.error(`[cloudflare-rescue] REFUSING TO RUN: ${err.message}`);
      process.exitCode = 2;
      return;
    }
    console.error('[cloudflare-rescue] FAILED:', text(err?.message || err));
    process.exitCode = 1;
  });
}

export {
  parseArgs, DangerousConfigError, assertOutputDirIsIgnored, credentialsFromEnv,
  classifyNamespaceName, makeClient, listAllNamespaces, listAllKeys, readValue,
  runPool, inventoryNamespace, extractNamespaceValues, dirs, backoffMs,
  KNOWN_BETPRO_NAMESPACE_NAMES, LIVE_KV_CANONICAL_NAMESPACE_NAME,
};
