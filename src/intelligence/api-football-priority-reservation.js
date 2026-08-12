// 2026-08-04 (issue #837 follow-through): real production evidence -- repeated real scans across
// nearly 2.5 hours, spanning both the Pro and the newly-confirmed Ultra plan (450 real requests/
// minute), at deliberately varied timing offsets relative to the LIVE lane's */15 cron -- showed
// the shared API-Football per-minute window essentially always near-saturated by real, legitimate,
// concurrent traffic (the LIVE lane's continuous match monitoring). Existing caching
// (live-radar-admin.js) and the removal of self-inflicted timeouts already fixed this session were
// not enough on their own: pacing alone cannot help when the account is genuinely busy most of the
// time, and Cloudflare Worker isolates don't share in-memory queue state across concurrent
// invocations, so the existing single-process backpressure queue has no way to arbitrate between a
// LIVE-lane cron cycle and a PREMATCH cycle running in a different isolate at the same moment.
//
// This is a minimal, durable (KV-backed) priority signal: the narrow, high-value PREMATCH/third-
// bookmaker recovery path reserves a short critical window before it starts making real calls;
// lower-priority consumers (LIVE lane match monitoring) check the reservation and, if active, defer
// to their own existing stale/cached fallback instead of competing for the same real per-minute
// budget. It never changes MIN_VALID_BOOKMAKERS, Bet365-mandatory, freshness, or market identity --
// it only decides, under real contention, which consumer gets first claim on the shared real
// per-minute window.

const RESERVATION_KEY = 'api-football:priority-reservation:v1';
const PREMATCH_COMPLETION_KEY = 'feed:ingestion:last-preview:v1';
const DEFAULT_RESERVATION_TTL_MS = 240_000; // covers the worst-case real scan duration observed (~3 min) plus buffer

function kv(env = {}) { return env?.LIVE_KV; }
function safeJson(value) { try { return JSON.parse(value); } catch (_) { return null; } }

async function reserveCriticalWindow(env = {}, nowMs = Date.now(), ttlMs = DEFAULT_RESERVATION_TTL_MS) {
  const store = kv(env);
  if (!store?.put) return { reserved: false, reason: 'kv_not_configured' };
  const expiresAt = nowMs + Math.max(1000, Number(ttlMs) || DEFAULT_RESERVATION_TTL_MS);
  try {
    await store.put(RESERVATION_KEY, JSON.stringify({ expiresAt, reservedAt: nowMs }), { expirationTtl: Math.ceil((expiresAt - nowMs) / 1000) + 5 });
    return { reserved: true, expiresAt };
  } catch (error) {
    return { reserved: false, reason: String(error?.message || error) };
  }
}

function completedAfterReservation(completion = {}, reservation = {}) {
  const reservedAt = Number(reservation?.reservedAt);
  const startedAt = Date.parse(completion?.startedAt || completion?.fetchedAt || '');
  const completedAt = Date.parse(completion?.completedAt || '');
  return Number.isFinite(reservedAt)
    && Number.isFinite(startedAt)
    && Number.isFinite(completedAt)
    && startedAt >= reservedAt
    && completedAt >= startedAt;
}

async function criticalWindowActive(env = {}, nowMs = Date.now()) {
  const store = kv(env);
  if (!store?.get) return false;
  try {
    const raw = await store.get(RESERVATION_KEY);
    if (!raw) return false;
    const parsed = safeJson(raw);
    if (!Number.isFinite(parsed?.expiresAt) || parsed.expiresAt <= nowMs) return false;

    // 2026-08-13: a governed cycle runs PREMATCH and then LIVE sequentially. PREMATCH reserves
    // this window at its start, but runFeedPickPipeline persists PREMATCH_COMPLETION_KEY only after
    // all of its remote provider work and downstream pipeline processing are complete. Therefore a
    // completion whose own startedAt is at/after this reservation proves the protected owner has
    // finished and LIVE may proceed without waiting for the conservative 4-minute TTL. If another
    // isolate has since overwritten RESERVATION_KEY with a newer reservation, an older completion
    // cannot satisfy startedAt >= reservedAt, so the newer PREMATCH remains protected.
    const completionRaw = await store.get(PREMATCH_COMPLETION_KEY);
    const completion = completionRaw ? safeJson(completionRaw) : null;
    if (completion && completedAfterReservation(completion, parsed)) return false;
    return true;
  } catch (_) {
    return false;
  }
}

module.exports = { RESERVATION_KEY, PREMATCH_COMPLETION_KEY, DEFAULT_RESERVATION_TTL_MS, reserveCriticalWindow, completedAfterReservation, criticalWindowActive };
