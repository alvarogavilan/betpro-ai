import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

function readJson(path, fallback = null) {
  if (!fs.existsSync(path)) return fallback;
  try { return JSON.parse(fs.readFileSync(path, 'utf8')); } catch { return fallback; }
}
function text(value) { return typeof value === 'string' ? value.trim() : ''; }
function number(value, fallback = 0) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function list(value) { return Array.isArray(value) ? value : []; }
function unique(values = [], limit = 12) { return [...new Set(values.map(text).filter(Boolean))].slice(0, limit); }
function httpReadable(status, body) { const code = Number(status); return code >= 200 && code < 300 && body?.ok === true; }

function pickNearestBlocker(status = {}) {
  const lanes = object(status.pickLanes || status.lanes || status.operationalStatus);
  for (const laneName of ['prematch', 'live', 'combination']) {
    const blocker = text(lanes?.[laneName]?.nearestBlocker);
    if (blocker) return blocker;
  }
  const providerError = text(status?.metrics?.providerError);
  if (providerError) return providerError;
  if (status?.scheduler?.enabled !== true) return 'PICK_SCHEDULER_DISABLED';
  if (status?.scheduler?.fresh === false) return 'PICK_STATUS_STALE';
  if (number(status?.metrics?.eventsReceived) === 0) return 'NO_PROVIDER_EVENTS';
  if (number(status?.metrics?.picksReadyForReview) === 0) return 'NO_GOVERNED_PICK_READY';
  return 'PRIVATE_TELEGRAM_RECEIPT_NOT_VERIFIED';
}

export function summarizePickStatus(body = {}, httpStatus = 0) {
  const readable = httpReadable(httpStatus, body);
  if (!readable) {
    return {
      readable: false,
      httpStatus: number(httpStatus),
      state: 'CURRENT_PRODUCTION_STATUS_UNREADABLE',
      runtimeVersion: null,
      verifiedPrivateReceiptEver: false,
      currentReviewReceiptPresent: false,
      nearestBlocker: 'CURRENT_PRODUCTION_STATUS_UNREADABLE'
    };
  }
  const current = object(body.privateReview);
  const receiptEver = body.verifiedPrivateReceiptEver === true;
  const currentReceipt = current.reviewRequested === true && current.messageReceiptPresent === true && current.chatReceiptPresent === true;
  const lanes = object(body.pickLanes || body.lanes || body.operationalStatus);
  return {
    readable: true,
    httpStatus: number(httpStatus),
    state: receiptEver ? 'PRIVATE_TELEGRAM_RECEIPT_PRESENCE_VERIFIED' : 'FIRST_PICK_NOT_VERIFIED',
    runtimeVersion: text(body.runtimeVersion || body.version) || null,
    scheduler: {
      enabled: body?.scheduler?.enabled === true,
      status: text(body?.scheduler?.status) || null,
      source: text(body?.scheduler?.source) || null,
      lastRunAt: text(body?.scheduler?.lastRunAt) || null,
      ageMinutes: Number.isFinite(Number(body?.scheduler?.ageMinutes)) ? Number(body.scheduler.ageMinutes) : null,
      fresh: body?.scheduler?.fresh === true
    },
    metrics: {
      eventsReceived: number(body?.metrics?.eventsReceived),
      opportunitiesAccepted: number(body?.metrics?.opportunitiesAccepted),
      opportunitiesRejected: number(body?.metrics?.opportunitiesRejected),
      picksReadyForReview: number(body?.metrics?.picksReadyForReview),
      providerError: text(body?.metrics?.providerError) || null
    },
    lanes: {
      prematch: object(lanes.prematch),
      live: object(lanes.live),
      combination: object(lanes.combination),
      overall: object(lanes.overall)
    },
    verifiedPrivateReceiptEver: receiptEver,
    currentReviewReceiptPresent: currentReceipt,
    currentReview: {
      attempted: current.attempted === true,
      ok: current.ok === true,
      stage: text(current.stage) || null,
      reviewRequested: current.reviewRequested === true,
      blockers: unique(list(current.blockers)),
      error: text(current.error) || null
    },
    nearestBlocker: receiptEver ? null : pickNearestBlocker(body)
  };
}

