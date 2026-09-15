const RATE_WINDOW_MS = 60 * 1000;
const RATE_BUFFER_MS = 250;
const FALLBACK_RETRY_MS = 1000;
const MAX_RETRIES = 1;
// 2026-09-15 (real production evidence: private-football-warehouse-backfill.js's coverage audit
// showed 8019 of 10414 requests failing, the large majority in the 'detail' lane, with the
// recorded lastFailure message "Cannot perform I/O on behalf of a different request... (I/O type:
// SpanParent)" -- a Cloudflare Workers runtime error that fires when a pending Promise/timer
// created under one invocation's request context is still unresolved when a LATER, separate
// invocation touches it. state.queue below is a module-level singleton (by design, so concurrent
// calls within one tick get paced against each other) that persists across warm-isolate
// invocations -- but a scheduled() cron fires roughly once a minute, and if the previous
// invocation's chained promise (a pending sleepImpl()/fetch pacing wait) hadn't settled yet when
// the next invocation calls queuedRequest(), that next invocation's real network call ends up
// chained as a .then() on a promise that belongs to the PREVIOUS (already torn-down) request's
// I/O context -- exactly the observed error. QUEUE_STALE_MS lets queuedRequest() detect a queue
// that's older than any plausible same-tick pacing chain and start a fresh, safely-resolved one
// instead of ever awaiting a promise that could belong to a different invocation.
const QUEUE_STALE_MS = 55 * 1000;
// 2026-08-09 (issue #837): a short, bounded retry window for a MINUTE_RATE_LIMITED response that
// carries no actionable Retry-After -- see the real-evidence comment on the retry decision in
// requestRows() below for why this is now believed to be recoverable in seconds, not ~60s.
const SHORT_RETRY_BASE_MS = 1500;
const SHORT_RETRY_JITTER_MS = 1000;
// Issue #837 (CEO directive, cross-isolate rate coordination): this module's own per-minute
// state (state.remaining/windowStartedAt below) previously lived ONLY in a module-level
// in-memory singleton -- real protection only for calls that happen to land on the SAME warm
// Cloudflare isolate. A fresh isolate (a new HTTP request, the native scheduled() cron firing
// separately, a GitHub-Actions-triggered admin call) always starts with a blank slate, so it
// has zero visibility into real requests another isolate just made against the SAME external
// API-Football account/key -- exactly the repeated real-evidence pattern this session
// ("BetPro shows 0 prior calls in THIS isolate, but the provider's very first response already
// says remaining=0"). This optional KV-backed hydrate/persist layer is a best-effort (not
// atomic -- two isolates can still race) but real improvement: before pacing a request, adopt
// whichever of {this isolate's own state, the last state any isolate persisted to KV} is more
// conservative for the current real window; after every real response, persist the freshest
// state back. Callers that don't pass a store keep the exact prior in-memory-only behavior.
const RATE_STATE_KV_KEY = 'provider:api-football:rate-state:v1';
const RATE_STATE_KV_TTL_SECONDS = 90;

// 2026-09-04 (P0, real production evidence: the account's real daily quota was observed fully
// exhausted mid-day via a live read-only observer, while wrangler.toml's own
// BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET="75000" static config was nowhere near reached --
// that number is provider-plan marketing, not this account's real effective daily capacity, and
// must never be treated as ground truth). This module previously only ever REACTED to a daily
// exhaustion error after the fact (via classifyApiFootballError), with no running counter of real
// requests made today, no idea which lane spent them, and nothing stopping a backfill/warehouse-
// expansion lane from freely burning quota that a real, in-progress LIVE/PREMATCH pick scan
// needed a minute later. The additions below are a proactive, lane-aware daily budget layer built
// entirely on REAL observed numbers (a running per-day request counter, incremented only on a
// real fetchImpl call; a persisted "exhaustion observed today" fact the instant the provider says
// so) -- never a guessed or configured ceiling. Only the 'backfill' lane is ever gated: 'live',
// 'prematch', 'settlement' and the default 'unspecified' lane keep their exact pre-existing
// behavior (zero regression risk to real pick production), matching the owner's mandate that a
// known daily exhaustion should "stop non-critical calls" -- not critical ones, which still get a
// real, honest attempt (and a real, honest DAILY_QUOTA_EXHAUSTED error if the account really is
// out) exactly as before this change.
// 2026-09-08 (P0, real observability evidence: totalRequestsToday~18400 attributed
// live:0/prematch:0/settlement:0/backfill:~642/unspecified:~18400 -- almost every real call site
// was never passing a lane at all). 'calibration' and 'warehouse' were added so the real shots
// calibration daily cron and warehouse-expansion backfills (both genuinely lower-priority than a
// live pick decision, but NOT the same as an audit-only admin diagnostic) get their own honest
// bucket instead of silently inflating either 'unspecified' or 'backfill'. 'other_explicit' is for
// real, human-triggered, low-frequency admin diagnostics (e.g. prematch-audit-only-admin.js) that
// consume real quota but are never part of an automated production cycle -- naming them explicitly
// is strictly better than leaving them 'unspecified', even though neither one is gated here.
// Deliberately NOT added to API_FOOTBALL_CRITICAL_LANES: neither should inflate backfill's earned
// reservation the way 'unspecified' conservatively does today.
const API_FOOTBALL_LANES = Object.freeze(['live', 'prematch', 'settlement', 'backfill', 'calibration', 'warehouse', 'other_explicit', 'unspecified']);
const API_FOOTBALL_CRITICAL_LANES = Object.freeze(['live', 'prematch', 'settlement']);
const DEFAULT_API_FOOTBALL_LANE = 'unspecified';
// The owner's exact mandate: at least 95% of effective remaining daily capacity reserved for
// live+prematch+settlement, at most 5% for backfill. Expressed as a ratio of backfill-to-critical
// requests (5/95) rather than a fraction of some assumed total ceiling -- solving `backfill /
// (backfill + critical) <= 0.05` for `backfill <= critical * (5/95)` gives an EXACT 5% cap on
// backfill's share of all real governed requests made today, with no daily ceiling assumed at
// all: it self-scales with however much real critical traffic actually happened today, and is
// naturally zero when critical traffic is zero (start of day, or a quiet cycle) -- backfill simply
// waits for real critical activity to earn it a slice, never the other way around.
const BACKFILL_RESERVE_RATIO = 5 / 95;
const DAILY_QUOTA_KV_KEY_PREFIX = 'provider:api-football:daily-quota:v1:';
const DAILY_QUOTA_KV_TTL_SECONDS = 60 * 60 * 48;
const DAILY_EXHAUSTION_KV_KEY = 'provider:api-football:daily-exhaustion:v1';

