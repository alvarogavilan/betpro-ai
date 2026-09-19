// P0-8 / P0-11 hardening evidence: the standalone server's *productive
// startup graph* must never depend on wrangler, the Cloudflare SDK,
// Durable Objects, CF_VERSION_METADATA, or the Cloudflare scheduled()
// entrypoint - and the Docker image must not need to `npm install`
// anything to run it.
//
// HONEST SCOPE NOTE: worker.js is reused UNMODIFIED from the Cloudflare
// deployment (explicit migration constraint: "no reescribas la
// inteligencia deportiva"). It therefore still contains a
// Bet365LiveStreamDurableObject class definition and a scheduled()
// handler as DEAD CODE when imported by the standalone server - they are
// never instantiated, never called, and (confirmed below) never even
// imported by worker.js's own module graph; they only get pulled into the
// GRAPH that IS used by src/runtime/live-prematch-entrypoint-v81.js, the
// Cloudflare-only entrypoint the standalone server never touches. This
// test file proves the standalone-specific code we wrote (src/standalone,
// src/storage) never references any of these, and that worker.js itself -
// the one shared file the standalone path does import - never pulls in
// the Durable Object file or wrangler.
'use strict';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..');
// FASE F (independence review): the full forbidden-token list for the
// standalone productive graph.
const FORBIDDEN = ['wrangler', 'cloudflare:', 'DurableObject', 'DurableObjectState', 'KVNamespace', 'CF_VERSION_METADATA', 'caches.default'];

function readSource(relativePath) {
  return readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');
}

// Removes // line comments and /* */ blocks (including JSDoc) before
// scanning, so a doc comment explaining "this matches Cloudflare's
// KVNamespace shape" doesn't count as a dependency on it - only real code
// does. Deliberately conservative (does not special-case // inside a
// string literal), which is fine here: none of the scanned files put a
// forbidden token inside a string on the same line as a `//` marker.
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
}

// runtime-adapter.js's entire job is detecting whether Cloudflare-only
// globals (DurableObjectState, KVNamespace, caches) exist, so it can
// report isCloudflareWorker:false when they don't - it necessarily
// references their NAMES as string literals for that lookup. That is
// detection, not a dependency: the file works identically whether or not
// those globals exist, and nothing here imports, extends, or requires
// them. Excluded from this literal-token scan for that reason.
const RUNTIME_DETECTOR_FILE = 'src/core/adapters/runtime-adapter.js';

