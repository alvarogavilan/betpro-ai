// 2026-09-14 (real CEO report: "otra vez acaba de llegarme un pick prematch repetido al
// premium", right after the recordId dedup fix in shadow-pick-ledger.js had already merged).
// That fix stops NEW duplicate shadow records from ever being minted going forward -- it cannot
// retroactively merge records that were ALREADY persisted as separate duplicates before it
// deployed. Every one of those pre-existing duplicates is still sitting in
// SHADOW_PENDING_HUMAN_REVIEW with its own distinct (already-stable) recordId, so the automatic
// review/publish cycle keeps finding and delivering each of them independently -- the exact
// residual symptom reported. This module is a one-time, safe cleanup: it only ever touches
// records still in SHADOW_PENDING_HUMAN_REVIEW (never anything already approved, sent, or
// settled -- that history is immutable) and only ever changes their `state` field (nothing is
// deleted; every superseded record stays fully readable in KV forever, with an auditTrail entry
// naming which record was kept), so the pending backlog stops re-delivering the same real-world
// pick multiple times.

const SHADOW_PREFIX = 'betpro:shadow:picks:';
const UNDECIDED_PENDING_STATE = 'SHADOW_PENDING_HUMAN_REVIEW';
const SUPERSEDED_STATE = 'SUPERSEDED_DUPLICATE';
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

function text(value) { return String(value ?? '').trim(); }
function json(body, status = 200) { return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS }); }
function safeKey(value) { return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g, '-').replace(/^-+|-+$/g, ''); }
function sameText(left, right) {
  const a = text(left), b = text(right);
  if (!a || !b || a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return mismatch === 0;
}

// Mirrors buildShadowPickRecord's own stable logical-identity key (shadow-pick-ledger.js):
// fixture+market+selection+line, never *when* the record happened to be observed.
function logicalIdentity(record = {}) {
  const p = record.publication || {};
  const fixtureId = text(record.fixtureId || p.fixtureId), market = text(record.market || p.market), selection = text(record.selection || p.selection), line = text(p.line ?? record.line ?? '');
  if (!fixtureId || !market || !selection) return null;
  return safeKey(`${fixtureId}:${market}:${selection}:${line}`);
}

export async function findDuplicatePendingPicks(env = {}) {
  if (!env?.LIVE_KV?.list || !env?.LIVE_KV?.get) return { ok: false, error: 'LIVE_KV_REQUIRED', groups: [] };
  const listed = await env.LIVE_KV.list({ prefix: SHADOW_PREFIX, limit: 1000 }), groups = new Map();
  let scanned = 0;
  for (const item of listed?.keys || []) {
    if (item.name.endsWith(':latest')) continue;
    scanned += 1;
    const raw = await env.LIVE_KV.get(item.name); if (!raw) continue;
    let record; try { record = JSON.parse(raw); } catch { continue; }
    if (text(record.state) !== UNDECIDED_PENDING_STATE) continue;
    const identity = logicalIdentity(record); if (!identity) continue;
    const list = groups.get(identity) || []; list.push({ key: item.name, record }); groups.set(identity, list);
  }
  const duplicateGroups = [...groups.entries()].filter(([, items]) => items.length > 1).map(([identity, items]) => {
    const sorted = [...items].sort((a, b) => Date.parse(b.record.observedAt || b.record.createdAt || 0) - Date.parse(a.record.observedAt || a.record.createdAt || 0));
    return { identity, keep: sorted[0], supersede: sorted.slice(1) };
  });
  return { ok: true, scanned, duplicateGroupCount: duplicateGroups.length, duplicateRecordCount: duplicateGroups.reduce((n, g) => n + g.supersede.length, 0), groups: duplicateGroups };
}

export async function supersedeDuplicatePendingPicks(env = {}, options = {}) {
  const dryRun = options.dryRun !== false; // fail-safe default: report only unless explicitly told to act
  const found = await findDuplicatePendingPicks(env);
  if (!found.ok) return found;
  const actions = [];
  for (const group of found.groups) {
    for (const item of group.supersede) {
      actions.push({ key: item.key, recordId: text(item.record.recordId), identity: group.identity, keptRecordId: text(group.keep.record.recordId) });
      if (!dryRun) {
        const supersededAt = new Date(options.at ?? Date.now()).toISOString();
        const updated = { ...item.record, state: SUPERSEDED_STATE, humanReviewRequired: false, supersededBy: text(group.keep.record.recordId), supersededAt, auditTrail: [...(Array.isArray(item.record.auditTrail) ? item.record.auditTrail : []), { event: 'SUPERSEDED_AS_DUPLICATE_PENDING_PICK', at: supersededAt, keptRecordId: text(group.keep.record.recordId), externalEffectsExecuted: false }] };
        await env.LIVE_KV.put(item.key, JSON.stringify(updated));
      }
    }
  }
  return { ok: true, dryRun, scanned: found.scanned, duplicateGroupCount: found.duplicateGroupCount, supersededCount: dryRun ? 0 : actions.length, wouldSupersedeCount: actions.length, actions };
}

export async function handleDuplicatePendingPickCleanup(request, env = {}) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
  const token = text(request.headers.get('x-admin-token'));
  if (!sameText(token, env.BETPRO_ADMIN_TOKEN)) return json({ ok: false, error: 'unauthorized' }, 401);
  let body = {}; try { body = await request.json(); } catch { /* empty body defaults to a dry run */ }
  const result = await supersedeDuplicatePendingPicks(env, { dryRun: body?.dryRun !== false });
  return json(result, result.ok ? 200 : 422);
}

export { logicalIdentity, safeKey };
export default { findDuplicatePendingPicks, supersedeDuplicatePendingPicks, handleDuplicatePendingPickCleanup, logicalIdentity, safeKey };
