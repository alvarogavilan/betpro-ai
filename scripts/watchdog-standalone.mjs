#!/usr/bin/env node
// FASE J: scripts/watchdog-standalone.mjs
//
// A lightweight, local, no-SaaS watchdog for the standalone server.
// Checks (all read-only - never writes a row, never triggers a scan):
//   - process: a raw TCP connect to the configured port succeeds quickly
//     (distinct from /health - a hung process can accept TCP connections
//     while never completing an HTTP response)
//   - /health: HTTP 200 within a short timeout
//   - /ready: HTTP 200 (serviceReady)
//   - DB integrity: PRAGMA integrity_check against the configured database
//   - free disk space: below BETPRO_MIN_FREE_DISK_MB is a failure
//   - last backup age: older than BETPRO_WATCHDOG_MAX_BACKUP_AGE_HOURS is a failure
//
// On ANY failure: FAIL CLOSED - exits nonzero and does nothing else. It
// never attempts a scan, never restarts anything, never calls any
// external/SaaS endpoint. Exit codes are the interface: 0 = healthy,
// 1 = one or more checks failed - suitable for systemd (ExecStartPre/
// Restart=on-failure via a wrapping unit), a Docker HEALTHCHECK, or a
// launchd WatchPaths/StartInterval agent, unmodified.
'use strict';

import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { SqliteKVNamespace } from '../src/storage/sqlite-kv-namespace.js';

const HOST = process.env.BETPRO_STANDALONE_HOST === '0.0.0.0' ? '127.0.0.1' : process.env.BETPRO_STANDALONE_HOST || '127.0.0.1';
const PORT = Number(process.env.BETPRO_STANDALONE_PORT || 8787);
const DB_PATH = process.env.BETPRO_SQLITE_PATH || path.resolve(process.cwd(), 'data/betpro-standalone.sqlite');
const BACKUP_DIR = process.env.BETPRO_BACKUP_DIR || path.resolve(process.cwd(), 'backups');
const MIN_FREE_DISK_MB = positiveInt(process.env.BETPRO_MIN_FREE_DISK_MB, 200);
const MAX_BACKUP_AGE_HOURS = positiveInt(process.env.BETPRO_WATCHDOG_MAX_BACKUP_AGE_HOURS, 48);
const TCP_TIMEOUT_MS = positiveInt(process.env.BETPRO_WATCHDOG_TCP_TIMEOUT_MS, 3000);
const HTTP_TIMEOUT_MS = positiveInt(process.env.BETPRO_WATCHDOG_HTTP_TIMEOUT_MS, 5000);

function positiveInt(raw, fallback) {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

const checks = [];
function record(name, ok, detail) {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail ? ` - ${detail}` : ''}`);
}

function checkTcpProcess() {
  return new Promise((resolve) => {
    const socket = net.connect({ host: HOST, port: PORT, timeout: TCP_TIMEOUT_MS });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => resolve(false));
  });
}

async function checkHttp(pathname) {
  try {
    const res = await fetch(`http://${HOST}:${PORT}${pathname}`, { signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
    return { ok: res.status === 200, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message };
  }
}

function checkDbIntegrity() {
  if (!fs.existsSync(DB_PATH)) return { ok: true, detail: 'no database yet - nothing to check' };
  try {
    const store = new SqliteKVNamespace(DB_PATH, { readonly: true });
    const result = store.integrityCheck();
    store.close();
    return { ok: result.ok, detail: result.ok ? undefined : JSON.stringify(result.issues) };
  } catch (err) {
    return { ok: false, detail: err?.message };
  }
}

function checkFreeDisk() {
  try {
    const stats = fs.statfsSync(path.dirname(DB_PATH));
    const freeMb = (stats.bavail * stats.bsize) / (1024 * 1024);
    return { ok: freeMb >= MIN_FREE_DISK_MB, freeMb: Math.round(freeMb) };
  } catch {
    return { ok: true, freeMb: null }; // unsupported platform - do not fail closed on unknown
  }
}

function checkBackupAge() {
  if (!fs.existsSync(BACKUP_DIR)) return { ok: false, detail: 'no backup directory found' };
  const files = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith('.sqlite'));
  if (!files.length) return { ok: false, detail: 'no backups found' };
  let newestMs = 0;
  for (const f of files) {
    const stat = fs.statSync(path.join(BACKUP_DIR, f));
    if (stat.mtimeMs > newestMs) newestMs = stat.mtimeMs;
  }
  const ageHours = (Date.now() - newestMs) / (1000 * 60 * 60);
  return { ok: ageHours <= MAX_BACKUP_AGE_HOURS, ageHours: Math.round(ageHours * 10) / 10 };
}

async function main() {
  console.log(`=== watchdog-standalone: ${new Date().toISOString()} (target ${HOST}:${PORT}) ===`);

  const tcpOk = await checkTcpProcess();
  record('process (TCP connect)', tcpOk, tcpOk ? undefined : `no listener on ${HOST}:${PORT}`);

  const health = await checkHttp('/health');
  record('/health', health.ok, `status=${health.status}${health.error ? ` error=${health.error}` : ''}`);

  const ready = await checkHttp('/ready');
  record('/ready', ready.ok, `status=${ready.status}${ready.error ? ` error=${ready.error}` : ''}`);

  const integrity = checkDbIntegrity();
  record('DB integrity', integrity.ok, integrity.detail);

  const disk = checkFreeDisk();
  record('free disk space', disk.ok, `freeMb=${disk.freeMb}, minRequired=${MIN_FREE_DISK_MB}`);

  const backup = checkBackupAge();
  record('last backup age', backup.ok, backup.detail || `ageHours=${backup.ageHours}, maxAllowed=${MAX_BACKUP_AGE_HOURS}`);

  const allOk = checks.every((c) => c.ok);
  console.log(`\nwatchdog: ${allOk ? 'HEALTHY' : 'FAIL CLOSED'} (${checks.filter((c) => c.ok).length}/${checks.length} checks passed)`);
  // FAIL CLOSED: on any failure, exit nonzero and do nothing else - no
  // scan, no restart, no external call of any kind.
  process.exitCode = allOk ? 0 : 1;
}

main().catch((err) => {
  console.error('watchdog crashed:', err?.message || err);
  process.exitCode = 1;
});
