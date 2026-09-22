#!/usr/bin/env node
// Generates real systemd unit files from deploy/systemd/*.template (substituting {{REPO_ROOT}}
// for this checkout's real absolute path) into deploy/systemd/generated/ (gitignored - the
// generated files embed a host-specific path, so they can never be one-size-fits-all committed
// files). Never runs sudo, never touches /etc/systemd/system itself - only prints the exact
// commands a human runs to actually install them, matching install-standalone.sh's own "never
// sudo automatically" rule.
//
// Usage: node scripts/generate-systemd-units.mjs [--repo-root <path>]
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR = path.join(SCRIPT_DIR, '..', 'deploy', 'systemd');
const OUTPUT_DIR = path.join(TEMPLATE_DIR, 'generated');

function parseArgs(argv) {
  const args = { repoRoot: path.resolve(SCRIPT_DIR, '..') };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--repo-root' && argv[i + 1]) { args.repoRoot = path.resolve(argv[i + 1]); i += 1; }
  }
  return args;
}

function listTemplates() {
  return fs.readdirSync(TEMPLATE_DIR).filter((name) => name.endsWith('.template'));
}

function generate(repoRoot) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const written = [];
  for (const templateName of listTemplates()) {
    const outputName = templateName.replace(/\.template$/, '');
    const content = fs.readFileSync(path.join(TEMPLATE_DIR, templateName), 'utf8').replaceAll('{{REPO_ROOT}}', repoRoot);
    const outputPath = path.join(OUTPUT_DIR, outputName);
    fs.writeFileSync(outputPath, content);
    written.push(outputPath);
  }
  return written;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(path.join(args.repoRoot, '.env'))) {
    console.warn(`[generate-systemd-units] WARNING: ${path.join(args.repoRoot, '.env')} does not exist yet - the generated units reference it via EnvironmentFile= and will fail to start until it's created (copy .env.example and fill in real values).`);
  }
  const written = generate(args.repoRoot);
  console.log(`[generate-systemd-units] generated ${written.length} unit file(s) in ${OUTPUT_DIR}:`);
  for (const filePath of written) console.log(`  - ${filePath}`);
  console.log('');
  console.log('[generate-systemd-units] Nothing was installed - this script never runs sudo. To actually install and start everything, review the generated files then run:');
  console.log('');
  console.log(`  sudo cp ${OUTPUT_DIR}/*.service ${OUTPUT_DIR}/*.timer /etc/systemd/system/`);
  console.log('  sudo systemctl daemon-reload');
  console.log('  sudo systemctl enable --now betpro-standalone.service');
  console.log('  sudo systemctl enable --now betpro-scan.timer betpro-watchdog.timer betpro-backup.timer betpro-rotate-backups.timer');
  console.log('');
  console.log('  # verify:');
  console.log('  systemctl status betpro-standalone.service');
  console.log('  systemctl list-timers | grep betpro');
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) main();

export { generate, listTemplates, parseArgs };
