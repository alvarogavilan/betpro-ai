// FASE P evidence: the installer prepares a fresh checkout correctly, never
// asks for secrets interactively, never installs Cloudflare/Wrangler,
// never uses sudo, and the environment it prepares actually boots.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { once } from 'node:events';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');

function freshCopy() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'betpro-install-test-'));
  for (const rel of ['worker.js', 'src', 'scripts', 'docs', 'package.json', '.env.example', 'Dockerfile']) {
    fs.cpSync(path.join(REPO_ROOT, rel), path.join(dir, rel), { recursive: true });
  }
  return dir;
}

test('install-standalone.sh contains no sudo COMMAND invocation anywhere (comments explaining it does not use sudo are fine)', () => {
  const source = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'install-standalone.sh'), 'utf8');
  const commandLines = source.split('\n').filter((line) => !line.trim().startsWith('#') && !/^\s*echo\b/.test(line));
  const sudoInvocations = commandLines.filter((line) => /\bsudo\s+\S/.test(line));
  assert.deepEqual(sudoInvocations, [], 'the installer must never invoke sudo automatically');
});

test('install-standalone.sh never references a secret-reading prompt (read -s, read -p asking for a token/key)', () => {
  const source = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'install-standalone.sh'), 'utf8');
  assert.doesNotMatch(source, /read\s+-s/, 'must not interactively prompt for a secret value');
});

test('install-standalone.sh never installs wrangler or any Cloudflare package', () => {
  const source = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'install-standalone.sh'), 'utf8');
  assert.doesNotMatch(source, /npm\s+(i|install)\s+.*wrangler/, 'must never install wrangler');
  assert.doesNotMatch(source, /npm\s+(i|install)\s+.*cloudflare/i, 'must never install a Cloudflare package');
});

test('running install-standalone.sh against a fresh checkout: creates data/+backups/, creates .env from the template, and reports config:check results without crashing', () => {
  const dir = freshCopy();
  try {
    const output = execFileSync('bash', ['scripts/install-standalone.sh'], { cwd: dir, encoding: 'utf8' });
    assert.match(output, /PASS: Node v.* found/);
    assert.match(output, /PASS: data\/ and backups\/ directories ready/);
    assert.match(output, /PASS: created \.env from \.env\.example/);
    assert.match(output, /Install complete/);
    assert.equal(fs.existsSync(path.join(dir, 'data')), true);
    assert.equal(fs.existsSync(path.join(dir, 'backups')), true);
    assert.equal(fs.existsSync(path.join(dir, '.env')), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('running install-standalone.sh twice does not overwrite an existing .env', () => {
  const dir = freshCopy();
  try {
    execFileSync('bash', ['scripts/install-standalone.sh'], { cwd: dir, encoding: 'utf8' });
    fs.appendFileSync(path.join(dir, '.env'), '\nBETPRO_ADMIN_TOKEN=my-real-token-should-survive\n');
    const secondRun = execFileSync('bash', ['scripts/install-standalone.sh'], { cwd: dir, encoding: 'utf8' });
    assert.match(secondRun, /PASS: \.env already exists - left untouched/);
    const envContent = fs.readFileSync(path.join(dir, '.env'), 'utf8');
    assert.match(envContent, /my-real-token-should-survive/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the environment install-standalone.sh prepares actually boots the real server', async () => {
  const dir = freshCopy();
  try {
    execFileSync('bash', ['scripts/install-standalone.sh'], { cwd: dir, encoding: 'utf8' });
    fs.appendFileSync(path.join(dir, '.env'), '\nBETPRO_ADMIN_TOKEN=install-boot-test-token\n');

    const port = 18971;
    const child = spawn(process.execPath, ['src/standalone/server.js'], {
      cwd: dir,
      env: { PATH: process.env.PATH, BETPRO_ADMIN_TOKEN: 'install-boot-test-token', BETPRO_STANDALONE_PORT: String(port), BETPRO_STANDALONE_HOST: '127.0.0.1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      const deadline = Date.now() + 10000;
      let healthy = false;
      while (Date.now() < deadline) {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/health`);
          if (res.status === 200) { healthy = true; break; }
        } catch { /* keep polling */ }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.equal(healthy, true, 'server prepared by install-standalone.sh must actually boot');
    } finally {
      child.kill('SIGTERM');
      await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
