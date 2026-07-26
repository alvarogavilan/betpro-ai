import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPublicProductionSummary, summarizePickStatus, summarizeXStatus, buildFetchDiagnostics } from '../scripts/public-production-status-summary.mjs';

test('unreadable endpoints remain explicit blockers and never imply success', () => {
  const summary = buildPublicProductionSummary({ pickBody:{}, pickHttpStatus:0, xBody:{}, xHttpStatus:0, sha:'abc' });
  assert.equal(summary.ok, false);
  assert.equal(summary.pick.state, 'CURRENT_PRODUCTION_STATUS_UNREADABLE');
  assert.equal(summary.x.state, 'X_PRODUCTION_STATUS_UNREADABLE');
  assert.equal(summary.overall.firstPickVerified, false);
  assert.equal(summary.overall.xPublicationVerified, false);
});

test('pick success requires immutable receipt-presence proof and exposes no private identifiers', () => {
  const raw = {
    ok:true,
    version:'runtime-v1',
    verifiedPrivateReceiptEver:true,
    privateReview:{reviewRequested:true,messageReceiptPresent:true,chatReceiptPresent:true,messageId:999,chatId:'private-secret'},
    scheduler:{enabled:true,status:'completed',source:'remote',lastRunAt:'2026-07-21T20:00:00Z',ageMinutes:3,fresh:true},
    metrics:{eventsReceived:12,opportunitiesAccepted:4,opportunitiesRejected:8,picksReadyForReview:1,providerError:null},
    candidate:{fixture:'must-not-leak'},
    odds:{price:2.1}
  };
  const result = summarizePickStatus(raw, 200);
  const serialized = JSON.stringify(result);
  assert.equal(result.state, 'PRIVATE_TELEGRAM_RECEIPT_PRESENCE_VERIFIED');
  assert.equal(result.verifiedPrivateReceiptEver, true);
  assert.doesNotMatch(serialized, /999|private-secret|must-not-leak|2\.1/);
});

test('X readiness is not publication and only a verified provider postId qualifies', () => {
  const ready = summarizeXStatus({
    ok:true,
    version:'x-v1',
    oauthConfigured:true,
    automaticPublishing:{enabled:true,ready:true,blockers:[]},
    lastAutomaticPublication:{verified:false,postId:null,totalPublished:0}
  }, 200);
  assert.equal(ready.state, 'X_READY_WITHOUT_VERIFIED_POST');
  assert.equal(ready.verifiedPostId, null);

  const published = summarizeXStatus({
    ok:true,
    version:'x-v1',
    oauthConfigured:true,
    automaticPublishing:{enabled:true,ready:true,blockers:[]},
    lastAutomaticPublication:{verified:true,postId:'x-real-123',publishedAt:'2026-07-21T20:00:00Z',totalPublished:1}
  }, 200);
  assert.equal(published.state, 'X_POST_ID_VERIFIED');
  assert.equal(published.verifiedPostId, 'x-real-123');
});

test('observability contract is surfaced from the pick-status payload and flagged when absent', () => {
  const withObservability = summarizePickStatus({
    ok: true,
    observability: {
      schemaVersion: 'pick-status-observability-v1',
      deploymentSha: 'abc123',
      runtimeVersion: 'v90',
      nearestBlocker: { prematch: { blockerCode: 'PREMATCH_NO_CANDIDATE' }, live: { blockerCode: 'LIVE_NO_CANDIDATE' } }
    }
  }, 200);
  assert.equal(withObservability.observability.present, true);
  assert.equal(withObservability.observability.schemaVersion, 'pick-status-observability-v1');
  assert.equal(withObservability.observability.deploymentSha, 'abc123');
  assert.equal(withObservability.observability.nearestBlockerPrematch, 'PREMATCH_NO_CANDIDATE');
  assert.equal(withObservability.observability.nearestBlockerLive, 'LIVE_NO_CANDIDATE');

  const withoutObservability = summarizePickStatus({ ok: true }, 200);
  assert.equal(withoutObservability.observability.present, false);
  assert.equal(withoutObservability.observability.schemaVersion, null);

  const summary = buildPublicProductionSummary({ pickBody: { ok: true }, pickHttpStatus: 200, xBody: { ok: true }, xHttpStatus: 200 });
  assert.equal(summary.validation.observabilitySchemaMissing, true);
  assert.deepEqual(summary.validation.reasons, ['OBSERVABILITY_SCHEMA_VERSION_MISSING']);
});

test('fetch diagnostics classify DNS, TLS, proxy and timeout curl failures without inventing evidence', () => {
  assert.equal(buildFetchDiagnostics({ stderrText: 'curl: (6) Could not resolve host: example.invalid' }).networkErrorClass, 'DNS_RESOLUTION_FAILED');
  assert.equal(buildFetchDiagnostics({ stderrText: 'curl: (35) SSL routines: certificate verify failed' }).networkErrorClass, 'TLS_ERROR');
  assert.equal(buildFetchDiagnostics({ stderrText: 'curl: (56) CONNECT tunnel failed, response 403' }).networkErrorClass, 'PROXY_DENIED');
  assert.equal(buildFetchDiagnostics({ stderrText: 'curl: (28) Connection timed out' }).networkErrorClass, 'TIMEOUT');
  assert.equal(buildFetchDiagnostics({}).networkErrorClass, null);
  const diag = buildFetchDiagnostics({ targetUrl: 'https://example.test/x', httpStatus: '0', curlExitCode: '56', stderrText: 'CONNECT tunnel failed, response 403' });
  assert.equal(diag.targetUrl, 'https://example.test/x');
  assert.equal(diag.httpStatus, 0);
  assert.equal(diag.curlExitCode, 56);
});

test('summary safety contract forbids secret, candidate, odds and Telegram identifier exposure', () => {
  const summary = buildPublicProductionSummary({
    pickBody:{ok:true,scheduler:{enabled:true,fresh:true},metrics:{eventsReceived:0}},pickHttpStatus:200,
    xBody:{ok:true,oauthConfigured:false,automaticPublishing:{blockers:[]}},xHttpStatus:200
  });
  assert.deepEqual(summary.safety, {
    readOnly:true,
    publicEndpointsOnly:true,
    secretsUsed:false,
    candidateDetailsExposed:false,
    oddsExposed:false,
    telegramIdsExposed:false,
    automaticBetting:false,
    payments:false,
    humanReviewRequired:true,
    noSuccessWithoutReceiptOrPostId:true
  });
});
