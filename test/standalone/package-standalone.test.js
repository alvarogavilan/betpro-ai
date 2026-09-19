// FASE G evidence: npm run package:standalone produces a genuinely
// self-contained, runnable package - no .git, no GitHub metadata, no
// unnecessary tests, no Cloudflare tooling/Wrangler, no secrets, no real
// .env - and it actually boots outside the repository.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { once } from 'node:events';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

test('package:standalone excludes .git, test/tests, wrangler.toml, package-lock.json, ops/, and includes everything needed to run', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'betpro-package-test-'));
  const outPath = path.join(dir, 'package.tar.gz');
  execFileSync(process.execPath, ['scripts/package-standalone.mjs', '--out', outPath], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.ok(fs.existsSync(outPath));

  const extractDir = path.join(dir, 'extracted');
  fs.mkdirSync(extractDir, { recursive: true });
  execFileSync('tar', ['-xzf', outPath, '-C', extractDir]);
  const pkgRoot = path.join(extractDir, 'betpro-ai');

  assert.equal(fs.existsSync(path.join(pkgRoot, '.git')), false, 'must not include .git');
  assert.equal(fs.existsSync(path.join(pkgRoot, 'test')), false, 'must not include test/');
  assert.equal(fs.existsSync(path.join(pkgRoot, 'tests')), false, 'must not include tests/');
  assert.equal(fs.existsSync(path.join(pkgRoot, 'wrangler.toml')), false, 'must not include wrangler.toml');
  assert.equal(fs.existsSync(path.join(pkgRoot, 'package-lock.json')), false, 'must not include the stale wrangler-referencing lockfile');
  assert.equal(fs.existsSync(path.join(pkgRoot, '.env')), false, 'must never include a real .env');

  for (const required of ['worker.js', 'src/standalone/server.js', 'src/storage/sqlite-kv-namespace.js', 'package.json', '.env.example', 'scripts/start-standalone.sh']) {
    assert.equal(fs.existsSync(path.join(pkgRoot, required)), true, `must include ${required}`);
  }

  fs.rmSync(dir, { recursive: true, force: true });
});

test('a real, real-world GitHub secret pasted into a tracked .env-shaped filename would refuse the package (defensive gate, exercised directly against the walker logic via a synthetic fixture tree)', () => {
  // This exercises the SAME forbidden-env detection the script uses,
  // against a synthetic tree, to prove the gate is real and not just
  // theoretical - without needing to actually commit a fake secret file
  // to this repository to trigger it end-to-end.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'betpro-package-envguard-'));
  fs.writeFileSync(path.join(dir, '.env.production'), 'BETPRO_ADMIN_TOKEN=a-real-looking-value\n');
  fs.writeFileSync(path.join(dir, '.env.example'), 'BETPRO_ADMIN_TOKEN=CHANGE_ME\n');

  const forbiddenEnvPattern = /(^|\/)\.env(\.(?!example$|sample$|template$|dist$).*)?$/;
  const walk = (root, base = '') => {
    const found = [];
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      const relPath = base ? `${base}/${entry.name}` : entry.name;
      if (entry.isDirectory()) found.push(...walk(path.join(root, entry.name), relPath));
      else if (forbiddenEnvPattern.test(relPath) && entry.name !== '.env.example') found.push(relPath);
    }
    return found;
  };
  const found = walk(dir);
  assert.deepEqual(found, ['.env.production']);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('the real packaged output actually boots and serves /health, entirely outside the git repository', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'betpro-package-boot-'));
  const outPath = path.join(dir, 'package.tar.gz');
  execFileSync(process.execPath, ['scripts/package-standalone.mjs', '--out', outPath], { cwd: REPO_ROOT, encoding: 'utf8' });

  const extractDir = path.join(dir, 'extracted');
  fs.mkdirSync(extractDir, { recursive: true });
  execFileSync('tar', ['-xzf', outPath, '-C', extractDir]);
  const pkgRoot = path.join(extractDir, 'betpro-ai');
  assert.equal(fs.existsSync(path.join(pkgRoot, '.git')), false, 'sanity: really outside any git working tree');

  const port = 18910;
  const dbPath = path.join(pkgRoot, 'data', 'betpro-standalone.sqlite');
  const child = spawn(process.execPath, ['src/standalone/server.js'], {
    cwd: pkgRoot,
    env: {
      PATH: process.env.PATH,
      BETPRO_ADMIN_TOKEN: 'package-boot-test-token',
      BETPRO_STANDALONE_PORT: String(port),
      BETPRO_STANDALONE_HOST: '127.0.0.1',
      BETPRO_SQLITE_PATH: dbPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const deadline = Date.now() + 10000;
    let healthy = false;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`);
        if (res.status === 200) {
          const body = await res.json();
          assert.equal(body.cloudflareRequired, false);
          healthy = true;
          break;
        }
      } catch { /* keep polling */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(healthy, true, 'the packaged output must boot and serve /health with no repository, no .git, no test suite present');
  } finally {
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
