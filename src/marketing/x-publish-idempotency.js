// 2026-09-13 (real CEO report: "en Twitter 4 veces el mismo pick subido, esto es un desastre").
// Root cause: three genuinely separate code paths can each decide to publish the same real pick
// to X -- private-telegram-pick-admin.js's publishApprovedPickToX (manual PREMATCH admin
// approval), live-direct-publication-policy.js's sendX (the automatic LIVE direct-publication
// cron, running every cycle for every still-eligible shadow record), and live-candidate-manual-
// publish.js's publishXInstant (the CEO's manual "aprobar -> X" Telegram button) -- and each one
// only ever checked its OWN local idempotency key, never any of the other two. A record that
// legitimately passes through more than one of these paths (e.g. the CEO manually approves a LIVE
// pick around the same cron cycle the automatic direct-publication policy also considers it
// eligible) got posted to X once per path that reached it, with none of them aware of the others.
// This is the single canonical lock ALL THREE now check and set, so whichever path gets there
// first blocks every other path for the exact same real record -- never fabricates or skips a
// genuinely new pick, only prevents the same recordId from ever reaching the real X API twice.
const CANONICAL_KEY_PREFIX = 'betpro:x:published:v1:';
const TTL_SECONDS = 60 * 60 * 24 * 30;
const text = (value) => String(value ?? '').trim();
const safe = (value) => text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g, '-').replace(/^-+|-+$/g, '');

export function xPublishIdempotencyKey(recordId) {
  return `${CANONICAL_KEY_PREFIX}${safe(recordId)}`;
}

// Returns the already-recorded publication (postId/publishedAt/source) if any real path has
// already posted this exact recordId to X, or null if this is genuinely the first attempt.
export async function readXPublicationLock(env = {}, recordId = '') {
  const kv = env?.LIVE_KV;
  if (!kv?.get || !text(recordId)) return null;
  try {
    const raw = await kv.get(xPublishIdempotencyKey(recordId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Claims the lock for this recordId. Must be called immediately before the real X API call, and
// only once that call has genuinely succeeded should the caller treat the pick as published --
// on failure, callers should leave the lock unclaimed (or the caller may choose to still record
// the attempt; this module only stores what it's given).
export async function writeXPublicationLock(env = {}, recordId = '', details = {}) {
  const kv = env?.LIVE_KV;
  if (!kv?.put || !text(recordId)) return false;
  try {
    await kv.put(xPublishIdempotencyKey(recordId), JSON.stringify({ ...details, recordId, lockedAt: new Date().toISOString() }), { expirationTtl: TTL_SECONDS });
    return true;
  } catch {
    return false;
  }
}

export default { xPublishIdempotencyKey, readXPublicationLock, writeXPublicationLock };
