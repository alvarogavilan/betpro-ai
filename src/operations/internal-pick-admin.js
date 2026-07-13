import { buildAuditablePickProposal } from '../intelligence/auditable-pick-proposal.js';
import { runControlledPickPipeline } from '../intelligence/controlled-pick-runner.js';
import { evaluateFirstPickReadiness } from './first-pick-readiness.js';
import { runControlledRemoteProbe } from './controlled-remote-probe.js';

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
    '/api/admin/picks/proposals/build',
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

  if (url.pathname === '/api/admin/picks/proposals/run-fixture') {
    const run = runControlledPickPipeline({ ...body, mode: 'fixture' });
    return json({ ok: run.ready, run, safety, externalEffectsExecuted: false }, run.ready ? 200 : 422);
  }

  const proposal = buildAuditablePickProposal(body);
  return json({
    ok: proposal.status === 'PENDING_HUMAN_REVIEW',
    proposal,
    safety,
    externalEffectsExecuted: false
  }, proposal.status === 'PENDING_HUMAN_REVIEW' ? 200 : 422);
}
