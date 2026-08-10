// 2026-08-09 (issue #837, CEO definitive architectural directive): API-Football Ultra's real
// per-minute rate limit kept tripping after only a handful of real account requests while the
// account's own dashboard confirmed minimal daily usage (321 of 75,000) -- API-Football's own
// documentation confirms rate limiting "takes into account the IP address used to make the
// calls", and Cloudflare Workers share a rotating egress IP pool across every Workers tenant.
// The architectural fix is to route every real API-Football call through a dedicated, fixed
// public IP (a small forwarding proxy the CEO controls) instead of Cloudflare's shared pool --
// same API key (sent via header, forwarded by the proxy, never stored by it), same endpoints,
// same parameters. This module is the single place that resolves which base URL to use, so
// every real API-Football consumer in the codebase makes that decision identically.
const OFFICIAL_API_FOOTBALL_BASE_URL = 'https://v3.football.api-sports.io';

function clean(value) { return String(value ?? '').trim(); }

// fallbackBaseUrl lets a caller that already had its own (pre-existing) base-URL override
// mechanism keep it working exactly as before -- BETPRO_API_FOOTBALL_PROXY_BASE_URL is the one
// new, unified control the CEO configures once for every real API-Football consumer, and it
// always wins when set; a caller's own legacy fallback (or the official endpoint, the default)
// is used only when the new var is absent. Falls back whenever a configured value fails to parse
// as a URL or isn't HTTPS -- a real account's API key must never be sent in plaintext, so a
// misconfigured non-HTTPS value is refused rather than silently used.
function resolveApiFootballBaseUrl(env = {}, fallbackBaseUrl = OFFICIAL_API_FOOTBALL_BASE_URL) {
  const configured = clean(env.BETPRO_API_FOOTBALL_PROXY_BASE_URL);
  if (!configured) return fallbackBaseUrl;
  let parsed;
  try { parsed = new URL(configured); } catch (_) { return fallbackBaseUrl; }
  if (parsed.protocol !== 'https:') return fallbackBaseUrl;
  return configured.replace(/\/+$/, '');
}

function usingApiFootballProxy(env = {}) {
  const configured = clean(env.BETPRO_API_FOOTBALL_PROXY_BASE_URL);
  if (!configured) return false;
  try { return new URL(configured).protocol === 'https:'; } catch (_) { return false; }
}

module.exports = { OFFICIAL_API_FOOTBALL_BASE_URL, resolveApiFootballBaseUrl, usingApiFootballProxy };