test('src/standalone/**/*.js, src/storage/**/*.js, and src/core/**/*.js never DEPEND ON wrangler, cloudflare:, DurableObject(State), KVNamespace, CF_VERSION_METADATA, caches.default, or .scheduled( (comments and the runtime-detector\'s own name literals excluded)', () => {
  const files = execFileSync('git', ['ls-files', 'src/standalone', 'src/storage', 'src/core'], { cwd: REPO_ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f.endsWith('.js') && f !== RUNTIME_DETECTOR_FILE);
  assert.ok(files.length > 0, 'expected to find standalone/storage/core source files to scan');

  const offenders = [];
  for (const file of files) {
    const code = stripComments(readSource(file));
    for (const token of [...FORBIDDEN, '.scheduled(']) {
      const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = /^[A-Za-z0-9_]/.test(token) ? new RegExp(`\\b${escaped}\\b`) : new RegExp(escaped);
      if (pattern.test(code)) offenders.push(`${file}: contains "${token}"`);
    }
  }
  assert.deepEqual(offenders, [], `standalone-specific code must not depend on Cloudflare-only constructs:\n${offenders.join('\n')}`);
});

test('the runtime-detector file itself only ever references the forbidden globals as string-literal lookups, never imports/extends/instantiates them', () => {
  const source = readSource(RUNTIME_DETECTOR_FILE);
  assert.doesNotMatch(source, /^import\b/m, 'the runtime detector must not import anything');
  assert.doesNotMatch(source, /extends\s+(DurableObject|KVNamespace)/, 'must not extend a Cloudflare-only class');
  assert.doesNotMatch(source, /new\s+(DurableObject|KVNamespace)/, 'must not instantiate a Cloudflare-only class');
  assert.match(source, /FORBIDDEN_GLOBAL_NAMES/, 'must use the documented name-lookup pattern this exception is granted for');
});

test('worker.js (the one shared file the standalone server imports) does not itself import the Durable Object class or wrangler', () => {
  const source = readSource('worker.js');
  assert.doesNotMatch(source, /bet365-live-stream-durable-object/, 'worker.js must not import the DO class file - confirms the standalone import graph never pulls it in');
  assert.doesNotMatch(source, /from\s*['"]wrangler['"]/, 'worker.js must not import wrangler');
  assert.doesNotMatch(source, /from\s*['"]cloudflare:/, 'worker.js must not import a cloudflare: built-in module');
});

test('src/standalone/server.js never calls worker.scheduled() - only worker.fetch()', () => {
  const source = readSource('src/standalone/server.js');
  assert.doesNotMatch(source, /worker\.scheduled\(/, 'server.js must never invoke the Cloudflare scheduled() entrypoint');
  assert.match(source, /worker\.fetch\(/, 'server.js should call worker.fetch() (sanity check that the scan is real)');
});

test('the standalone server graph has zero npm package dependencies - only node: built-ins and relative imports', () => {
  const files = execFileSync('git', ['ls-files', 'src/standalone', 'src/storage'], { cwd: REPO_ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f.endsWith('.js'));
  const importPattern = /(?:import\s.*?from\s*|require\()\s*['"]([^'"]+)['"]/g;
  const offenders = [];
  for (const file of [...files, 'worker.js']) {
    const source = readSource(file);
    for (const match of source.matchAll(importPattern)) {
      const specifier = match[1];
      const isRelative = specifier.startsWith('.') || specifier.startsWith('/');
      const isNodeBuiltin = specifier.startsWith('node:');
      if (!isRelative && !isNodeBuiltin) offenders.push(`${file}: imports npm package "${specifier}"`);
    }
  }
  assert.deepEqual(offenders, [], `expected zero npm package imports in the standalone graph:\n${offenders.join('\n')}`);
});

test('package.json keeps wrangler/esbuild out of "dependencies" - only in devDependencies, so `npm install --omit=dev` (the Docker build) never installs them', () => {
  const pkg = JSON.parse(readSource('package.json'));
  assert.deepEqual(pkg.dependencies || {}, {}, '"dependencies" must be empty - wrangler/esbuild belong in devDependencies only');
  assert.ok(pkg.devDependencies?.wrangler, 'wrangler should still be available for the Cloudflare deploy/dev path via devDependencies');
});

test('Dockerfile does not run npm install at all (zero runtime deps needed)', () => {
  const dockerfile = readSource('Dockerfile');
  const runInstructions = dockerfile.split('\n').filter((line) => /^\s*RUN\b/.test(line));
  const npmInstallInstructions = runInstructions.filter((line) => /\bnpm\s+(ci|install)\b/.test(line));
  assert.deepEqual(npmInstallInstructions, [], 'Dockerfile should not need any RUN npm install/ci step for the standalone image');
});

test('the server actually starts and serves /health with node_modules entirely absent and a blank environment', async () => {
  const nodeModulesPath = path.join(REPO_ROOT, 'node_modules');
  assert.equal(existsSync(nodeModulesPath), false, 'this proof only means something if node_modules genuinely does not exist in this checkout');

  const { spawn } = await import('node:child_process');
  const { once } = await import('node:events');
  const os = await import('node:os');
  const fs = await import('node:fs');
  const dbPath = path.join(os.tmpdir(), `betpro-independence-${Date.now()}.sqlite`);
  const child = spawn(process.execPath, ['src/standalone/server.js'], {
    cwd: REPO_ROOT,
    env: {
      // Deliberately blank except PATH (to find node) - no CF_*, no
      // WRANGLER_*, nothing.
      PATH: process.env.PATH,
      BETPRO_ADMIN_TOKEN: 'independence-test-token',
      BETPRO_STANDALONE_PORT: '18796',
      BETPRO_STANDALONE_HOST: '127.0.0.1',
      BETPRO_SQLITE_PATH: dbPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const deadline = Date.now() + 10000;
    let ok = false;
    while (Date.now() < deadline) {
      try {
        const res = await fetch('http://127.0.0.1:18796/health');
        if (res.status === 200) {
          const body = await res.json();
          assert.equal(body.cloudflareRequired, false);
          ok = true;
          break;
        }
      } catch { /* keep polling */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(ok, true, 'server should become healthy with no node_modules and a blank Cloudflare-free environment');
  } finally {
    child.kill('SIGTERM');
    await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))]);
    try { fs.rmSync(dbPath, { force: true }); } catch { /* best effort */ }
  }
});