export function summarizeXStatus(body = {}, httpStatus = 0) {
  const readable = httpReadable(httpStatus, body);
  if (!readable) {
    return {
      readable: false,
      httpStatus: number(httpStatus),
      state: 'X_PRODUCTION_STATUS_UNREADABLE',
      oauthConfigured: false,
      verifiedPostId: null,
      nearestBlocker: 'X_PRODUCTION_STATUS_UNREADABLE'
    };
  }
  const publication = object(body.lastAutomaticPublication);
  const postId = publication.verified === true ? text(publication.postId) : '';
  const automatic = object(body.automaticPublishing);
  const blockers = unique(list(automatic.blockers));
  let state = 'X_NOT_PUBLISHED';
  let nearestBlocker = blockers[0] || null;
  if (postId) {
    state = 'X_POST_ID_VERIFIED';
    nearestBlocker = null;
  } else if (body.oauthConfigured !== true) {
    state = 'X_OAUTH_INCOMPLETE';
    nearestBlocker = 'X_OAUTH_CREDENTIALS_INCOMPLETE';
  } else if (automatic.ready === true) {
    state = 'X_READY_WITHOUT_VERIFIED_POST';
    nearestBlocker = 'X_PROVIDER_POST_ID_NOT_VERIFIED';
  }
  return {
    readable: true,
    httpStatus: number(httpStatus),
    state,
    runtimeVersion: text(body.version) || null,
    oauthConfigured: body.oauthConfigured === true,
    automaticPublishing: {
      enabled: automatic.enabled === true,
      ready: automatic.ready === true,
      blockers
    },
    queue: {
      depth: number(body?.queue?.depth),
      dueApproved: number(body?.queue?.dueApproved),
      scheduledFuture: number(body?.queue?.scheduledFuture),
      failed: number(body?.queue?.failed)
    },
    verifiedPostId: postId || null,
    publishedAt: postId ? text(publication.publishedAt) || null : null,
    totalPublishedWithPostId: postId ? number(publication.totalPublished, 1) : 0,
    nearestBlocker
  };
}

export function buildPublicProductionSummary({ pickBody = {}, pickHttpStatus = 0, xBody = {}, xHttpStatus = 0, sha = null, runId = null, at = new Date().toISOString() } = {}) {
  const pick = summarizePickStatus(pickBody, pickHttpStatus);
  const x = summarizeXStatus(xBody, xHttpStatus);
  return {
    ok: pick.readable && x.readable,
    version: 'betpro-public-production-status-mirror-v1',
    at,
    sha: text(sha) || null,
    runId: text(runId) || null,
    pick,
    x,
    overall: {
      firstPickVerified: pick.verifiedPrivateReceiptEver === true,
      xPublicationVerified: Boolean(x.verifiedPostId),
      nearestBlocker: pick.nearestBlocker || x.nearestBlocker || null
    },
    safety: {
      readOnly: true,
      publicEndpointsOnly: true,
      secretsUsed: false,
      candidateDetailsExposed: false,
      oddsExposed: false,
      telegramIdsExposed: false,
      automaticBetting: false,
      payments: false,
      humanReviewRequired: true,
      noSuccessWithoutReceiptOrPostId: true
    }
  };
}

function runCli() {
  const summary = buildPublicProductionSummary({
    pickBody: readJson('public-pick-status.json', {}),
    pickHttpStatus: process.env.PUBLIC_PICK_HTTP_STATUS,
    xBody: readJson('public-x-status.json', {}),
    xHttpStatus: process.env.PUBLIC_X_HTTP_STATUS,
    sha: process.env.GITHUB_SHA,
    runId: process.env.GITHUB_RUN_ID
  });
  fs.writeFileSync('public-production-status-summary.json', JSON.stringify(summary, null, 2));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) runCli();
