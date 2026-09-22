#!/usr/bin/env node
// Generates a real Caddyfile from deploy/caddy/Caddyfile.template, substituting {{DOMAIN}} for
// the real public hostname (from BETPRO_PUBLIC_BASE_URL, already the single source of truth this
// codebase uses everywhere else for the Telegram webhook URL - see .env.example). Never installs
// Caddy, never touches /etc/caddy, never runs sudo or systemctl itself - only prints the exact
// commands, matching every other generate-*.mjs script's rule.
//
// Usage: node scripts/generate-caddy-config.mjs [--domain betproai.duckdns.org]
// (reads BETPRO_PUBLIC_BASE_URL from the environment/.env if --domain is not passed)
'use strict';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = path.join(SCRIPT_DIR, '..', 'deploy', 'caddy', 'Caddyfile.template');
const OUTPUT_DIR = path.join(SCRIPT_DIR, '..', 'deploy', 'caddy', 'generated');

function text(value) { return String(value ?? '').trim(); }

function domainFromPublicBaseUrl(raw) {
  const value = text(raw);
  if (!value) return null;
  try { return new URL(value).hostname || null; } catch { return null; }
}

function parseArgs(argv) {
  const args = { domain: domainFromPublicBaseUrl(process.env.BETPRO_PUBLIC_BASE_URL) };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--domain' && argv[i + 1]) { args.domain = text(argv[i + 1]); i += 1; }
  }
  return args;
}

function generate(domain) {
  if (!domain) throw new Error('DOMAIN_REQUIRED: pass --domain <your-free-dns-name> or set BETPRO_PUBLIC_BASE_URL to a real https:// URL first.');
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const content = fs.readFileSync(TEMPLATE_PATH, 'utf8').replaceAll('{{DOMAIN}}', domain);
  const outputPath = path.join(OUTPUT_DIR, 'Caddyfile');
  fs.writeFileSync(outputPath, content);
  return outputPath;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  let outputPath;
  try {
    outputPath = generate(args.domain);
  } catch (error) {
    console.error(`[generate-caddy-config] ${text(error?.message || error)}`);
    process.exitCode = 2;
    return;
  }
  console.log(`[generate-caddy-config] generated ${outputPath} for domain "${args.domain}".`);
  console.log('');
  console.log('[generate-caddy-config] Nothing was installed. On a Debian/Ubuntu host, Caddy is a normal');
  console.log('system package (official repo, no sudo run here - review and run yourself):');
  console.log('');
  console.log('  sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl');
  console.log('  curl -1sLf \'https://dl.cloudsmith.io/public/caddy/stable/gpg.key\' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg');
  console.log('  curl -1sLf \'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt\' | sudo tee /etc/apt/sources.list.d/caddy-stable.list');
  console.log('  sudo apt update && sudo apt install -y caddy');
  console.log(`  sudo cp ${outputPath} /etc/caddy/Caddyfile`);
  console.log('  sudo systemctl reload caddy');
  console.log('');
  console.log('  # Caddy needs ports 80 and 443 reachable from the internet for Let\'s Encrypt + the');
  console.log('  # webhook itself - open them in your cloud provider\'s firewall/security list AND the');
  console.log('  # host\'s own firewall (e.g. Oracle Cloud: both the VCN security list/NSG and iptables).');
  console.log('  # See docs/SELF_HOSTED_24_7.md "Free forever: Oracle Cloud Always Free" for the exact steps.');
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) main();

export { generate, domainFromPublicBaseUrl, parseArgs };
