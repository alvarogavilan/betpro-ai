import { buildAuditablePickProposal } from '../intelligence/auditable-pick-proposal.js';
import { authorizeHistoricalAdmin } from './historical-backfill-admin.js';

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store'
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

async function bodyJson(request) {
  try { return await request.json(); } catch { return null; }
}

export async function handleInternalPickProposalAdmin(request, env = {}) {
  const url = new URL(request.url);
  const auth = authorizeHistoricalAdmin(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const safety = {
    publish: false,
    telegram: false,
    x: false,
    betting: false,
    payments: false,
    humanReviewRequired: true
  };

  if (url.pathname !== '/api/admin/picks/propose') {
    return json({ ok: false, error: 'not_found', safety }, 404);
  }
  if (request.method !== 'POST') {
    return json({ ok: false, error: 'method_not_allowed', safety }, 405);
  }

  const body = await bodyJson(request);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ ok: false, error: 'invalid_json_body', safety }, 400);
  }

  const proposal = buildAuditablePickProposal({
    candidate: body.candidate,
    memories: body.memories,
    sportsThesis: body.sportsThesis,
    dataQualityScore: body.dataQualityScore,
    minimumSample: body.minimumSample,
    minimumSimilarity: body.minimumSimilarity,
    minimumWinRate: body.minimumWinRate,
    minimumDataQuality: body.minimumDataQuality,
    maximumLiveAgeSeconds: body.maximumLiveAgeSeconds,
    limit: body.limit,
    source: body.source || 'admin-protected-route',
    now: body.now
  });

  return json({
    ok: proposal.status === 'PENDING_HUMAN_REVIEW',
    proposal,
    safety,
    persisted: false,
    published: false,
    executed: false
  }, proposal.status === 'PENDING_HUMAN_REVIEW' ? 200 : 409);
}

export const INTERNAL_PICK_PROPOSAL_ROUTE = '/api/admin/picks/propose';
