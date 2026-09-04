const RATE_WINDOW_MS = 60 * 1000;
const RATE_BUFFER_MS = 250;
const FALLBACK_RETRY_MS = 1000;
const MAX_RETRIES = 1;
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
  const metrics = { planned: 0, executed: 0, retried: 0, rateLimited: 0, successful: 0 };
  const state = { queue: Promise.resolve(), lastRequestAt: 0, windowStartedAt: 0, limit: null, remaining: null, lastObserved: null };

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

  async function queuedRequest(task, store, { skipLowRemainingWait = false } = {}) {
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
      await persistToStore(store);
      return response;
    });
    state.queue = run.catch(() => undefined);
    return run;
  }

  async function requestRows({ url, headers = {}, fetchImpl = fetch, onResponse, returnPayload = false, store = null } = {}) {
    if (!url) throw new Error('api_football_url_required');
    metrics.planned += 1;
    let skipLowRemainingWaitNextAttempt = false;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      metrics.executed += 1;
      const response = await queuedRequest(() => fetchImpl(url, { headers }), store, { skipLowRemainingWait: skipLowRemainingWaitNextAttempt });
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
        const error = new Error(`api_football_http_${response?.status || 'unknown'}`);
        error.providerQuota = responseMetadata;
        error.classification = observation.classification;
        throw error;
      }
      if (detail) {
        const observation = recordObservation({ url, response, status: response?.status, bodyErrorText: detail, cooldownActive: false });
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
  async function requestStatus({ url, headers = {}, fetchImpl = fetch, store = null } = {}) {
    if (!url) throw new Error('api_football_url_required');
    metrics.planned += 1;
    metrics.executed += 1;
    const response = await queuedRequest(() => fetchImpl(url, { headers }), store);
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
  async function requestObject({ url, headers = {}, fetchImpl = fetch, store = null } = {}) {
    if (!url) throw new Error('api_football_url_required');
    metrics.planned += 1;
    metrics.executed += 1;
    const response = await queuedRequest(() => fetchImpl(url, { headers }), store);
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
      const error = new Error(detail ? `api_football_error_${detail}` : `api_football_http_${response?.status || 'unknown'}`);
      error.classification = observation.classification;
      error.observation = observation;
      error.rateLimited = observation.classification === 'MINUTE_RATE_LIMITED' || observation.classification === 'DAILY_QUOTA_EXHAUSTED';
      throw error;
    }
    metrics.successful += 1;
    return { response: payload?.response ?? null, httpStatus: response?.status ?? null };
  }

  function snapshot() { return { lastRequestAt: state.lastRequestAt, windowStartedAt: state.windowStartedAt, limit: state.limit, remaining: state.remaining, lastObserved: state.lastObserved, metrics: { ...metrics } }; }
  return { requestRows, requestStatus, requestObject, snapshot };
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
  createApiFootballBackpressure,
  requestApiFootballRows: singleton.requestRows,
  requestApiFootballStatus: singleton.requestStatus,
  requestApiFootballObject: singleton.requestObject,
  apiFootballRateSnapshot: singleton.snapshot,
  isRateLimited,
  flattenErrors,
  classifyApiFootballError
};
