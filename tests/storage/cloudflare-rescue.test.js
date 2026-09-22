import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  parseArgs, DangerousConfigError, assertOutputDirIsIgnored, credentialsFromEnv,
  classifyNamespaceName, makeClient, listAllNamespaces, listAllKeys, readValue,
  runPool, inventoryNamespace, extractNamespaceValues, dirs,
} from '../../scripts/cloudflare-rescue.mjs';

// All fixtures below simulate the real Cloudflare Workers KV Storage REST API shape
// (https://api.cloudflare.com/client/v4/accounts/:account_id/storage/kv/namespaces...)
// entirely in-memory - this tool must be fully testable without ever touching the
// real network, since this sandbox's egress to api.cloudflare.com is policy-blocked.

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  const headerMap = new Map(Object.entries({ 'content-type': 'application/json', ...headers }));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headerMap.get(name.toLowerCase()) ?? null },
    json: async () => body,
    text: async () => JSON.stringify(body),
    arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer,
  };
}
function rawResponse(buffer, { status = 200, contentType = 'application/octet-stream' } = {}) {
  const headerMap = new Map([['content-type', contentType]]);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headerMap.get(name.toLowerCase()) ?? null },
    arrayBuffer: async () => Buffer.isBuffer(buffer) ? buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) : new TextEncoder().encode(String(buffer)).buffer,
    text: async () => String(buffer),
  };
}

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'cloudflare-rescue-test-'));
}

// Real backoff (up to 30s, jittered) would make retry tests slow and flaky under a time budget -
// every retry test below injects this instant no-op instead of the real timer-based sleep.
const instantSleep = () => Promise.resolve();

test('parseArgs refuses a credential passed via CLI argument', () => {
  assert.throws(() => parseArgs(['--token=abc123']), DangerousConfigError);
  assert.throws(() => parseArgs(['--api-key', 'xyz']), DangerousConfigError);
});

test('parseArgs accepts the documented flags', () => {
  const args = parseArgs(['--out', '/tmp/x', '--concurrency', '3', '--confirm-full-extraction']);
  assert.equal(args.out, '/tmp/x');
  assert.equal(args.concurrency, 3);
  assert.equal(args.confirmFullExtraction, true);
});

test('assertOutputDirIsIgnored refuses when the output directory is not gitignored', () => {
  const dir = tmpDir();
  // A plain tmp dir outside this git repo has no .gitignore covering it - git check-ignore exits 1.
  assert.throws(() => assertOutputDirIsIgnored(path.join(dir, 'not-ignored')), DangerousConfigError);
});

test('assertOutputDirIsIgnored passes for the repo\'s own cloudflare-rescue/ entry', () => {
  // This repo's real .gitignore (edited alongside this test) must cover the real default output dir.
  assert.doesNotThrow(() => assertOutputDirIsIgnored('cloudflare-rescue'));
});

test('credentialsFromEnv reports presence without ever exposing the value', () => {
  const originalToken = process.env.CLOUDFLARE_API_TOKEN, originalAccount = process.env.CLOUDFLARE_ACCOUNT_ID;
  try {
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ACCOUNT_ID;
    assert.equal(credentialsFromEnv().present, false);
    process.env.CLOUDFLARE_API_TOKEN = 'fake-test-token-value';
    process.env.CLOUDFLARE_ACCOUNT_ID = 'acct-1';
    const creds = credentialsFromEnv();
    assert.equal(creds.present, true);
    assert.equal(JSON.stringify(creds).includes('fake-test-token-value'), true, 'sanity: the object itself carries the token in memory (never logged, see main())');
  } finally {
    if (originalToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN; else process.env.CLOUDFLARE_API_TOKEN = originalToken;
    if (originalAccount === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID; else process.env.CLOUDFLARE_ACCOUNT_ID = originalAccount;
  }
});

test('classifyNamespaceName recognizes the CEO-identified namespaces and generic BetPro-shaped names, else UNKNOWN', () => {
  assert.equal(classifyNamespaceName('betpro-ai-os-dev-live-kv'), 'MUST_MIGRATE');
  assert.equal(classifyNamespaceName('FUNDING_KV'), 'MUST_MIGRATE');
  assert.equal(classifyNamespaceName('smp-history'), 'MUST_MIGRATE');
  assert.equal(classifyNamespaceName('some-other-unrelated-project-cache'), 'UNKNOWN_REQUIRES_VERIFICATION');
});

test('makeClient retries a 429 with the Retry-After header honored, then succeeds', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return jsonResponse({}, { status: 429, headers: { 'retry-after': '0' } });
    return jsonResponse({ result: [{ id: 'ns1' }] });
  };
  const client = makeClient({ apiToken: 't', fetchImpl, sleepImpl: instantSleep });
  const result = await client.request('/accounts/a/storage/kv/namespaces');
  assert.equal(calls, 2);
  assert.deepEqual(result.json.result, [{ id: 'ns1' }]);
});

