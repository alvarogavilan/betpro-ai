'use strict';

function finite(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function safeBoolean(value) {
  return value === true;
}

function buildAuditOnlyPrematchSummary(result = {}, meta = {}) {
  const consensus = result?.metrics?.consensus || {};
  const reference = consensus?.bet365Reference || {};
  const apiFootball = reference?.diagnostics?.apiFootball || {};
  const safety = result?.safety || {};
  const external = result?.externalEffects || {};
  const rejectionReasons = result?.rejectionReasons && typeof result.rejectionReasons === 'object'
    ? Object.fromEntries(Object.entries(result.rejectionReasons)
        .filter(([key, value]) => /^[a-z0-9_]+$/i.test(String(key)) && Number.isFinite(Number(value)))
        .map(([key, value]) => [String(key), Number(value)]))
    : {};
  const blockers = Array.isArray(result?.blockers)
    ? result.blockers.map(value => String(value)).filter(value => /^[A-Z0-9_:-]+$/.test(value)).slice(0, 40)
    : [];
  const dominantRejections = Object.entries(rejectionReasons)
    .filter(([, count]) => Number(count) > 0)
    .sort((left, right) => Number(right[1]) - Number(left[1]) || String(left[0]).localeCompare(String(right[0])))
    .slice(0, 10)
    .map(([code, count]) => ({ code, count: Number(count) }));

  return {
    schema: 'BETPRO_AUDIT_ONLY_PREMATCH_SANITIZED_V1',
    runId: meta.runId ? String(meta.runId) : null,
    headSha: meta.headSha ? String(meta.headSha) : null,
    observedAt: result?.completedAt || result?.fetchedAt || null,
    source: result?.source || null,
    selectedProvider: result?.selectedProvider || null,
    ok: result?.ok === true,
    ready: result?.ready === true,
    eventsReceived: finite(result?.eventsReceived),
    opportunitiesAccepted: finite(result?.opportunitiesAccepted),
    opportunitiesRejected: finite(result?.opportunitiesRejected),
    blockers,
    rejectionReasons,
    dominantRejections,
    consensus: {
      processed: finite(consensus?.processed),
      eligible: finite(consensus?.eligible),
      generated: finite(consensus?.generated),
      blockedInsufficientBookmakers: finite(consensus?.blockedInsufficientBookmakers),
      blockedIncompleteMarket: finite(consensus?.blockedIncompleteMarket),
      blockedInvalidOdds: finite(consensus?.blockedInvalidOdds),
      blockedStale: finite(consensus?.blockedStale),
      blockedUnstableConsensus: finite(consensus?.blockedUnstableConsensus),
      exploratoryOnly: finite(consensus?.exploratoryOnly)
    },
    bet365Recovery: {
      requested: safeBoolean(reference?.requested),
      reused: finite(reference?.reused),
      joined: finite(reference?.joined),
      unmatched: finite(reference?.unmatched),
      apiFootball: {
        attempted: safeBoolean(apiFootball?.attempted),
        targetCandidatesAttempted: finite(apiFootball?.targetCandidatesAttempted),
        uniqueEventsAttempted: finite(apiFootball?.uniqueEventsAttempted),
        recoveredEvents: finite(apiFootball?.recoveredEvents),
        rateLimited: safeBoolean(apiFootball?.rateLimited)
      }
    },
    safety: {
      mode: safety?.mode || null,
      telegramPrivateSent: safeBoolean(safety?.telegramPrivateSent),
      telegramFreeSent: safeBoolean(safety?.telegramFreeSent),
      telegramPremiumSent: safeBoolean(safety?.telegramPremiumSent),
      shadowLedgerRecordsCreated: finite(safety?.shadowLedgerRecordsCreated),
      humanReviewRequired: safeBoolean(safety?.humanReviewRequired),
      automaticApproval: safeBoolean(safety?.automaticApproval),
      automaticBetting: safeBoolean(safety?.automaticBetting),
      payments: safeBoolean(safety?.payments),
      xPublished: safeBoolean(external?.xPublished),
      telegramSent: safeBoolean(external?.telegramSent),
      betPlaced: safeBoolean(external?.betPlaced),
      paymentExecuted: safeBoolean(external?.paymentExecuted)
    }
  };
}

function renderAuditOnlyPrematchSummary(result = {}, meta = {}) {
  const summary = buildAuditOnlyPrematchSummary(result, meta);
  return [
    '### Audit-only PREMATCH sanitized summary',
    '',
    '```json',
    JSON.stringify(summary, null, 2),
    '```'
  ].join('\n');
}

if (require.main === module) {
  const fs = require('node:fs');
  const inputPath = process.argv[2] || 'audit-only-scan-result.json';
  const outputPath = process.argv[3] || 'audit-only-scan-summary.md';
  const result = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  fs.writeFileSync(outputPath, renderAuditOnlyPrematchSummary(result, {
    runId: process.env.GITHUB_RUN_ID || null,
    headSha: process.env.GITHUB_SHA || null
  }));
}

module.exports = { buildAuditOnlyPrematchSummary, renderAuditOnlyPrematchSummary };
