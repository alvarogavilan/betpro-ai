import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { reconcileNamespace, sampleVerify } from '../../scripts/verify-cloudflare-rescue.mjs';
import { openRescueDb, importNamespaceRecords } from '../../scripts/import-cloudflare-rescue.mjs';

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'cloudflare-rescue-verify-test-')); }
function sha256Hex(value) { return crypto.createHash('sha256').update(value).digest('hex'); }

function writeRawNamespace(rescueDir, namespaceId, namespaceName, entries) {
  const rawDir = path.join(rescueDir, 'raw', namespaceId);
  const namespacesDir = path.join(rescueDir, 'namespaces');
  fs.mkdirSync(rawDir, { recursive: true });
  fs.mkdirSync(namespacesDir, { recursive: true });
  const lines = entries.map((entry) => {
    const buffer = Buffer.from(entry.value, 'utf8');
    const hash = sha256Hex(buffer);
    const fileName = `${hash}.bin`;
    fs.writeFileSync(path.join(rawDir, fileName), buffer);
    return JSON.stringify({
      account: 'acct', namespaceId, namespaceName, key: entry.key,
      valueFile: path.posix.join('raw', namespaceId, fileName),
      metadata: null, expiration: null, retrievedAt: new Date().toISOString(),
      contentLength: buffer.length, sha256: hash, status: 'RECOVERED',
    });
  });
  const filePath = path.join(namespacesDir, `${namespaceId}.records.jsonl`);
  fs.writeFileSync(filePath, lines.join('\n') + '\n');
  return filePath;
}

test('reconcileNamespace reports complete=true when every RAW row lands in SQLite with a matching hash', () => {
  const rescueDir = tmpDir();
  const filePath = writeRawNamespace(rescueDir, 'ns1', 'betpro-picks', [
    { key: 'k1', value: 'value-1' }, { key: 'k2', value: 'value-2' },
  ]);
  const db = openRescueDb(':memory:');
  importNamespaceRecords(db, rescueDir, filePath, { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 });
  const result = reconcileNamespace(db, rescueDir, filePath);
  assert.equal(result.complete, true);
  assert.equal(result.matched, 2);
  assert.equal(result.missingFromSqlite, 0);
  assert.equal(result.hashMismatch, 0);
});

test('reconcileNamespace flags a RAW row that never made it into SQLite as MISSING_FROM_SQLITE, never silently passing', () => {
  const rescueDir = tmpDir();
  const filePath = writeRawNamespace(rescueDir, 'ns1', 'betpro-picks', [{ key: 'never-imported', value: 'x' }]);
  const db = openRescueDb(':memory:'); // deliberately never imported
  const result = reconcileNamespace(db, rescueDir, filePath);
  assert.equal(result.complete, false);
  assert.equal(result.missingFromSqlite, 1);
  assert.equal(result.problems[0].issue, 'MISSING_FROM_SQLITE');
});

test('reconcileNamespace flags a row whose SQLite hash diverges from the RAW manifest hash', () => {
  const rescueDir = tmpDir();
  const filePath = writeRawNamespace(rescueDir, 'ns1', 'betpro-picks', [{ key: 'k1', value: 'original' }]);
  const db = openRescueDb(':memory:');
  importNamespaceRecords(db, rescueDir, filePath, { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 });
  // Simulate SQLite drift after import (e.g. a hand edit) - reconciliation must catch it.
  db.prepare('UPDATE cloudflare_rescue_kv SET value_hash = ? WHERE original_key = ?').run('0'.repeat(64), 'k1');
  const result = reconcileNamespace(db, rescueDir, filePath);
  assert.equal(result.complete, false);
  assert.equal(result.hashMismatch, 1);
});

test('sampleVerify deterministically re-hashes every Nth recovered value and catches a corrupted RAW file', () => {
  const rescueDir = tmpDir();
  const entries = Array.from({ length: 10 }, (_, i) => ({ key: `k${String(i).padStart(2, '0')}`, value: `value-${i}` }));
  const filePath = writeRawNamespace(rescueDir, 'ns1', 'betpro-picks', entries);
  const db = openRescueDb(':memory:');
  importNamespaceRecords(db, rescueDir, filePath, { recordsSeen: 0, recordsImported: 0, hashMismatches: 0 });

  const clean = sampleVerify(db, rescueDir, filePath, 3);
  assert.equal(clean.failures.length, 0);
  assert.ok(clean.sampled >= 3);

  // Corrupt one RAW file on disk after the fact (bit rot / accidental edit) - the sampler must catch it.
  const records = JSON.parse(`[${fs.readFileSync(filePath, 'utf8').trim().split('\n').join(',')}]`);
  const target = records.find((r) => r.key === 'k00');
  fs.writeFileSync(path.join(rescueDir, target.valueFile), 'CORRUPTED');
  const corrupted = sampleVerify(db, rescueDir, filePath, 3);
  assert.ok(corrupted.failures.some((f) => f.key === 'k00'));
});
