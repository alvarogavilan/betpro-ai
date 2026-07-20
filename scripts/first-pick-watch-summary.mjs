import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildFirstPickReviewSummary } from '../src/operations/first-pick-review-summary.js';

function readJson(path, fallback = null) {
  if (!fs.existsSync(path)) return fallback;
  try { return JSON.parse(fs.readFileSync(path, 'utf8')); } catch { return fallback; }
}
function providerExecution(readiness={}){
  const recovery=readiness?.providerRecoveryProbe||{};
  const provider=readiness?.provider||{};
  const attempts=Array.isArray(provider.attempts)?provider.attempts:[];
  const health=Array.isArray(readiness?.providerHealth)?readiness.providerHealth:[];
  return {
    recoveryBudget:{
      requested:recovery.requested===true,
      active:recovery.active===true,
      baseDailyBudget:Number(recovery.baseDailyBudget||0)||null,
      effectiveDailyBudget:Number(recovery.effectiveDailyBudget||0)||null,
      maxExtraAttempts:Number(recovery.maxExtraAttempts||0)||0
    },
    requestedProvider:provider.requested||null,
    selectedProvider:provider.selected||null,
    fallbackUsed:provider.fallbackUsed===true,
    attempts:attempts.slice(0,5).map(attempt=>({
      providerId:attempt?.providerId||null,
      ok:attempt?.ok===true,
      errorType:attempt?.errorType||null,
      error:attempt?.error||null
    })),
    quota:health.slice(0,5).map(row=>({
      providerId:row?.providerId||null,
      healthStatus:row?.healthStatus||null,
      budget:Number(row?.quota?.budget||0)||null,
      used:Number(row?.quota?.estimatedCost||0)||0,
      remaining:Number(row?.quota?.remaining||0)||0,
      resetAt:row?.quota?.resetAt||null
    }))
  };
}

export function buildWatcherReviewSummary({ coverage = {}, diagnostic = {}, shadow = null, request = null, bet365 = null, readiness = {} } = {}) {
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
  return {
    ...buildFirstPickReviewSummary({ coverage, diagnostic: effectiveDiagnostic, record }),
    providerExecution:providerExecution(readiness)
  };
}

function runCli() {
  const summary = buildWatcherReviewSummary({
    coverage: readJson('market-scan-coverage.json', {}),
    diagnostic: readJson('first-pick-diagnostic.json', {}),
    shadow: readJson('shadow-ledger.json', null),
    request: readJson('shadow-ledger-request.json', null),
    bet365: readJson('bet365-provider-verification.json', null),
    readiness: readJson('readiness.json', {})
  });
  fs.writeFileSync('first-pick-review-summary.json', JSON.stringify(summary, null, 2));
}

export { providerExecution };
if (import.meta.url === pathToFileURL(process.argv[1]).href) runCli();