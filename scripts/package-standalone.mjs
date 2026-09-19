#!/usr/bin/env node
// FASE G: npm run package:standalone
//
// Produces a portable production package - proof that "a local copy of
// the repository + .env + a SQLite backup" is enough to run BetPro,
// without needing GitHub at runtime. Uses `git archive` to get exactly
// the tracked files at HEAD (no .git, no untracked cruft, respects
// .gitignore automatically), then strips what a production deployment
// does not need: tests, Cloudflare tooling/config, and (defensively)
// anything secret-shaped.
'use strict';

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

// Directories/files a production standalone deployment does not need.
const EXCLUDE_PATHS = [
  'test', // legacy test dir (see run-tests-isolated.mjs comment) - not needed at runtime
  'tests', // main test suite - not needed at runtime
  'wrangler.toml', // Cloudflare-only deploy config
  '.github', // GitHub Actions workflows, if any exist
  'package-lock.json', // stale lockfile still listing wrangler under "dependencies" (predates the devDependencies move) - the standalone runtime needs zero npm installs, so it needs no lockfile either
  'ops', // pre-existing local tooling built around the Cloudflare Worker URL (BETPRO_WORKER_BASE_URL) and macOS launchd - a different, Cloudflare-coupled tool, not part of the standalone path
];

function parseArgs(argv) {
  const args = { out: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--out' && argv[i + 1]) {
      args.out = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = args.out || path.resolve(process.cwd(), `betpro-standalone-package-${timestamp}.tar.gz`);
  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'betpro-package-'));

  console.log('=== FASE G: npm run package:standalone ===\n');

  // 1. git archive HEAD -> staging dir. This is exactly the tracked tree
  // (no .git, respects .gitignore) at the current commit.
  const headSha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  console.log(`packaging HEAD: ${headSha}`);
  const archiveBuf = execFileSync('git', ['archive', '--format=tar', 'HEAD'], { cwd: REPO_ROOT, maxBuffer: 1024 * 1024 * 512 });
  const tarPath = path.join(stagingDir, 'source.tar');
  fs.writeFileSync(tarPath, archiveBuf);
  const extractDir = path.join(stagingDir, 'betpro-ai');
  fs.mkdirSync(extractDir, { recursive: true });
  execFileSync('tar', ['-xf', tarPath, '-C', extractDir]);
  fs.rmSync(tarPath, { force: true });

  // 2. Strip what production does not need.
  for (const rel of EXCLUDE_PATHS) {
    const abs = path.join(extractDir, rel);
    if (fs.existsSync(abs)) {
      fs.rmSync(abs, { recursive: true, force: true });
      console.log(`excluded: ${rel}`);
    }
  }

  // 3. Defensive: refuse to package a real .env or any secret-shaped file
  // that should never have been tracked in the first place. git archive
  // already excludes untracked files (a real .env is gitignored), but this
  // is a second, explicit gate specifically for the package output.
  const forbiddenEnvPattern = /(^|\/)\.env(\.(?!example$|sample$|template$|dist$).*)?$/;
  const walk = (dir, base = '') => {
    const found = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const relPath = base ? `${base}/${entry.name}` : entry.name;
      if (entry.isDirectory()) found.push(...walk(path.join(dir, entry.name), relPath));
      else if (forbiddenEnvPattern.test(relPath) && entry.name !== '.env.example') found.push(relPath);
    }
    return found;
  };
  const forbiddenEnvFiles = walk(extractDir);
  if (forbiddenEnvFiles.length) {
    console.error(`REFUSING TO PACKAGE: found forbidden env file(s) in the tracked tree: ${forbiddenEnvFiles.join(', ')}`);
    fs.rmSync(stagingDir, { recursive: true, force: true });
    process.exitCode = 1;
    return;
  }
  console.log('verified: no real .env or secret-shaped env file included');

  // 4. Create an empty data/ directory (for the operator to restore a
  // backup into) and a README pointing at the exact restore steps.
  fs.mkdirSync(path.join(extractDir, 'data'), { recursive: true });
  fs.writeFileSync(
    path.join(extractDir, 'data', 'README.txt'),
    'Empty on purpose. Restore a backup here as data/betpro-standalone.sqlite\n' +
      '(see docs/STANDALONE_PRODUCTION.md "Backup & Restore"), or leave empty to\n' +
      'start BetPro with a fresh database.\n'
  );

  // 5. Verify the package actually contains what it needs to run.
  const mustExist = ['worker.js', 'src/standalone/server.js', 'package.json', '.env.example', 'scripts/start-standalone.sh'];
  const missing = mustExist.filter((rel) => !fs.existsSync(path.join(extractDir, rel)));
  if (missing.length) {
    console.error(`REFUSING TO PACKAGE: missing required file(s): ${missing.join(', ')}`);
    fs.rmSync(stagingDir, { recursive: true, force: true });
    process.exitCode = 1;
    return;
  }
  for (const rel of mustExist) console.log(`verified present: ${rel}`);

  // 6. Package into a single .tar.gz.
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  execFileSync('tar', ['-czf', outPath, '-C', stagingDir, 'betpro-ai']);
  fs.rmSync(stagingDir, { recursive: true, force: true });

  const sizeMb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
  console.log(`\nDONE: ${outPath} (${sizeMb} MB)`);
  console.log('\nTo deploy on another machine:');
  console.log(`  tar -xzf ${path.basename(outPath)}`);
  console.log('  cd betpro-ai');
  console.log('  cp .env.example .env   # fill in real values');
  console.log('  cp /path/to/backup.sqlite data/betpro-standalone.sqlite   # optional - restores prior data');
  console.log('  npm run start:standalone');
}

main();
