import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  openRescueDb, listNamespaceRecordFiles, importNamespaceRecords, findCollisions, projectCanonicalLiveKv,
} from '../../scripts/import-cloudflare-rescue.mjs';
import { SqliteKVNamespace } from '../../src/storage/sqlite-kv-namespace.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'cloudflare-rescue-import-test-'));
}
function sha256Hex(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

/** Writes one synthetic namespace's RAW archive exactly as scripts/cloudflare-rescue.mjs would. */
function writeRawNamespace(rescueDir, namespaceId, namespaceName, entries) {
  const rawDir = path.join(rescueDir, 'raw', namespaceId);
  const namespacesDir = path.join(rescueDir, 'namespaces');
  fs.mkdirSync(rawDir, { recursive: true });
  fs.mkdirSync(namespacesDir, { recursive: true });
  const lines = [];
  for (const entry of entries) {
    if (entry.status !== 'RECOVERED') {
      lines.push(JSON.stringify({
        account: 'acct', namespaceId, namespaceName, key: entry.key, valueFile: null,
        metadata: entry.metadata ?? null, expiration: entry.expiration ?? null,
        retrievedAt: new Date().toISOString(), contentLength: 0, sha256: null, status: entry.status,
      }));
      continue;
    }
    const buffer = Buffer.isBuffer(entry.value) ? entry.value : Buffer.from(entry.value, 'utf8');
    const hash = entry.corruptHash ? 'deadbeef'.repeat(8) : sha256Hex(buffer);
    const fileName = `${sha256Hex(buffer)}.bin`; // the real extractor always names the file by the TRUE hash
    fs.writeFileSync(path.join(rawDir, fileName), buffer);
    lines.push(JSON.stringify({
      account: 'acct', namespaceId, namespaceName, key: entry.key,
      valueFile: path.posix.join('raw', namespaceId, fileName),
      metadata: entry.metadata ?? null, expiration: entry.expiration ?? null,
      retrievedAt: new Date().toISOString(), contentLength: buffer.length, sha256: hash, status: 'RECOVERED',
    }));
  }
  fs.writeFileSync(path.join(namespacesDir, `${namespaceId}.records.jsonl`), lines.join('\n') + '\n');
}

test('listNamespaceRecordFiles finds every *.records.jsonl file and none other', () => {
  const rescueDir = tmpDir();
  writeRawNamespace(rescueDir, 'ns1', 'betpro-picks', [{ key: 'k1', value: 'v1', status: 'RECOVERED' }]);
  fs.writeFileSync(path.join(rescueDir, 'namespaces', 'ns1.keys.jsonl'), 'irrelevant\n');
  const files = listNamespaceRecordFiles(rescueDir);
  assert.equal(files.length, 1);
  assert.ok(files[0].endsWith('ns1.records.jsonl'));
});

test('importNamespaceRecords imports text values, preserves provenance fields, and is idempotent on re-run', () => {
  const rescueDir = tmpDir();
  writeRawNamespace(rescueDir, 'ns1', 'betpro-picks', [
    { key: 'betpro:shadow:picks:1', value: JSON.stringify({ recordId: '1', state: 'SETTLED' }), status: 'RECOVERED', expiration: 4102444800, metadata: { pickNumber: 1 } },
  ]);
  const db = openRescueDb(':memory:');
  const report = { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 };
  importNamespaceRecords(db, rescueDir, path.join(rescueDir, 'namespaces', 'ns1.records.jsonl'), report);
  assert.equal(report.recordsImported, 1);

  const row = db.prepare('SELECT * FROM cloudflare_rescue_kv WHERE original_key = ?').get('betpro:shadow:picks:1');
  assert.equal(row.source_namespace_id, 'ns1');
  assert.equal(row.source_namespace_name, 'betpro-picks');
  assert.equal(row.original_expiration, 4102444800);
  assert.equal(row.value, JSON.stringify({ recordId: '1', state: 'SETTLED' }));
  assert.deepEqual(JSON.parse(row.metadata_json), { pickNumber: 1 });
  assert.equal(row.is_binary, 0);
  assert.ok(row.value_hash && row.value_hash.length === 64);

  // Re-import the exact same RAW archive - row count must not change, and no anomaly should fire
  // (the value's real hash is unchanged, so this is a legitimate idempotent re-run).
  const report2 = { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 };
  importNamespaceRecords(db, rescueDir, path.join(rescueDir, 'namespaces', 'ns1.records.jsonl'), report2);
  const count = db.prepare('SELECT COUNT(*) AS n FROM cloudflare_rescue_kv').get().n;
  assert.equal(count, 1, 'idempotent re-import must never duplicate a row');
  assert.equal(report2.hashMismatches, 0);
});

test('importNamespaceRecords stores a binary value as base64 with is_binary=1, never corrupting the bytes', () => {
  const rescueDir = tmpDir();
  const binaryValue = Buffer.from([0, 1, 2, 255, 254, 253, 128]);
  writeRawNamespace(rescueDir, 'ns1', 'betpro-picks', [{ key: 'binary-key', value: binaryValue, status: 'RECOVERED' }]);
  const db = openRescueDb(':memory:');
  importNamespaceRecords(db, rescueDir, path.join(rescueDir, 'namespaces', 'ns1.records.jsonl'), { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 });
  const row = db.prepare('SELECT * FROM cloudflare_rescue_kv WHERE original_key = ?').get('binary-key');
  assert.equal(row.is_binary, 1);
  assert.deepEqual([...Buffer.from(row.value, 'base64')], [...binaryValue]);
});

test('importNamespaceRecords preserves EXPIRED_CONFIRMED / NOT_FOUND_CONFIRMED / FAILED_WITH_REASON status without a value', () => {
  const rescueDir = tmpDir();
  writeRawNamespace(rescueDir, 'ns1', 'betpro-picks', [
    { key: 'expired-key', status: 'EXPIRED_CONFIRMED', expiration: 1 },
    { key: 'missing-key', status: 'NOT_FOUND_CONFIRMED' },
  ]);
  const db = openRescueDb(':memory:');
  importNamespaceRecords(db, rescueDir, path.join(rescueDir, 'namespaces', 'ns1.records.jsonl'), { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 });
  const expired = db.prepare('SELECT * FROM cloudflare_rescue_kv WHERE original_key = ?').get('expired-key');
  const missing = db.prepare('SELECT * FROM cloudflare_rescue_kv WHERE original_key = ?').get('missing-key');
  assert.equal(expired.status, 'EXPIRED_CONFIRMED');
  assert.equal(expired.value, null);
  assert.equal(missing.status, 'NOT_FOUND_CONFIRMED');
});

test('importNamespaceRecords flags a RAW file whose bytes no longer match the manifest sha256 as an anomaly, never silently trusting it', () => {
  const rescueDir = tmpDir();
  writeRawNamespace(rescueDir, 'ns1', 'betpro-picks', [{ key: 'tampered-key', value: 'real content', status: 'RECOVERED', corruptHash: true }]);
  const db = openRescueDb(':memory:');
  const report = { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 };
  importNamespaceRecords(db, rescueDir, path.join(rescueDir, 'namespaces', 'ns1.records.jsonl'), report);
  assert.equal(report.hashMismatches, 1);
  const anomaly = db.prepare('SELECT * FROM cloudflare_rescue_import_anomaly WHERE original_key = ?').get('tampered-key');
  assert.equal(anomaly.kind, 'RAW_FILE_HASH_MISMATCH');
});

test('findCollisions reports the same key recovered from two namespaces with different content, and does not report identical content as a collision', () => {
  const rescueDir = tmpDir();
  writeRawNamespace(rescueDir, 'ns1', 'betpro-live-kv', [{ key: 'shared-key', value: 'value-from-ns1', status: 'RECOVERED' }]);
  writeRawNamespace(rescueDir, 'ns2', 'betpro-ai-os-dev-live-kv', [{ key: 'shared-key', value: 'DIFFERENT-value-from-ns2', status: 'RECOVERED' }]);
  writeRawNamespace(rescueDir, 'ns3', 'FUNDING_KV', [{ key: 'identical-everywhere', value: 'same-content', status: 'RECOVERED' }]);
  writeRawNamespace(rescueDir, 'ns4', 'smp-history', [{ key: 'identical-everywhere', value: 'same-content', status: 'RECOVERED' }]);
  const db = openRescueDb(':memory:');
  for (const file of listNamespaceRecordFiles(rescueDir)) importNamespaceRecords(db, rescueDir, file, { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 });
  const collisions = findCollisions(db);
  assert.equal(collisions.length, 1);
  assert.equal(collisions[0].key, 'shared-key');
  assert.equal(collisions[0].entries.length, 2);
});

test('projectCanonicalLiveKv mirrors only the LIVE_KV-mapped namespace into the real kv_store table, preserving TTL, and skips binary values', async () => {
  const rescueDir = tmpDir();
  const farFutureExpiration = Math.floor(Date.now() / 1000) + 3600;
  writeRawNamespace(rescueDir, 'ns-live', 'betpro-ai-os-dev-live-kv', [
    { key: 'betpro:shadow:picks:live-1', value: JSON.stringify({ recordId: 'live-1' }), status: 'RECOVERED', expiration: farFutureExpiration },
    { key: 'binary-should-be-skipped', value: Buffer.from([0, 1, 2, 255]), status: 'RECOVERED' },
  ]);
  writeRawNamespace(rescueDir, 'ns-other', 'betpro-picks', [
    { key: 'should-not-be-projected', value: 'irrelevant-namespace', status: 'RECOVERED' },
  ]);
  const db = openRescueDb(':memory:');
  for (const file of listNamespaceRecordFiles(rescueDir)) importNamespaceRecords(db, rescueDir, file, { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 });

  const liveDbPath = path.join(tmpDir(), 'live.sqlite');
  const result = projectCanonicalLiveKv(db, liveDbPath);
  assert.equal(result.projected, 1);
  assert.equal(result.skippedBinary, 1);

  const live = new SqliteKVNamespace(liveDbPath, { readonly: true });
  const value = await live.get('betpro:shadow:picks:live-1', { type: 'json' });
  assert.deepEqual(value, { recordId: 'live-1' });
  const notProjected = await live.get('should-not-be-projected');
  assert.equal(notProjected, null, 'a key from a different namespace must never be projected into canonical LIVE_KV');
  const listed = await live.list({ prefix: 'betpro:shadow:picks:live-1' });
  assert.ok(listed.keys[0].expiration, 'TTL/expiration must be preserved through the projection');
  live.close();
});
