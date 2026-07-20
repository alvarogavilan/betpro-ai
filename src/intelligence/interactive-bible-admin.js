import { buildBibleIndex, queryBible } from './interactive-bible.js';
import { CANONICAL_BIBLE_SECTIONS } from './canonical-bible-sections.js';
import { buildBibleCompletenessReport } from './bible-completeness-report.js';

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
  for (let index = 0; index < a.length; index += 1) mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return mismatch === 0;
}

async function readSections(env = {}) {
  if (!env.LIVE_KV || typeof env.LIVE_KV.get !== 'function') {
    return { ok: true, source: 'canonical-bootstrap', sections: CANONICAL_BIBLE_SECTIONS };
  }
  try {
    const stored = await env.LIVE_KV.get('betpro:bible:sections', { type: 'json' });
    if (stored === null || stored === undefined) {
      return { ok: true, source: 'canonical-bootstrap', sections: CANONICAL_BIBLE_SECTIONS };
    }
    if (!Array.isArray(stored)) return { ok: false, error: 'bible_registry_invalid', sections: [] };
    if (stored.length === 0) return { ok: true, source: 'canonical-bootstrap', sections: CANONICAL_BIBLE_SECTIONS };
    return { ok: true, source: 'live-kv', sections: stored };
  } catch {
    return { ok: true, source: 'canonical-bootstrap', warning: 'bible_registry_read_failed', sections: CANONICAL_BIBLE_SECTIONS };
  }
}

export async function handleInteractiveBibleAdmin(request, env = {}) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/admin/bible/query') return json({ ok: false, error: 'not_found' }, 404);
  if (!['GET', 'POST'].includes(request.method)) return json({ ok: false, error: 'method_not_allowed' }, 405);
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);

  let body = {};
  if (request.method === 'POST') {
    try { body = await request.json(); } catch { return json({ ok: false, error: 'invalid_json' }, 400); }
  }

  const query = text(body.query || body.q || url.searchParams.get('q'));
  const limit = body.limit || url.searchParams.get('limit') || 5;
  const loaded = await readSections(env);
  if (!loaded.ok) return json({ ok: false, error: loaded.error }, 503);

  const index = buildBibleIndex(loaded.sections);
  const result = queryBible(index, query, { limit });
  const completeness = buildBibleCompletenessReport(loaded.sections, {
    staleAfterDays: body.staleAfterDays || url.searchParams.get('staleAfterDays') || 30
  });
  return json({
    ...result,
    bible: 'betpro-interactive-bible-v1',
    readOnly: true,
    registryKey: 'betpro:bible:sections',
    registrySource: loaded.source,
    warning: loaded.warning || null,
    sectionCount: index.sectionCount,
    completeness,
    externalEffectsExecuted: false
  }, result.ok ? 200 : 400);
}

export default { handleInteractiveBibleAdmin };