test('makeClient retries repeated 5xx with backoff, then succeeds', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls <= 3) return jsonResponse({}, { status: 503 });
    return jsonResponse({ result: [] });
  };
  const client = makeClient({ apiToken: 't', fetchImpl, sleepImpl: instantSleep });
  const result = await client.request('/accounts/a/storage/kv/namespaces');
  assert.equal(calls, 4);
  assert.equal(result.ok, true);
});

test('makeClient treats a confirmed 404 as not-found, not a retryable failure', async () => {
  const fetchImpl = async () => jsonResponse({}, { status: 404 });
  const client = makeClient({ apiToken: 't', fetchImpl });
  const result = await client.request('/accounts/a/storage/kv/namespaces/ns1/values/missing-key', { raw: true });
  assert.equal(result.notFound, true);
});

test('listAllNamespaces follows page-based pagination past the first page', async () => {
  const pages = {
    1: { result: Array.from({ length: 50 }, (_, i) => ({ id: `ns-${i}`, title: `ns-${i}` })), result_info: { page: 1, per_page: 50, count: 50, total_count: 62 } },
    2: { result: Array.from({ length: 12 }, (_, i) => ({ id: `ns-${50 + i}`, title: `ns-${50 + i}` })), result_info: { page: 2, per_page: 50, count: 12, total_count: 62 } },
  };
  const fetchImpl = async (url) => {
    const page = Number(new URL(url).searchParams.get('page'));
    return jsonResponse(pages[page]);
  };
  const client = makeClient({ apiToken: 't', fetchImpl });
  const namespaces = await listAllNamespaces(client, 'acct');
  assert.equal(namespaces.length, 62);
  assert.equal(namespaces[61].id, 'ns-61');
});

test('listAllKeys follows cursor pagination past 1000 keys (a single namespace with 2500 keys)', async () => {
  const totalKeys = 2500;
  const allKeyNames = Array.from({ length: totalKeys }, (_, i) => `betpro:shadow:picks:${String(i).padStart(5, '0')}`);
  const fetchImpl = async (url) => {
    const cursor = new URL(url).searchParams.get('cursor');
    const offset = cursor ? Number(cursor) : 0;
    const batch = allKeyNames.slice(offset, offset + 1000).map((name) => ({ name, expiration: null, metadata: null }));
    const nextOffset = offset + batch.length;
    return jsonResponse({ result: batch, result_info: { cursor: nextOffset < totalKeys ? String(nextOffset) : undefined } });
  };
  const client = makeClient({ apiToken: 't', fetchImpl });
  const keys = await listAllKeys(client, 'acct', 'ns1');
  assert.equal(keys.length, totalKeys);
  assert.equal(keys[2499].name, 'betpro:shadow:picks:02499');
});

test('readValue preserves metadata, TTL/expiration and raw bytes for text and binary values, and confirms a real 404', async () => {
  const binaryValue = Buffer.from([0, 1, 2, 255, 254, 253]);
  const fetchImpl = async (url) => {
    if (url.includes('/values/text-key')) return rawResponse('hello world', { contentType: 'text/plain' });
    if (url.includes('/values/binary-key')) return rawResponse(binaryValue, { contentType: 'application/octet-stream' });
    if (url.includes('/values/gone-key')) return jsonResponse({}, { status: 404 });
    throw new Error(`unexpected url ${url}`);
  };
  const client = makeClient({ apiToken: 't', fetchImpl });
  const textResult = await readValue(client, 'acct', 'ns1', 'text-key');
  assert.equal(textResult.buffer.toString('utf8'), 'hello world');
  const binaryResult = await readValue(client, 'acct', 'ns1', 'binary-key');
  assert.deepEqual([...binaryResult.buffer], [...binaryValue]);
  const missing = await readValue(client, 'acct', 'ns1', 'gone-key');
  assert.equal(missing, null);
});

