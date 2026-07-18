import { enqueueMultichannelCampaign, listMultichannelCampaigns, listMultichannelErrors, processNextMultichannelJob } from '../marketing/multichannel-marketing-os.js';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const text = (value) => String(value ?? '').trim();
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

function tokenFrom(request) {
  const bearer = text(request.headers.get('authorization'));
  return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token'));
}

function sameText(left, right) {
  const a = text(left), b = text(right);
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return mismatch === 0;
}

async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch { return null; }
}

export async function handleMultichannelMarketingAdmin(request, env = {}) {
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);
  const path = new URL(request.url).pathname;
  if (path === '/api/admin/marketing/multichannel/campaigns') {
    if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json(await listMultichannelCampaigns(env));
  }
  if (path === '/api/admin/marketing/multichannel/errors') {
    if (request.method !== 'GET') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return json(await listMultichannelErrors(env));
  }
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  if (path === '/api/admin/marketing/multichannel/enqueue') {
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: 'invalid_json' }, 400);
    const result = await enqueueMultichannelCampaign(env, body);
    return json(result, result.ok ? 202 : 422);
  }
  if (path === '/api/admin/marketing/multichannel/process-next') {
    const result = await processNextMultichannelJob(env);
    return json(result, result.ok ? 200 : 502);
  }
  return json({ ok: false, error: 'not_found' }, 404);
}

export async function runScheduledMultichannelMarketing(env = {}) {
  if (String(env.BETPRO_MULTICHANNEL_MARKETING_ENABLED || '').toLowerCase() !== 'true') {
    return { ok: true, processed: false, skipped: 'multichannel_marketing_disabled' };
  }
  return processNextMultichannelJob(env);
}

export default { handleMultichannelMarketingAdmin, runScheduledMultichannelMarketing };