import { buildAuditablePickProposal } from '../intelligence/auditable-pick-proposal.js';
import { runControlledPickPipeline } from '../intelligence/controlled-pick-runner.js';
import contextFeedAdapter from '../ingestion/context-feed-adapter.js';
import { evaluateFirstPickReadiness } from './first-pick-readiness.js';
import { runControlledRemoteProbe } from './controlled-remote-probe.js';
import { reserveCriticalWindow } from '../intelligence/api-football-priority-reservation.js';

const { fetchContextSignals } = contextFeedAdapter;

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store'
};

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function tokenFrom(request) {
  const bearer = text(request.headers.get('authorization'));
  if (bearer.toLowerCase().startsWith('bearer ')) return text(bearer.slice(7));
  return text(request.headers.get('x-admin-token'));
}

function sameText(left, right) {
  const a = text(left);
  const b = text(right);
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) {
    mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return mismatch === 0;
}

async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

export async function handleInternalPickAdmin(request, env = {}) {
  const url = new URL(request.url);
  const safety = {
    publish: false,
    telegram: false,
    x: false,
    betting: false,
    payments: false,
    humanReviewRequired: true
  };

  const supported = new Set([
    '/api/admin/picks/readiness',
    '/api/admin/picks/remote-probe',
    '/api/admin/picks/reserve-quiet-window',
    '/api/admin/picks/proposals/build',
    '/api/admin/picks/proposals/build-with-context',
    '/api/admin/picks/proposals/run-fixture'
  ]);
  if (!supported.has(url.pathname)) {
    return json({ ok: false, error: 'not_found', safety }, 404);
  }
  if (request.method !== 'POST') {
    return json({ ok: false, error: 'method_not_allowed', safety }, 405);
  }
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) {
    return json({ ok: false, error: 'unauthorized', safety }, 401);
  }

  const body = await readJson(request);
  if (!body) return json({ ok: false, error: 'invalid_json', safety }, 400);

  if (url.pathname === '/api/admin/picks/readiness') {
    const readiness = evaluateFirstPickReadiness(env, body);
    return json({ ok: readiness.ready, ...readiness }, readiness.ready ? 200 : 409);
  }

  if (url.pathname === '/api/admin/picks/remote-probe') {
    const probe = await runControlledRemoteProbe(env, body);
    return json({ ok: probe.ready, probe }, probe.ready ? 200 : 424);
  }

  // 2026-08-04 (issue #837 follow-through): a manual, zero-provider-call way to activate the same
  // PR #844 priority reservation on demand -- makes the LIVE lane (governed radar scan and the
  // legacy scanAndCacheMatches cron cycle, per PR #846) defer to their own cached/stale fallback
  // for the duration, so a true isolated-window API-Football diagnostic can be taken without any
  // known BetPro consumer making a real call during that window. Writes to KV only; never touches
  // API-Football, odds-api.io, or The Odds API.
  if (url.pathname === '/api/admin/picks/reserve-quiet-window') {
    const reservation = await reserveCriticalWindow(env, Date.now(), body.ttlMs);
    return json({ ok: reservation.reserved === true, reservation, safety, externalEffectsExecuted: false }, reservation.reserved ? 200 : 424);
  }

  if (url.pathname === '/api/admin/picks/proposals/run-fixture') {
    const run = runControlledPickPipeline({ ...body, mode: 'fixture' });
    return json({ ok: run.ready, run, safety, externalEffectsExecuted: false }, run.ready ? 200 : 422);
  }

  let proposalInput = body;
  let contextFeed = null;
  if (url.pathname === '/api/admin/picks/proposals/build-with-context') {
    const candidate = body.candidate || {};
    const fixture = {
      fixtureId: candidate.fixtureId,
      homeTeam: candidate.homeTeam,
      awayTeam: candidate.awayTeam
    };
    if (!text(fixture.fixtureId) || !text(fixture.homeTeam) || !text(fixture.awayTeam)) {
      return json({ ok: false, error: 'fixture_identity_required', safety }, 400);
    }
    contextFeed = await fetchContextSignals(env, fixture);
    if (!contextFeed.ok) {
      return json({ ok: false, error: contextFeed.error, contextFeed, safety, externalEffectsExecuted: false }, 424);
    }
    proposalInput = { ...body, contextualSignals: contextFeed.signals };
  }

  const proposal = buildAuditablePickProposal(proposalInput);
  return json({
    ok: proposal.status === 'PENDING_HUMAN_REVIEW',
    proposal,
    contextFeed,
    safety,
    externalEffectsExecuted: false
  }, proposal.status === 'PENDING_HUMAN_REVIEW' ? 200 : 422);
}
