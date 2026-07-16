import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildFirstPickReviewSummary } from '../src/operations/first-pick-review-summary.js';

function readJson(path, fallback = null) {
  if (!fs.existsSync(path)) return fallback;
  try { return JSON.parse(fs.readFileSync(path, 'utf8')); } catch { return fallback; }
}

export function buildWatcherReviewSummary({ coverage = {}, diagnostic = {}, shadow = null, request = null } = {}) {
  const record = shadow?.record || shadow || request || null;
  return buildFirstPickReviewSummary({ coverage, diagnostic, record });
}

function runCli() {
  const summary = buildWatcherReviewSummary({
    coverage: readJson('market-scan-coverage.json', {}),
    diagnostic: readJson('first-pick-diagnostic.json', {}),
    shadow: readJson('shadow-ledger.json', null),
    request: readJson('shadow-ledger-request.json', null)
  });
  fs.writeFileSync('first-pick-review-summary.json', JSON.stringify(summary, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) runCli();
