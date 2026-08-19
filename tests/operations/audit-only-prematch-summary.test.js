const test = require('node:test');
const assert = require('node:assert/strict');
const { buildAuditOnlyPrematchSummary, renderAuditOnlyPrematchSummary } = require('../../scripts/audit-only-prematch-summary');

test('audit-only summary exposes aggregate recovery evidence without leaking candidate/provider detail', () => {
  const sensitive = {
    homeTeam: 'SECRET HOME FC',
    awayTeam: 'SECRET AWAY FC',
    fixtureId: 'fixture-secret-991',
    decimalOdd: 2.37,
    fingerprint: 'deadbeefcafe',
    rawProviderBody: 'RAW_PROVIDER_SECRET'
  };
  const result = {
    ok: true,
    ready: false,
    completedAt: '2026-08-19T08:00:00.000Z',
    source: 'the-odds-api',
    selectedProvider: 'the-odds-api',
    eventsReceived: 106,
    opportunitiesAccepted: 0,
    opportunitiesRejected: 220,
    blockers: ['INSUFFICIENT_BOOKMAKERS'],
    rejectionReasons: { insufficient_bookmakers: 46, stale_quote: 174 },
    bestPick: sensitive,
    picks: [sensitive],
    blocked: [{ ...sensitive }],
    diagnostics: { keys: { apiFootball: { fingerprint: sensitive.fingerprint } }, rawProviderBody: sensitive.rawProviderBody },
    metrics: {
      consensus: {
        processed: 12,
        eligible: 0,
        generated: 9,
        blockedInsufficientBookmakers: 46,
        blockedIncompleteMarket: 3,
        blockedInvalidOdds: 0,
        blockedStale: 174,
        blockedUnstableConsensus: 2,
        exploratoryOnly: 8,
        bet365Reference: {
          requested: true,
          reused: 1,
          joined: 2,
          unmatched: 10,
          diagnostics: {
            apiFootball: {
              attempted: true,
              targetCandidatesAttempted: 12,
              uniqueEventsAttempted: 12,
              recoveredEvents: 2,
              rateLimited: false,
              attempts: [{ ...sensitive }]
            },
            rawProviderBody: sensitive.rawProviderBody
          }
        }
      }
    },
    safety: {
      mode: 'AUDIT_ONLY_REAL_MARKET_SCAN',
      telegramPrivateSent: false,
      telegramFreeSent: false,
      telegramPremiumSent: false,
      shadowLedgerRecordsCreated: 0,
      humanReviewRequired: true,
      automaticApproval: false,
      automaticBetting: false,
      payments: false
    },
    externalEffects: { xPublished: false, telegramSent: false, betPlaced: false, paymentExecuted: false }
  };

  const summary = buildAuditOnlyPrematchSummary(result, { runId: 12345, headSha: 'abc123' });
  assert.equal(summary.eventsReceived, 106);
  assert.equal(summary.bet365Recovery.apiFootball.targetCandidatesAttempted, 12);
  assert.equal(summary.bet365Recovery.apiFootball.recoveredEvents, 2);
  assert.deepEqual(summary.rejectionReasons, { insufficient_bookmakers: 46, stale_quote: 174 });
  assert.deepEqual(summary.dominantRejections, [
    { code: 'stale_quote', count: 174 },
    { code: 'insufficient_bookmakers', count: 46 }
  ]);
  assert.equal(summary.safety.humanReviewRequired, true);

  const rendered = renderAuditOnlyPrematchSummary(result, { runId: 12345, headSha: 'abc123' });
  for (const forbidden of Object.values(sensitive).map(String)) assert.equal(rendered.includes(forbidden), false, `must not leak ${forbidden}`);
});

test('audit-only summary keeps dominant rejection evidence when explicit blockers are empty', () => {
  const summary = buildAuditOnlyPrematchSummary({
    ready: false,
    blockers: [],
    rejectionReasons: {
      market_exploratory_only: 32116,
      duplicate_opportunity: 5052,
      stale_quote: 32664,
      market_incomplete: 5693
    }
  });
  assert.deepEqual(summary.blockers, []);
  assert.deepEqual(summary.dominantRejections.slice(0, 2), [
    { code: 'stale_quote', count: 32664 },
    { code: 'market_exploratory_only', count: 32116 }
  ]);
});

test('audit-only summary ignores unsafe blocker/rejection keys instead of echoing arbitrary text', () => {
  const rendered = renderAuditOnlyPrematchSummary({
    blockers: ['SAFE_BLOCKER', 'Secret Team vs Other Team'],
    rejectionReasons: { stale_quote: 3, 'Secret Team': 99 }
  });
  assert.match(rendered, /SAFE_BLOCKER/);
  assert.match(rendered, /stale_quote/);
  assert.doesNotMatch(rendered, /Secret Team/);
});
