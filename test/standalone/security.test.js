// P0-13 hardening evidence: request body size ceiling, security headers,
// no stack traces to the client, no secrets in logs, graceful shutdown.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
const ADMIN_TOKEN = 'security-test-token';

async function startServer({ port, extraEnv = {} } = {}) {
  const dbPath = path.join(os.tmpdir(), `betpro-security-${port}-${Date.now()}.sqlite`);
  const child = spawn(process.execPath, ['src/standalone/server.js'], {
    cwd: REPO_ROOT,
    env: {
      PATH: process.env.PATH,
      BETPRO_ADMIN_TOKEN: ADMIN_TOKEN,
      BETPRO_STANDALONE_PORT: String(port),
      BETPRO_STANDALONE_HOST: '127.0.0.1',
      BETPRO_SQLITE_PATH: dbPath,
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.status === 200) return { child, base, dbPath, getStderr: () => stderr };
    } catch { /* keep polling */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill('SIGKILL');
  throw new Error('server never became healthy');
}

async function stop(server) {
  server.child.kill('SIGTERM');
  await Promise.race([once(server.child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
  for (const p of [server.dbPath, `${server.dbPath}-wal`, `${server.dbPath}-shm`]) {
    try { fs.rmSync(p, { force: true }); } catch { /* best effort */ }
  }
}

test('a request body larger than the configured ceiling is rejected with 413, not processed', async () => {
  const server = await startServer({ port: 18798, extraEnv: { BETPRO_MAX_BODY_BYTES: '1024' } });
  try {
    const oversized = 'x'.repeat(5000);
    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN },
      body: JSON.stringify({ confirmRemote: true, padding: oversized }),
    });
    assert.equal(res.status, 413);
    const body = await res.json();
    assert.equal(body.error, 'payload_too_large');
  } finally {
    await stop(server);
  }
});

test('a request body under the ceiling is accepted normally', async () => {
  const server = await startServer({ port: 18799 });
  try {
    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ confirmRemote: true }),
    });
    // No token - 401, but crucially NOT 413: proves the body itself wasn't the problem.
    assert.equal(res.status, 401);
  } finally {
    await stop(server);
  }
});

test('every JSON response carries the security headers (nosniff, frame-deny, no-referrer, no-store)', async () => {
  const server = await startServer({ port: 18800 });
  try {
    const res = await fetch(`${server.base}/health`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('cache-control'), 'no-store');
  } finally {
    await stop(server);
  }
});

test('an internal crash never leaks a stack trace or raw error object to the client', async () => {
  const server = await startServer({ port: 18801 });
  try {
    // Malformed JSON body but valid content-type and admin token+confirmRemote
    // header path - forces the request into handling with an unparseable
    // body; the underlying handler must still never surface internals.
    const res = await fetch(`${server.base}/api/admin/picks/scan-now`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-admin-token': ADMIN_TOKEN, 'x-confirm-remote': 'true' },
      body: '{not valid json',
    });
    const text = await res.text();
    assert.doesNotMatch(text, /at [A-Za-z0-9_.]+\s*\(/, 'response body must not contain a JS stack trace frame');
    assert.doesNotMatch(text, /node_modules|\.js:\d+:\d+/, 'response body must not leak file paths or line numbers');
  } finally {
    await stop(server);
  }
});

test('an unknown route returns a clean 404 with no stack trace', async () => {
  const server = await startServer({ port: 18802 });
  try {
    const res = await fetch(`${server.base}/this-does-not-exist`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error, 'not_found');
    assert.equal(Object.keys(body).includes('stack'), false);
  } finally {
    await stop(server);
  }
});

test('graceful shutdown (SIGTERM) closes cleanly: process exits 0 and the sqlite file is left in a valid, reopenable state', async () => {
  const server = await startServer({ port: 18803 });
  const exitCode = await new Promise((resolve) => {
    server.child.once('exit', (code) => resolve(code));
    server.child.kill('SIGTERM');
  });
  assert.equal(exitCode, 0, 'graceful SIGTERM shutdown should exit 0');

  const { SqliteKVNamespace } = await import('../../src/storage/sqlite-kv-namespace.js');
  const reopened = new SqliteKVNamespace(server.dbPath);
  const integrity = reopened.integrityCheck();
  assert.equal(integrity.ok, true, 'the database must be left in a valid state after graceful shutdown');
  reopened.close();

  for (const p of [server.dbPath, `${server.dbPath}-wal`, `${server.dbPath}-shm`]) {
    try { fs.rmSync(p, { force: true }); } catch { /* best effort */ }
  }
});

test('the standalone server never logs the admin token to stderr, even when authorization is checked', async () => {
  const server = await startServer({ port: 18804 });
  try {
    // A few authorized and unauthorized calls that exercise the auth path.
    await fetch(`${server.base}/api/admin/picks/status`, { headers: { 'x-admin-token': ADMIN_TOKEN } });
    await fetch(`${server.base}/api/admin/picks/status`, { headers: { 'x-admin-token': 'wrong-token-value' } });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const stderr = server.getStderr();
    assert.equal(stderr.includes(ADMIN_TOKEN), false, 'the real admin token must never appear in server logs');
    assert.equal(stderr.includes('wrong-token-value'), false, 'an attempted (wrong) token must never appear in server logs either');
  } finally {
    await stop(server);
  }
});
