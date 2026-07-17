import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildFirstPickReviewSummary } from '../src/operations/first-pick-review-summary.js';

function readJson(path, fallback = null) {
  if (!fs.existsSync(path)) return fallback;
  try { return JSON.parse(fs.readFileSync(path, 'utf8')); } catch { return fallback; }
}

export function buildWatcherReviewSummary({ coverage = {}, diagnostic = {}, shadow = null, request = null, bet365 = null } = {}) {
  const persistedRecord = shadow?.record || shadow || null;
  const requestedProposal = request?.proposal || null;
  const record = requestedProposal
    ? {
        ...requestedProposal,
        recordId: persistedRecord?.recordId ?? requestedProposal.recordId ?? null,
        state: persistedRecord?.state ?? requestedProposal.state ?? requestedProposal.status ?? null,
        humanReviewApproved: request?.humanReviewApproved === true
      }
    : persistedRecord;
  const gateBlocker = bet365?.ok === false
    ? bet365.blocker || 'BET365_PROVIDER_CAPABILITY_REQUIRED'
    : null;
  const effectiveDiagnostic = gateBlocker
    ? {
        ...diagnostic,
        ready: false,
        stage: 'BET365_PROVIDER_GATE',
        blockers: Array.from(new Set([gateBlocker, ...(Array.isArray(diagnostic?.blockers) ? diagnostic.blockers : [])])),
        bet365ProviderVerification: bet365
      }
    : diagnostic;
  return buildFirstPickReviewSummary({ coverage, diagnostic: effectiveDiagnostic, record });
}

function runCli() {
  const summary = buildWatcherReviewSummary({
    coverage: readJson('market-scan-coverage.json', {}),
    diagnostic: readJson('first-pick-diagnostic.json', {}),
    shadow: readJson('shadow-ledger.json', null),
    request: readJson('shadow-ledger-request.json', null),
    bet365: readJson('bet365-provider-verification.json', null)
  });
  fs.writeFileSync('first-pick-review-summary.json', JSON.stringify(summary, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) runCli();
