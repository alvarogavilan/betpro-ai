const RATE_WINDOW_MS = 60 * 1000;
const RATE_BUFFER_MS = 250;
const FALLBACK_RETRY_MS = 1000;
const MAX_RETRIES = 1;

function text(value) { return String(value ?? '').trim(); }
function finite(value) { if (value === null || value === undefined || value === '') return null; const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function header(response, name) { try { return response?.headers?.get?.(name) ?? response?.headers?.get?.(name.toLowerCase()) ?? null; } catch (_) { return null; } }
function flattenErrors(value) { if (!value) return ''; if (typeof value === 'string') return value; if (Array.isArray(value)) return value.map(flattenErrors).filter(Boolean).join(' | '); if (typeof value === 'object') return Object.values(value).map(flattenErrors).filter(Boolean).join(' | '); return text(value); }
function isRateLimited(status, detail) { return Number(status) === 429 || /too many requests|rate.?limit|requests per minute/i.test(text(detail)); }

function createApiFootballBackpressure({ sleepImpl = sleep, now = () => Date.now() } = {}) {
  const state = { queue: Promise.resolve(), lastRequestAt: 0, windowStartedAt: 0, limit: null, remaining: null };

  function updateRateState(response) {
    const observedAt = now();
    const limit = finite(header(response, 'X-RateLimit-Limit'));
    const remaining = finite(header(response, 'X-RateLimit-Remaining'));
    if (limit !== null && limit > 0) state.limit = limit;
    if (remaining !== null) {
      if (state.remaining === null || remaining > state.remaining) state.windowStartedAt = observedAt;
      state.remaining = remaining;
    }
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

  async function queuedRequest(task) {
    const run = state.queue.then(async () => {
      const observedAt = now();
      const lowRemainingWait = state.remaining !== null && state.remaining <= 1 ? untilResetMs() : 0;
      const gapWait = state.lastRequestAt ? Math.max(0, state.lastRequestAt + gapMs() - observedAt) : 0;
      const waitMs = Math.max(lowRemainingWait, gapWait);
      if (waitMs > 0) await sleepImpl(waitMs);
      const response = await task();
      state.lastRequestAt = now();
      updateRateState(response);
      return response;
    });
    state.queue = run.catch(() => undefined);
    return run;
  }

  async function requestRows({ url, headers = {}, fetchImpl = fetch, onResponse, returnPayload = false } = {}) {
    if (!url) throw new Error('api_football_url_required');
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      const response = await queuedRequest(() => fetchImpl(url, { headers }));
      const responseMetadata = typeof onResponse === 'function' ? onResponse(response) : null;
      let payload = null;
      try { payload = await response.json(); } catch (_) { if (response?.ok) throw new Error('api_football_invalid_json'); }
      const detail = flattenErrors(payload?.errors);
      if (isRateLimited(response?.status, detail)) {
        state.remaining = 0;
        if (attempt < MAX_RETRIES) { await sleepImpl(retryDelayMs(response)); continue; }
        const error = new Error('api_football_rate_limited');
        error.rateLimited = true;
        error.providerQuota = responseMetadata;
        throw error;
      }
      if (Number(response?.status) >= 500 && attempt < MAX_RETRIES) { await sleepImpl(FALLBACK_RETRY_MS); continue; }
      if (!response?.ok) {
        const error = new Error(`api_football_http_${response?.status || 'unknown'}`);
        error.providerQuota = responseMetadata;
        throw error;
      }
      if (detail) {
        const error = new Error(`api_football_error_${detail}`);
        error.providerQuota = responseMetadata;
        throw error;
      }
      if (!Array.isArray(payload?.response)) throw new Error('api_football_invalid_response');
      return returnPayload ? payload : payload.response;
    }
    throw new Error('api_football_request_failed');
  }

  function snapshot() { return { lastRequestAt: state.lastRequestAt, windowStartedAt: state.windowStartedAt, limit: state.limit, remaining: state.remaining }; }
  return { requestRows, snapshot };
}

const singleton = createApiFootballBackpressure();

module.exports = {
  RATE_WINDOW_MS,
  RATE_BUFFER_MS,
  FALLBACK_RETRY_MS,
  MAX_RETRIES,
  createApiFootballBackpressure,
  requestApiFootballRows: singleton.requestRows,
  apiFootballRateSnapshot: singleton.snapshot,
  isRateLimited,
  flattenErrors
};