test('runPool respects the concurrency limit and preserves result order', async () => {
  let active = 0, maxActive = 0;
  const items = Array.from({ length: 20 }, (_, i) => i);
  const results = await runPool(items, 4, async (item) => {
    active += 1; maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 1));
    active -= 1;
    return item * 2;
  });
  assert.ok(maxActive <= 4);
  assert.deepEqual(results, items.map((i) => i * 2));
});

test('inventoryNamespace is resumable: a checkpointed partial listing continues instead of restarting', async () => {
  const outDir = tmpDir();
  const paths = dirs(outDir);
  const namespace = { id: 'ns1', title: 'betpro-picks' };
  let callCount = 0;
  // First 1000 keys served, then simulate an interruption by throwing on the second page.
  const flakyFetchImpl = async (url) => {
    callCount += 1;
    const cursor = new URL(url).searchParams.get('cursor');
    if (!cursor) return jsonResponse({ result: Array.from({ length: 1000 }, (_, i) => ({ name: `k${i}`, expiration: null, metadata: null })), result_info: { cursor: '1000' } });
    throw new Error('simulated network interruption');
  };
  const flakyClient = makeClient({ apiToken: 't', fetchImpl: flakyFetchImpl, sleepImpl: instantSleep });
  await assert.rejects(() => inventoryNamespace(flakyClient, 'acct', namespace, paths));

  const checkpointAfterFailure = JSON.parse(fs.readFileSync(path.join(paths.checkpoints, 'ns1.list.json'), 'utf8'));
  assert.equal(checkpointAfterFailure.complete, false);
  assert.equal(checkpointAfterFailure.cursor, '1000');
  assert.equal(checkpointAfterFailure.keysListed, 1000);

  // Resume: a working client picks up from cursor "1000", never re-fetching page 1.
  const resumeFetchImpl = async (url) => {
    const cursor = new URL(url).searchParams.get('cursor');
    assert.equal(cursor, '1000', 'must resume from the saved cursor, not restart from zero');
    return jsonResponse({ result: Array.from({ length: 500 }, (_, i) => ({ name: `k${1000 + i}`, expiration: null, metadata: null })), result_info: {} });
  };
  const resumeClient = makeClient({ apiToken: 't', fetchImpl: resumeFetchImpl });
  const result = await inventoryNamespace(resumeClient, 'acct', namespace, paths);
  assert.equal(result.keysListed, 1500);

  const keysFileLines = fs.readFileSync(path.join(paths.namespaces, 'ns1.keys.jsonl'), 'utf8').split('\n').filter(Boolean);
  assert.equal(keysFileLines.length, 1500);
});

test('inventoryNamespace re-run after completion is a fast no-op (resumedFromCheckpoint)', async () => {
  const outDir = tmpDir();
  const paths = dirs(outDir);
  const namespace = { id: 'ns1', title: 'FUNDING_KV' };
  const fetchImpl = async () => jsonResponse({ result: [{ name: 'only-key', expiration: null, metadata: null }], result_info: {} });
  const client = makeClient({ apiToken: 't', fetchImpl });
  await inventoryNamespace(client, 'acct', namespace, paths);
  let secondRunCalled = false;
  const shouldNotBeCalledClient = makeClient({ apiToken: 't', fetchImpl: async () => { secondRunCalled = true; return jsonResponse({ result: [] }); } });
  const result = await inventoryNamespace(shouldNotBeCalledClient, 'acct', namespace, paths);
  assert.equal(result.resumedFromCheckpoint, true);
  assert.equal(secondRunCalled, false);
});

