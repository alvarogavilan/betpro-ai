#!/usr/bin/env node
// FASE D: npm run disaster-recovery:test
//
// Real, local, no-mocks demonstration:
//   SERVER A DIES -> COPY REPO + BACKUP + ENV -> SERVER B -> BETPRO WORKS AGAIN
//
// 1. spawn Server A (real src/standalone/server.js process)
// 2. write non-sensitive fixture data into its database
// 3. generate a real backup while Server A is still running
// 4. kill Server A (SIGKILL - a real crash, not a graceful shutdown)
// 5. simulate total loss of the original database file
// 6. restore the database from the backup, on a NEW path (simulating a
//    fresh machine: "Server B")
// 7. spawn Server B pointing at the restored database
// 8. verify /health = 200
// 9. verify /ready = 200
// 10. verify the fixture data written in step 2 is actually present,
//     both via a direct file read of the restored DB and via the running
//     server's own admin API (GET /api/admin/system/status row count)
// 11. terminate Server B cleanly (SIGTERM) and confirm a clean exit
'use strict';

import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { SqliteKVNamespace } from '../src/storage/sqlite-kv-namespace.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const ADMIN_TOKEN = `disaster-recovery-test-${Math.random().toString(36).slice(2)}`;
const FIXTURE_KEY = 'betpro:shadow:picks:DISASTER-RECOVERY-FIXTURE';
const FIXTURE_VALUE = { id: 'DISASTER-RECOVERY-FIXTURE', state: 'PENDING_HUMAN_REVIEW', note: 'non-sensitive fixture data for npm run disaster-recovery:test', createdAt: new Date().toISOString() };

const steps = [];
function step(name, ok, detail) {
  steps.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail ? ` - ${detail}` : ''}`);
  return ok;
}

function spawnServer({ port, dbPath }) {
  return spawn(process.execPath, ['src/standalone/server.js'], {
    cwd: REPO_ROOT,
    env: {
      PATH: process.env.PATH,
      BETPRO_ADMIN_TOKEN: ADMIN_TOKEN,
      BETPRO_STANDALONE_PORT: String(port),
      BETPRO_STANDALONE_HOST: '127.0.0.1',
      BETPRO_SQLITE_PATH: dbPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitHealthy(port, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.status === 200) return true;
    } catch { /* keep polling */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

async function main() {
  const workDir = path.join(os.tmpdir(), `betpro-disaster-recovery-${Date.now()}`);
  fs.mkdirSync(workDir, { recursive: true });
  const serverADbPath = path.join(workDir, 'server-a.sqlite');
  const backupDir = path.join(workDir, 'backups');
  const serverBDbPath = path.join(workDir, 'server-b-restored.sqlite');
  const portA = 18900;
  const portB = 18901;

  console.log('=== FASE D: disaster recovery test (real, local, no mocks) ===\n');
  console.log(`workDir: ${workDir}\n`);

  // 1. Spawn Server A.
  let serverA = spawnServer({ port: portA, dbPath: serverADbPath });
  const aHealthy = step('Server A starts and becomes healthy', await waitHealthy(portA));
  if (!aHealthy) {
    serverA.kill('SIGKILL');
    process.exitCode = 1;
    return;
  }

  // 2. Write non-sensitive fixture data.
  const seedStore = new SqliteKVNamespace(serverADbPath);
  await seedStore.put(FIXTURE_KEY, JSON.stringify(FIXTURE_VALUE));
  const seededRowCount = seedStore.size();
  seedStore.close();
  step('fixture data written to Server A', seededRowCount > 0, `rowCount=${seededRowCount}`);

  // 3. Generate a real backup while Server A is still running.
  const preBackupStore = new SqliteKVNamespace(serverADbPath, { readonly: false });
  const integrityBeforeBackup = preBackupStore.integrityCheck();
  const backupPath = path.join(backupDir, `disaster-recovery-backup-${Date.now()}.sqlite`);
  preBackupStore.backupTo(backupPath);
  preBackupStore.close();
  step('backup generated while Server A is running', fs.existsSync(backupPath) && integrityBeforeBackup.ok);

  // Server A must still be alive and serving after the backup.
  step('Server A still responds to /health after backup', await waitHealthy(portA, 3000));

  // 4. Kill Server A (SIGKILL - a real crash).
  serverA.kill('SIGKILL');
  await Promise.race([once(serverA, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
  step('Server A process terminated (simulated crash)', serverA.killed || serverA.exitCode !== null);

  // 5. Simulate total loss of the original database.
  for (const p of [serverADbPath, `${serverADbPath}-wal`, `${serverADbPath}-shm`]) {
    fs.rmSync(p, { force: true });
  }
  step('original database destroyed (simulated total loss)', !fs.existsSync(serverADbPath));

  // 6. Restore the database from the backup, on a NEW path (Server B = a fresh machine).
  fs.copyFileSync(backupPath, serverBDbPath);
  step('database restored from backup to a new path (Server B)', fs.existsSync(serverBDbPath));

  // 7. Spawn Server B pointing at the restored database.
  const serverB = spawnServer({ port: portB, dbPath: serverBDbPath });
  try {
    // 8. /health
    const bHealthy = step('Server B starts and /health = 200', await waitHealthy(portB));
    if (!bHealthy) {
      process.exitCode = 1;
      return;
    }

    // 9. /ready
    const readyRes = await fetch(`http://127.0.0.1:${portB}/ready`);
    step('Server B /ready = 200', readyRes.status === 200, `status=${readyRes.status}`);

    // 10. Previous data exists - both via direct file read AND via the running server's own admin API.
    const directRead = new SqliteKVNamespace(serverBDbPath, { readonly: true });
    const restoredValue = await directRead.get(FIXTURE_KEY, 'json');
    directRead.close();
    step(
      'fixture data survives the restore (direct DB read)',
      JSON.stringify(restoredValue) === JSON.stringify(FIXTURE_VALUE),
      restoredValue ? 'value matches exactly' : 'value missing or mismatched'
    );

    const statusRes = await fetch(`http://127.0.0.1:${portB}/api/admin/system/status`, { headers: { 'x-admin-token': ADMIN_TOKEN } });
    const statusBody = await statusRes.json();
    step('Server B admin API reports the restored row count', statusBody?.db?.rowCount === seededRowCount, `expected=${seededRowCount}, got=${statusBody?.db?.rowCount}`);
    step('Server B admin API reports db integrity OK on the restored data', statusBody?.db?.integrityOk === true);

    // 11. Terminate Server B cleanly.
    const exitCode = await new Promise((resolve) => {
      serverB.once('exit', (code) => resolve(code));
      serverB.kill('SIGTERM');
    });
    step('Server B shuts down cleanly (SIGTERM -> exit 0)', exitCode === 0, `exitCode=${exitCode}`);
  } finally {
    if (serverB.exitCode === null) serverB.kill('SIGKILL');
    fs.rmSync(workDir, { recursive: true, force: true });
  }

  const passed = steps.filter((s) => s.ok).length;
  console.log(`\n=== disaster-recovery:test ${passed === steps.length ? 'PASSED' : 'FAILED'} (${passed}/${steps.length} steps) ===`);
  if (passed !== steps.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('disaster-recovery:test FAILED with an uncaught error:', err?.message || err);
  process.exitCode = 1;
});