function text(value) { return String(value ?? '').trim(); }
function finite(value) { if (value === null || value === undefined || value === '') return null; const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function header(response, name) { try { return response?.headers?.get?.(name) ?? response?.headers?.get?.(name.toLowerCase()) ?? null; } catch (_) { return null; } }
function flattenErrors(value) { if (!value) return ''; if (typeof value === 'string') return value; if (Array.isArray(value)) return value.map(flattenErrors).filter(Boolean).join(' | '); if (typeof value === 'object') return Object.values(value).map(flattenErrors).filter(Boolean).join(' | '); return text(value); }
function isRateLimited(status, detail) { return Number(status) === 429 || /too many requests|rate.?limit|requests per minute/i.test(text(detail)); }
function redactedEndpoint(url) { try { return new URL(String(url)).pathname; } catch (_) { return null; } }

// Differentiated provider-error classification (2026-07-31 diagnosis; corrected 2026-08-03
// after real production evidence -- audit-only scan run 30824642011 -- confirmed the bug this
// comment used to describe as a feature). API-Football's X-RateLimit-Limit/X-RateLimit-Remaining
// headers are the PER-MINUTE window (real observed evidence: headerRequestsLimit=300, matching
// the account's per-minute plan tier, not the 7500/day budget reported separately by /status's
// requests.limit_day). So headerRemaining===0 on its own is only ever real evidence of
// MINUTE_RATE_LIMITED -- it must NEVER by itself produce DAILY_QUOTA_EXHAUSTED, which now fires
// ONLY on an explicit provider message that literally names a DAILY limit (checked first, so a
// real daily-limit message still wins even if a stale/zero header is also present). A 403 with
// no conclusive body text is deliberately left as FORBIDDEN_OR_PLAN_RESTRICTION_UNCONFIRMED
// rather than guessed into either ENDPOINT_NOT_INCLUDED_IN_PLAN, FORBIDDEN_OR_PERMISSION_DENIED,
// or DAILY_QUOTA_EXHAUSTED -- a real API-Football account can return a bare 403 for more than
// one underlying reason, and inferring which one without body evidence would be exactly the
// kind of unproven claim this diagnosis exists to stop making.
const DAILY_QUOTA_TEXT_PATTERN = /request limit for the day|daily (request )?limit|requests limit.*\bday\b|daily quota/i;
const MINUTE_RATE_LIMIT_TEXT_PATTERN = /too many requests|rate.?limit|requests per minute/i;
const ENDPOINT_NOT_INCLUDED_TEXT_PATTERN = /not (included|available) in your (plan|subscription)|endpoint.*not.*available.*plan|upgrade.*plan.*(this )?endpoint/i;
const PERMISSION_DENIED_TEXT_PATTERN = /permission denied|access denied|not authorized|forbidden\b/i;
const INVALID_KEY_TEXT_PATTERN = /invalid.*(api.?key|token)|api key.*invalid|unauthorized/i;
function classifyApiFootballError({ status = null, bodyErrorText = '', headerRemaining = null, cooldownActive = false } = {}) {
  const text_ = text(bodyErrorText);
  if (cooldownActive) return 'COOLDOWN_ACTIVE';
  if (status === null || status === undefined) return 'PROVIDER_UNAVAILABLE';
  const numericStatus = Number(status);
  if (numericStatus >= 500) return 'PROVIDER_UNAVAILABLE';
  if (numericStatus === 401 || INVALID_KEY_TEXT_PATTERN.test(text_)) return 'INVALID_API_KEY';
  if (DAILY_QUOTA_TEXT_PATTERN.test(text_)) return 'DAILY_QUOTA_EXHAUSTED';
  if (numericStatus === 429 || MINUTE_RATE_LIMIT_TEXT_PATTERN.test(text_) || headerRemaining === 0) return 'MINUTE_RATE_LIMITED';
  if (numericStatus === 403) {
    if (ENDPOINT_NOT_INCLUDED_TEXT_PATTERN.test(text_)) return 'ENDPOINT_NOT_INCLUDED_IN_PLAN';
    if (PERMISSION_DENIED_TEXT_PATTERN.test(text_)) return 'FORBIDDEN_OR_PERMISSION_DENIED';
    return 'FORBIDDEN_OR_PLAN_RESTRICTION_UNCONFIRMED';
  }
  if (text_) return 'FUNCTIONAL_ENDPOINT_ERROR';
  return 'UNKNOWN_PROVIDER_ERROR';
}

function createApiFootballBackpressure({ sleepImpl = sleep, now = () => Date.now(), randomImpl = Math.random } = {}) {
  // PRIORITY 2 (2026-08-03, "prevenir la recurrencia"): a live counter of what this module has
  // actually done with real network calls, so a scan's real use of API-Football can be audited
  // without re-deriving it from logs. planned = every requestRows/requestStatus invocation;
  // executed = real fetchImpl calls actually made (planned + retries); retried = bounded retries
  // actually taken; rateLimited = responses this module classified as a real rate limit;
  // successful = calls that returned usable rows/account data.
  const metrics = { planned: 0, executed: 0, retried: 0, rateLimited: 0, successful: 0, blockedByBudget: 0 };
  const state = { queue: Promise.resolve(), queueTouchedAt: 0, lastRequestAt: 0, windowStartedAt: 0, limit: null, remaining: null, lastObserved: null, dailyQuota: null, dailyExhaustion: null };

  function utcDay(atMs) { return new Date(atMs).toISOString().slice(0, 10); }
  function dailyQuotaKvKey(day) { return `${DAILY_QUOTA_KV_KEY_PREFIX}${day}`; }
  function freshDailyQuota(day) { return { day, total: 0, byLane: { live: 0, prematch: 0, settlement: 0, backfill: 0, calibration: 0, warehouse: 0, other_explicit: 0, unspecified: 0 } }; }
  function normalizeApiFootballLane(lane) { const l = text(lane).toLowerCase(); return API_FOOTBALL_LANES.includes(l) ? l : DEFAULT_API_FOOTBALL_LANE; }
  // A fresh real UTC day always wins over whatever this isolate happened to be tracking --
  // this is the "new day/period has plausibly started" reset the daily-quota mandate calls for:
  // no human restart needed, no assumption the provider's real reset moment is exactly UTC
  // midnight, just the simplest safe boundary a Worker can observe on its own.
  function ensureDailyQuotaFresh(atMs) {
    const day = utcDay(atMs);
    if (!state.dailyQuota || state.dailyQuota.day !== day) state.dailyQuota = freshDailyQuota(day);
  }
  // A known daily exhaustion is only ever treated as still active for the SAME calendar day it
  // was observed on -- the instant the real UTC day rolls over, this returns false again on its
  // own (no human restart, no separate "clear" call needed) while staying conservative the rest
  // of the day: if genuinely uncertain whether the provider's own reset has already happened,
  // this keeps blocking rather than guessing it has.
  function dailyExhaustionActive(atMs) {
    return !!state.dailyExhaustion && state.dailyExhaustion.day === utcDay(atMs);
  }
  // Mirrors queuedRequest()'s own lowRemainingWait heuristic (remaining<=1 within a real,
  // still-active window) -- reused here so a proactively-gated lane (today, only 'backfill') can
  // refuse OUTRIGHT instead of joining the shared queue and waiting out a real per-minute
  // cooldown a critical lane may need that queue slot for right now.
  function minuteCooldownActive() { return state.remaining !== null && state.remaining <= 1 && untilResetMs() > 0; }
  function criticalRequestsToday() {
    const byLane = state.dailyQuota?.byLane || {};
    // 'unspecified' (the default for every not-yet-audited call site) counts toward the
    // CRITICAL side of the ledger, never the backfill side -- the conservative direction, since
    // treating it as backfill-eligible traffic would let real, un-tagged pipeline calls quietly
    // inflate backfill's earned reservation instead of shrinking it.
    return API_FOOTBALL_CRITICAL_LANES.reduce((sum, lane) => sum + (byLane[lane] || 0), 0) + (byLane.unspecified || 0);
  }
  // The core reservation gate. Only 'backfill' is ever evaluated here -- see the module-level
  // comment above for why 'live'/'prematch'/'settlement'/'unspecified' are deliberately exempt.
  function evaluateLaneBudget(lane, atMs) {
    if (lane !== 'backfill') return { allowed: true, reason: null };
    if (dailyExhaustionActive(atMs)) return { allowed: false, reason: 'DAILY_QUOTA_KNOWN_EXHAUSTED' };
    if (minuteCooldownActive()) return { allowed: false, reason: 'BACKFILL_PAUSED_MINUTE_COOLDOWN_ACTIVE' };
    const critical = criticalRequestsToday();
    const backfillUsed = state.dailyQuota?.byLane?.backfill || 0;
    // Deliberately floor()'d, never rounded up -- when critical traffic is small (or zero), the
    // real allowance must be able to be genuinely zero, per the mandate's explicit "backfill must
    // be able to fully halt (down to zero) rather than guess a number".
    const allowedBackfill = Math.floor(critical * BACKFILL_RESERVE_RATIO);
    if (backfillUsed + 1 > allowedBackfill) return { allowed: false, reason: 'BACKFILL_QUOTA_RESERVE_EXHAUSTED' };
    return { allowed: true, reason: null };
  }
  async function hydrateDailyQuota(store, atMs) {
    ensureDailyQuotaFresh(atMs);
    if (!store?.get) return;
    try {
      const raw = await store.get(dailyQuotaKvKey(state.dailyQuota.day));
      if (raw) {
        const remote = JSON.parse(raw);
        if (remote && remote.day === state.dailyQuota.day) {
          // Best-effort, not atomic -- same real tradeoff already documented for the per-minute
          // rate state above (two isolates can race a real increment). Adopting the HIGHER count
          // per lane on hydrate means an isolate never UNDER-counts what another isolate already
          // spent, which is the conservative direction for a budget gate (better to under-allow
          // backfill than to over-allow it on stale local data).
          for (const laneName of API_FOOTBALL_LANES) {
            const remoteCount = finite(remote.byLane?.[laneName]) || 0;
            state.dailyQuota.byLane[laneName] = Math.max(state.dailyQuota.byLane[laneName] || 0, remoteCount);
          }
          state.dailyQuota.total = Math.max(state.dailyQuota.total, finite(remote.total) || 0);
        }
      }
    } catch (_) {}
    try {
      const rawExhaustion = await store.get(DAILY_EXHAUSTION_KV_KEY);
      if (rawExhaustion) {
        const remote = JSON.parse(rawExhaustion);
        if (remote && text(remote.day)) {
          const remoteAt = Date.parse(remote.observedAt || '') || 0;
          const localAt = Date.parse(state.dailyExhaustion?.observedAt || '') || 0;
          if (!state.dailyExhaustion || remoteAt >= localAt) state.dailyExhaustion = remote;
        }
      }
    } catch (_) {}
  }
  async function persistDailyQuota(store) {
    if (!store?.put || !state.dailyQuota) return;
    try { await store.put(dailyQuotaKvKey(state.dailyQuota.day), JSON.stringify(state.dailyQuota), { expirationTtl: DAILY_QUOTA_KV_TTL_SECONDS }); } catch (_) {}
  }
  // Called once per REAL fetchImpl call this module issues (including a bounded retry -- a retry
  // is a second real HTTP request against the provider) -- never for a call refused before the
  // network attempt by evaluateLaneBudget() above. This is the "real counters, not static config"
  // requirement: nothing here is derived from BETPRO_PROVIDER_API_FOOTBALL_DAILY_BUDGET or any
  // other configured ceiling.
  async function bumpDailyQuota(store, lane, atMs) {
    await hydrateDailyQuota(store, atMs);
    const laneKey = normalizeApiFootballLane(lane);
    state.dailyQuota.byLane[laneKey] = (state.dailyQuota.byLane[laneKey] || 0) + 1;
    state.dailyQuota.total += 1;
    await persistDailyQuota(store);
  }
  // Persists the single most consequential fact this module can observe: the real moment (and
  // real running request count, i.e. the de-facto observed ceiling for TODAY only -- never
  // assumed to repeat tomorrow) the provider itself confirmed the account is out of daily quota.
  // Only recorded once per real day so the earliest, most trustworthy observation isn't
  // overwritten by a later one still inside the same still-exhausted day.
  async function persistDailyExhaustionIfNeeded(observation, store, atMs) {
    if (!observation || observation.classification !== 'DAILY_QUOTA_EXHAUSTED') return;
    const day = utcDay(atMs);
    if (state.dailyExhaustion?.day === day) return;
    state.dailyExhaustion = { day, observedAt: new Date(atMs).toISOString(), requestsAtExhaustion: state.dailyQuota?.total ?? null };
    if (store?.put) { try { await store.put(DAILY_EXHAUSTION_KV_KEY, JSON.stringify(state.dailyExhaustion), { expirationTtl: DAILY_QUOTA_KV_TTL_SECONDS }); } catch (_) {} }
  }

  // 2026-08-09 real evidence (issue #837, PR #919 validation run 31324821631 against main
  // 42507cba, fetchTargetedCandidateBet365's paginated Bet365 recovery): API-Football sometimes
  // signals its per-minute limit with HTTP 200 and a body message ("Too many requests. You have
  // exceeded the limit of requests per minute of your subscription.") instead of a literal 429,
  // and with no X-RateLimit-* headers either. requestRows()'s isRateLimited(status, detail)
  // already detects this via its text-pattern fallback and correctly throws -- but the previous
  // 429-only branch below never fired for a 200 status, so windowStartedAt (and therefore
  // persistToStore()'s cross-isolate write, guarded on the same falsy windowStartedAt) never ran
  // for this exact real response shape. Extracted so both the header/429 path below and
  // requestRows's broader text-pattern detection (run separately, after the body is parsed)
  // force the same conservative window.
  function forceConservativeWindow(observedAt) {
    // Treat "now" as a conservative window start whenever the currently tracked window
    // wouldn't itself already explain a real, still-active rate limit -- this forces a real
    // full-window wait and lets the exhaustion persist to the shared KV state, without
    // discarding a genuinely still-active window established by an earlier header-based
    // observation (repeated rate-limit responses inside the same real window must not keep
    // pushing the deadline forward indefinitely).
    state.remaining = 0;
    const stillWithinTrackedWindow = state.windowStartedAt && (observedAt - state.windowStartedAt) < RATE_WINDOW_MS + RATE_BUFFER_MS;
    if (!stillWithinTrackedWindow) state.windowStartedAt = observedAt;
  }
  function updateRateState(response) {
    const observedAt = now();
    const limit = finite(header(response, 'X-RateLimit-Limit'));
    const remaining = finite(header(response, 'X-RateLimit-Remaining'));
    if (limit !== null && limit > 0) state.limit = limit;
    if (remaining !== null) {
      if (state.remaining === null || remaining > state.remaining) state.windowStartedAt = observedAt;
      state.remaining = remaining;
    } else if (Number(response?.status) === 429) {
      // Real evidence (audit-only scan run 31285230532): a bare 429 with NO X-RateLimit-*
      // headers at all. Without this, untilResetMs() falls back to FALLBACK_RETRY_MS (1s,
      // meant for transient 5xx) instead of a real ~60s wait, and the exhaustion never
      // persists cross-isolate.
      forceConservativeWindow(observedAt);
    }
  }
  // Every real response this module observes -- success or failure -- updates a single
  // redacted diagnostic record: exactly what a future audit needs to distinguish daily
  // quota / minute rate limit / plan restriction / invalid key / provider outage, without
  // ever needing a fresh guess. Never includes the API key or full query string.
  function recordObservation({ url, response, status, bodyErrorText, cooldownActive }) {
    state.lastObserved = {
      endpoint: redactedEndpoint(url),
      httpStatus: status ?? null,
      providerErrorText: text(bodyErrorText) || null,
      headerRequestsLimit: state.limit,
      headerRequestsRemaining: state.remaining,
      retryAfterSeconds: response ? finite(header(response, 'Retry-After')) : null,
      observedAt: new Date(now()).toISOString(),
      classification: classifyApiFootballError({ status, bodyErrorText, headerRemaining: state.remaining, cooldownActive })
    };
    return state.lastObserved;
  }

  async function hydrateFromStore(store) {
    if (!store?.get) return;
    let raw;
    try { raw = await store.get(RATE_STATE_KV_KEY); } catch (_) { return; }
    if (!raw) return;
    let remote;
    try { remote = JSON.parse(raw); } catch (_) { return; }
    const remoteWindow = finite(remote?.windowStartedAt);
    const remoteRemaining = finite(remote?.remaining);
    const remoteLimit = finite(remote?.limit);
    if (remoteLimit !== null && state.limit === null) state.limit = remoteLimit;
    if (remoteWindow === null || remoteRemaining === null) return;
    // A newer remote window always wins -- it reflects a real reset this isolate hasn't
    // observed yet. Within the SAME window, the lower remaining count wins -- some other
    // isolate already spent it, and pretending otherwise would just re-discover the real
    // limit the hard way (a live rate-limited response).
    if (!state.windowStartedAt || remoteWindow > state.windowStartedAt) {
      state.windowStartedAt = remoteWindow;
      state.remaining = remoteRemaining;
    } else if (remoteWindow === state.windowStartedAt && remoteRemaining < (state.remaining ?? Infinity)) {
      state.remaining = remoteRemaining;
    }
  }
  async function persistToStore(store) {
    if (!store?.put || !state.windowStartedAt) return;
    try {
      await store.put(RATE_STATE_KV_KEY, JSON.stringify({ limit: state.limit, remaining: state.remaining, windowStartedAt: state.windowStartedAt, observedAt: now() }), { expirationTtl: RATE_STATE_KV_TTL_SECONDS });
    } catch (_) {}
  }
  function gapMs() { return state.limit && state.limit > 0 ? Math.ceil(RATE_WINDOW_MS / state.limit) + 25 : 0; }
  function untilResetMs() {
    if (!state.windowStartedAt) return FALLBACK_RETRY_MS;
    return Math.max(0, state.windowStartedAt + RATE_WINDOW_MS + RATE_BUFFER_MS - now());
  }
  function retryDelayMs(response) {
    const retryAfter = finite(header(response, 'Retry-After'));
    if (retryAfter !== null && retryAfter >= 0) return Math.min(RATE_WINDOW_MS + RATE_BUFFER_MS, retryAfter * 1000 + RATE_BUFFER_MS);
    return state.remaining !== null && state.remaining <= 0 ? untilResetMs() : FALLBACK_RETRY_MS;
  }

  async function queuedRequest(task, store, { skipLowRemainingWait = false, lane = DEFAULT_API_FOOTBALL_LANE } = {}) {
    if (state.queueTouchedAt && now() - state.queueTouchedAt > QUEUE_STALE_MS) state.queue = Promise.resolve();
    state.queueTouchedAt = now();
    const run = state.queue.then(async () => {
      await hydrateFromStore(store);
      const observedAt = now();
      // skipLowRemainingWait: used only by requestRows()'s short-retry probe (see the real-
      // evidence comment there) -- that probe exists specifically to test whether a suspected
      // shared-egress-IP blip has already cleared, in seconds. Without this, the probe's own
      // queuedRequest call would see the very state.remaining<=1 this module just recorded and
      // force the same ~60s untilResetMs() wait a genuine account exhaustion would need, silently
      // turning the "short" retry into the full wait it was designed to avoid.
      const lowRemainingWait = !skipLowRemainingWait && state.remaining !== null && state.remaining <= 1 ? untilResetMs() : 0;
      const gapWait = state.lastRequestAt ? Math.max(0, state.lastRequestAt + gapMs() - observedAt) : 0;
      const waitMs = Math.max(lowRemainingWait, gapWait);
      if (waitMs > 0) await sleepImpl(waitMs);
      const response = await task();
      state.lastRequestAt = now();
      updateRateState(response);
      await bumpDailyQuota(store, lane, now());
      await persistToStore(store);
      return response;
    });
    state.queue = run.catch(() => undefined);
    return run;
  }

  // Runs BEFORE any real network attempt for a lane-gated call -- the "fail-closed, not
  // fail-loud-and-wasteful" requirement. A refusal here never touches metrics.executed/planned's
  // real-request semantics beyond the dedicated blockedByBudget counter, and never calls
  // fetchImpl at all.
  async function admitOrThrow(lane, store) {
    await hydrateDailyQuota(store, now());
    const gate = evaluateLaneBudget(lane, now());
    if (gate.allowed) return;
    metrics.blockedByBudget += 1;
    const error = new Error(`api_football_budget_blocked_${gate.reason}`);
    error.blocked = true;
    error.classification = gate.reason;
    error.lane = lane;
    throw error;
  }

  async function requestRows({ url, headers = {}, fetchImpl = fetch, onResponse, returnPayload = false, store = null, lane = DEFAULT_API_FOOTBALL_LANE } = {}) {
    if (!url) throw new Error('api_football_url_required');
    const normalizedLane = normalizeApiFootballLane(lane);
    metrics.planned += 1;
    await admitOrThrow(normalizedLane, store);
    let skipLowRemainingWaitNextAttempt = false;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      metrics.executed += 1;
      const response = await queuedRequest(() => fetchImpl(url, { headers }), store, { skipLowRemainingWait: skipLowRemainingWaitNextAttempt, lane: normalizedLane });
      skipLowRemainingWaitNextAttempt = false;
      const responseMetadata = typeof onResponse === 'function' ? onResponse(response) : null;
      let payload = null;
      try { payload = await response.json(); } catch (_) { if (response?.ok) throw new Error('api_football_invalid_json'); }
      const detail = flattenErrors(payload?.errors);
      if (isRateLimited(response?.status, detail)) {
        // Covers both a literal 429 (already handled by updateRateState above) and a real,
        // observed API-Football shape where the rate limit is signaled with HTTP 200 and a
        // body message instead -- updateRateState can't see the body (it runs before it's
        // parsed), so without this the exhaustion never gets a real windowStartedAt and never
        // persists cross-isolate for that response shape.
        forceConservativeWindow(now());
        await persistToStore(store);
        metrics.rateLimited += 1;
        const observation = recordObservation({ url, response, status: response?.status, bodyErrorText: detail, cooldownActive: false });
        await persistDailyExhaustionIfNeeded(observation, store, now());
        // 2026-08-06 real evidence (audit-only scan run 31130500220): a bare per-minute 429 with
        // no Retry-After header still triggered the one bounded retry, which waited ~60s
        // (untilResetMs()) for a window that real, concurrent traffic kept saturated the whole
        // time -- the retry landed on the SAME exhausted window and failed again, burning an
        // extra rate-limited request and nearly a full minute of wall-clock for a retry that had
        // no real signal it would succeed. That reasoning assumed a bare MINUTE_RATE_LIMITED
        // response with no Retry-After always meant OUR OWN account had genuinely exhausted its
        // real per-minute window.
        //
        // 2026-08-09 (issue #837, CEO-directed follow-up with authoritative dashboard evidence):
        // a real production validation cycle showed exactly this response shape (remaining=0,
        // no Retry-After) after this module's own paced, serialized queue had issued only 2-3
        // real requests all cycle -- mathematically far too few to exhaust a real 450/min (Ultra
        // plan) window on our own. The account's real dashboard confirmed only 321 of 75,000
        // daily requests used at that time, ruling out our own account activity as the cause.
        // API-Football's own documentation confirms rate limiting "takes into account the IP
        // address used to make the calls" -- Cloudflare Workers share a rotating egress IP pool
        // across every Workers tenant, so a brief IP-scoped block unrelated to our own account
        // usage is a real, evidence-consistent explanation, and it should clear in seconds, not
        // the ~60s a genuine account-level exhaustion would need. A short, bounded retry now
        // gives that kind of blip a real chance to clear, at a bounded worst-case cost of one
        // extra short-delayed attempt (never applied to DAILY_QUOTA_EXHAUSTED, which no short
        // wait could ever fix -- only a genuinely per-minute-scoped classification qualifies).
        const retryAfterSeconds = finite(header(response, 'Retry-After'));
        const hasActionableRetryAfter = retryAfterSeconds !== null && retryAfterSeconds >= 0 && retryAfterSeconds * 1000 <= RATE_WINDOW_MS;
        const shortRetryEligible = observation.classification === 'MINUTE_RATE_LIMITED' && !hasActionableRetryAfter;
        if (attempt < MAX_RETRIES && (hasActionableRetryAfter || shortRetryEligible)) {
          metrics.retried += 1;
          if (shortRetryEligible && !hasActionableRetryAfter) skipLowRemainingWaitNextAttempt = true;
          await sleepImpl(hasActionableRetryAfter ? retryDelayMs(response) : SHORT_RETRY_BASE_MS + Math.floor(randomImpl() * SHORT_RETRY_JITTER_MS));
          continue;
        }
        const error = new Error('api_football_rate_limited');
        error.rateLimited = true;
        error.providerQuota = responseMetadata;
        error.classification = observation.classification;
        error.retryAfterSeconds = retryAfterSeconds;
        throw error;
      }
      if (Number(response?.status) >= 500 && attempt < MAX_RETRIES) { metrics.retried += 1; await sleepImpl(FALLBACK_RETRY_MS); continue; }
      if (!response?.ok) {
        const observation = recordObservation({ url, response, status: response?.status, bodyErrorText: detail, cooldownActive: false });
        await persistDailyExhaustionIfNeeded(observation, store, now());
        const error = new Error(`api_football_http_${response?.status || 'unknown'}`);
        error.providerQuota = responseMetadata;
        error.classification = observation.classification;
        throw error;
      }
      if (detail) {
        const observation = recordObservation({ url, response, status: response?.status, bodyErrorText: detail, cooldownActive: false });
        await persistDailyExhaustionIfNeeded(observation, store, now());
        const error = new Error(`api_football_error_${detail}`);
        error.providerQuota = responseMetadata;
        error.classification = observation.classification;
        throw error;
      }
      if (!Array.isArray(payload?.response)) throw new Error('api_football_invalid_response');
      metrics.successful += 1;
      return returnPayload ? payload : payload.response;
    }
    throw new Error('api_football_request_failed');
  }

  // 2026-07-31: the cheapest, most stable API-Football endpoint that exists specifically to
  // answer "is this account active and how much daily quota is left" -- /status. Unlike
  // requestRows(), it does NOT expect payload.response to be an array (API-Football's /status
  // response shape is {account, subscription:{plan,end,active}, requests:{current,limit_day}}),
  // and it never retries on a 429/daily-limit response -- a single real, minimal call, not a
  // scan. Shares the same serialized queue and the same recordObservation()/classifier as
  // requestRows(), so a failure here is diagnosed identically.
  async function requestStatus({ url, headers = {}, fetchImpl = fetch, store = null, lane = DEFAULT_API_FOOTBALL_LANE } = {}) {
    if (!url) throw new Error('api_football_url_required');
    const normalizedLane = normalizeApiFootballLane(lane);
    metrics.planned += 1;
    await admitOrThrow(normalizedLane, store);
    metrics.executed += 1;
    const response = await queuedRequest(() => fetchImpl(url, { headers }), store, { lane: normalizedLane });
    let payload = null;
    try { payload = await response.json(); } catch (_) { if (response?.ok) throw new Error('api_football_invalid_json'); }
    const detail = flattenErrors(payload?.errors);
    if (!response?.ok || detail) {
      if (isRateLimited(response?.status, detail)) {
        forceConservativeWindow(now());
        await persistToStore(store);
        metrics.rateLimited += 1;
      }
      const observation = recordObservation({ url, response, status: response?.status, bodyErrorText: detail, cooldownActive: false });
      await persistDailyExhaustionIfNeeded(observation, store, now());
      const error = new Error(detail ? `api_football_error_${detail}` : `api_football_http_${response?.status || 'unknown'}`);
      error.classification = observation.classification;
      error.observation = observation;
      throw error;
    }
    metrics.successful += 1;
    return { account: payload?.response ?? null, httpStatus: response?.status ?? null };
  }

  // 2026-09-03 (issue #837 follow-up, team-season-statistics backfill): API-Football's
  // /teams/statistics endpoint is a real, documented exception to the "response is always an
  // array" shape requestRows() enforces -- its `response` field is a single OBJECT
  // ({league, team, form, fixtures, goals, biggest, clean_sheet, failed_to_score, penalty,
  // lineups, cards}), not an array of rows. requestRows()'s own `if
  // (!Array.isArray(payload?.response)) throw` would reject every real successful call to this
  // endpoint, not just malformed ones -- so a caller needing a single-object endpoint cannot use
  // requestRows() at all. This mirrors requestStatus()'s own object-shaped exception immediately
  // above (same reasoning, same real precedent) rather than inventing a new pattern: same
  // serialized queue, same pacing, same rate-limit classification and cross-isolate KV state, no
  // retry on a rate-limited response (kept deliberately conservative -- callers of this endpoint
  // are expected to be low-frequency, budget-bounded backfill lanes, not something that should
  // ever auto-retry into a second real request on its own).
  async function requestObject({ url, headers = {}, fetchImpl = fetch, store = null, lane = DEFAULT_API_FOOTBALL_LANE } = {}) {
    if (!url) throw new Error('api_football_url_required');
    const normalizedLane = normalizeApiFootballLane(lane);
    metrics.planned += 1;
    await admitOrThrow(normalizedLane, store);
    metrics.executed += 1;
    const response = await queuedRequest(() => fetchImpl(url, { headers }), store, { lane: normalizedLane });
    let payload = null;
    try { payload = await response.json(); } catch (_) { if (response?.ok) throw new Error('api_football_invalid_json'); }
    const detail = flattenErrors(payload?.errors);
    if (!response?.ok || detail) {
      if (isRateLimited(response?.status, detail)) {
        forceConservativeWindow(now());
        await persistToStore(store);
        metrics.rateLimited += 1;
      }
      const observation = recordObservation({ url, response, status: response?.status, bodyErrorText: detail, cooldownActive: false });
      await persistDailyExhaustionIfNeeded(observation, store, now());
      const error = new Error(detail ? `api_football_error_${detail}` : `api_football_http_${response?.status || 'unknown'}`);
      error.classification = observation.classification;
      error.observation = observation;
      error.rateLimited = observation.classification === 'MINUTE_RATE_LIMITED' || observation.classification === 'DAILY_QUOTA_EXHAUSTED';
      throw error;
    }
    metrics.successful += 1;
    return { response: payload?.response ?? null, httpStatus: response?.status ?? null };
  }

  // Real, honest numbers only -- see the module-level comment at the top of this file. `dailyQuota`
  // reflects exactly what THIS isolate currently knows (in-memory state, possibly hydrated from KV
  // the last time a real request ran) -- snapshotAsync() below does a fresh, zero-cost KV read
  // first for a caller (e.g. an operations status endpoint) that needs the most current
  // cross-isolate picture without spending any real provider quota to get it.
  function dailyQuotaSnapshot(atMs) {
    ensureDailyQuotaFresh(atMs);
    const critical = criticalRequestsToday();
    const backfillUsed = state.dailyQuota.byLane.backfill || 0;
    const backfillAllowed = Math.floor(critical * BACKFILL_RESERVE_RATIO);
    return {
      day: state.dailyQuota.day,
      totalRequestsToday: state.dailyQuota.total,
      byLane: { ...state.dailyQuota.byLane },
      exhaustion: {
        active: dailyExhaustionActive(atMs),
        day: state.dailyExhaustion?.day ?? null,
        observedAt: state.dailyExhaustion?.observedAt ?? null,
        requestsAtExhaustion: state.dailyExhaustion?.requestsAtExhaustion ?? null
      },
      reservation: {
        criticalLanes: [...API_FOOTBALL_CRITICAL_LANES],
        backfillReserveRatio: BACKFILL_RESERVE_RATIO,
        criticalRequestsToday: critical,
        backfillRequestsToday: backfillUsed,
        backfillAllowedToday: backfillAllowed,
        backfillRemainingToday: Math.max(0, backfillAllowed - backfillUsed)
      }
    };
  }
  function snapshot() { return { lastRequestAt: state.lastRequestAt, windowStartedAt: state.windowStartedAt, limit: state.limit, remaining: state.remaining, lastObserved: state.lastObserved, metrics: { ...metrics }, dailyQuota: dailyQuotaSnapshot(now()) }; }
  // Zero-provider-cost: only ever reads KV (never calls fetchImpl), so it is exempt from the
  // budget it reports on, matching the "aggregating already-persisted data is not subject to the
  // budget" requirement. Intended for operations/readiness status surfaces.
  async function snapshotAsync(store) {
    await hydrateFromStore(store);
    await hydrateDailyQuota(store, now());
    return snapshot();
  }
  return { requestRows, requestStatus, requestObject, snapshot, snapshotAsync };
}

const singleton = createApiFootballBackpressure();

module.exports = {
  RATE_WINDOW_MS,
  RATE_BUFFER_MS,
  FALLBACK_RETRY_MS,
  MAX_RETRIES,
  SHORT_RETRY_BASE_MS,
  SHORT_RETRY_JITTER_MS,
  RATE_STATE_KV_KEY,
  RATE_STATE_KV_TTL_SECONDS,
  API_FOOTBALL_LANES,
  API_FOOTBALL_CRITICAL_LANES,
  DEFAULT_API_FOOTBALL_LANE,
  BACKFILL_RESERVE_RATIO,
  DAILY_QUOTA_KV_KEY_PREFIX,
  DAILY_QUOTA_KV_TTL_SECONDS,
  DAILY_EXHAUSTION_KV_KEY,
  createApiFootballBackpressure,
  requestApiFootballRows: singleton.requestRows,
  requestApiFootballStatus: singleton.requestStatus,
  requestApiFootballObject: singleton.requestObject,
  apiFootballRateSnapshot: singleton.snapshot,
  apiFootballRateSnapshotAsync: singleton.snapshotAsync,
  isRateLimited,
  flattenErrors,
  classifyApiFootballError
};