test('extractNamespaceValues preserves TTL/expiration and metadata per record, computes sha256, and is idempotent on re-run', async () => {
  const outDir = tmpDir();
  const paths = dirs(outDir);
  const namespace = { id: 'ns1', title: 'betpro-picks' };
  fs.mkdirSync(paths.namespaces, { recursive: true });
  fs.writeFileSync(path.join(paths.namespaces, 'ns1.keys.jsonl'), [
    JSON.stringify({ name: 'pick-1', expiration: 4102444800, metadata: { pickNumber: 1 } }),
    JSON.stringify({ name: 'pick-2', expiration: null, metadata: null }),
  ].join('\n') + '\n');

  let valueCalls = 0;
  const fetchImpl = async (url) => {
    if (url.includes('/values/pick-1')) { valueCalls += 1; return rawResponse(JSON.stringify({ recordId: 'pick-1', state: 'SETTLED' }), { contentType: 'application/json' }); }
    if (url.includes('/values/pick-2')) { valueCalls += 1; return rawResponse('plain text value', { contentType: 'text/plain' }); }
    throw new Error(`unexpected ${url}`);
  };
  const client = makeClient({ apiToken: 't', fetchImpl });
  const report = await extractNamespaceValues(client, 'acct', namespace, paths, { concurrency: 2 });
  assert.equal(report.valuesRecovered, 2);
  assert.equal(valueCalls, 2);

  const records = fs.readFileSync(path.join(paths.namespaces, 'ns1.records.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const pick1 = records.find((r) => r.key === 'pick-1');
  assert.equal(pick1.expiration, 4102444800);
  assert.deepEqual(pick1.metadata, { pickNumber: 1 });
  assert.equal(pick1.namespaceId, 'ns1');
  assert.ok(pick1.sha256 && pick1.sha256.length === 64);
  const rawFile = fs.readFileSync(path.join(paths.root, pick1.valueFile), 'utf8');
  assert.equal(rawFile, JSON.stringify({ recordId: 'pick-1', state: 'SETTLED' }));

  // Idempotent re-run: neither value should be fetched again.
  const secondReport = await extractNamespaceValues(client, 'acct', namespace, paths, { concurrency: 2 });
  assert.equal(valueCalls, 2, 'a completed extraction must never re-download already-recorded values');
  assert.equal(secondReport.valuesRecovered, 2);
});

test('extractNamespaceValues distinguishes EXPIRED_CONFIRMED from NOT_FOUND_CONFIRMED using the listed expiration timestamp', async () => {
  const outDir = tmpDir();
  const paths = dirs(outDir);
  const namespace = { id: 'ns1', title: 'betpro-picks' };
  fs.mkdirSync(paths.namespaces, { recursive: true });
  const pastExpiration = Math.floor(Date.now() / 1000) - 3600;
  fs.writeFileSync(path.join(paths.namespaces, 'ns1.keys.jsonl'), [
    JSON.stringify({ name: 'expired-key', expiration: pastExpiration, metadata: null }),
    JSON.stringify({ name: 'genuinely-missing-key', expiration: null, metadata: null }),
  ].join('\n') + '\n');
  const fetchImpl = async () => jsonResponse({}, { status: 404 });
  const client = makeClient({ apiToken: 't', fetchImpl });
  const report = await extractNamespaceValues(client, 'acct', namespace, paths, { concurrency: 2 });
  assert.equal(report.expiredDuringMigration, 1);
  assert.equal(report.missing, 1);
  const records = fs.readFileSync(path.join(paths.namespaces, 'ns1.records.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(records.find((r) => r.key === 'expired-key').status, 'EXPIRED_CONFIRMED');
  assert.equal(records.find((r) => r.key === 'genuinely-missing-key').status, 'NOT_FOUND_CONFIRMED');
});

test('extractNamespaceValues records a real failure with its reason instead of silently dropping the key', async () => {
  const outDir = tmpDir();
  const paths = dirs(outDir);
  const namespace = { id: 'ns1', title: 'betpro-picks' };
  fs.mkdirSync(paths.namespaces, { recursive: true });
  fs.writeFileSync(path.join(paths.namespaces, 'ns1.keys.jsonl'), JSON.stringify({ name: 'poison-key', expiration: null, metadata: null }) + '\n');
  const fetchImpl = async () => { throw new Error('DNS resolution failed'); };
  const client = makeClient({ apiToken: 't', fetchImpl, sleepImpl: instantSleep });
  const report = await extractNamespaceValues(client, 'acct', namespace, paths, { concurrency: 1 });
  assert.equal(report.failures.length, 1);
  assert.equal(report.failures[0].key, 'poison-key');
  const records = fs.readFileSync(path.join(paths.namespaces, 'ns1.records.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(records[0].status, 'FAILED_WITH_REASON');
  assert.ok(records[0].reason.includes('after 6 retries') || records[0].reason.includes('network error'));
});
