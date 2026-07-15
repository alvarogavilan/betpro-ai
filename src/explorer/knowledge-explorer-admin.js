import { normalizeKnowledgeSource } from '../research/knowledge-registry.js';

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

function safeLimit(value) {
  const parsed = Number.parseInt(String(value || '25'), 10);
  if (!Number.isFinite(parsed)) return 25;
  return Math.max(1, Math.min(parsed, 100));
}

function searchableText(source) {
  return [
    source.id,
    source.title,
    ...source.authors,
    source.language,
    source.type,
    source.state,
    ...source.domains,
    source.originalSummary,
    ...source.hypotheses,
    ...source.targetDepartments,
    source.notes
  ].join(' ').toLowerCase();
}

export function searchKnowledgeSources(registry, filters = {}) {
  const query = text(filters.query).toLowerCase();
  const state = text(filters.state).toUpperCase();
  const domain = text(filters.domain).toLowerCase();
  const type = text(filters.type).toLowerCase();
  const limit = safeLimit(filters.limit);

  const normalized = (Array.isArray(registry) ? registry : []).map(normalizeKnowledgeSource);
  const filtered = normalized.filter((source) => {
    if (state && source.state !== state) return false;
    if (type && source.type.toLowerCase() !== type) return false;
    if (domain && !source.domains.some((item) => item.toLowerCase().includes(domain))) return false;
    if (query && !searchableText(source).includes(query)) return false;
    return true;
  });

  return {
    total: filtered.length,
    limit,
    results: filtered.slice(0, limit).map((source) => ({
      id: source.id,
      title: source.title,
      authors: source.authors,
      year: source.year,
      type: source.type,
      language: source.language,
      state: source.state,
      domains: source.domains,
      originalSummary: source.originalSummary,
      hypotheses: source.hypotheses,
      targetDepartments: source.targetDepartments,
      validationEvidence: source.validationEvidence,
      integrationRefs: source.integrationRefs,
      reviewedAt: source.reviewedAt,
      reviewDueAt: source.reviewDueAt
    }))
  };
}

async function readRegistry(env) {
  if (!env.LIVE_KV || typeof env.LIVE_KV.get !== 'function') {
    return { ok: false, error: 'knowledge_registry_storage_unavailable', registry: [] };
  }

  try {
    const stored = await env.LIVE_KV.get('betpro:knowledge:registry', { type: 'json' });
    if (stored === null || stored === undefined) return { ok: true, registry: [] };
    if (!Array.isArray(stored)) return { ok: false, error: 'knowledge_registry_invalid', registry: [] };
    return { ok: true, registry: stored };
  } catch {
    return { ok: false, error: 'knowledge_registry_read_failed', registry: [] };
  }
}

export async function handleKnowledgeExplorerAdmin(request, env = {}) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/admin/explorer/knowledge') {
    return json({ ok: false, error: 'not_found' }, 404);
  }
  if (request.method !== 'GET') {
    return json({ ok: false, error: 'method_not_allowed' }, 405);
  }
  if (!sameText(tokenFrom(request), env.BETPRO_ADMIN_TOKEN)) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  const loaded = await readRegistry(env);
  if (!loaded.ok) return json({ ok: false, error: loaded.error }, 503);

  const search = searchKnowledgeSources(loaded.registry, {
    query: url.searchParams.get('q'),
    state: url.searchParams.get('state'),
    domain: url.searchParams.get('domain'),
    type: url.searchParams.get('type'),
    limit: url.searchParams.get('limit')
  });

  return json({
    ok: true,
    explorer: 'betpro-knowledge-explorer-v1',
    readOnly: true,
    registryKey: 'betpro:knowledge:registry',
    ...search
  });
}
