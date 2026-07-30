// TEMPORARY (one-time, zero-credit root-cause diagnostic for the 51/51 HTTP 422
// failures observed on GET /sports/{sport}/events, see docs/operations/CURRENT_PRODUCTION_BLOCKER.md).
// Only ever calls /sports/ and /sports/{key}/events -- both confirmed to cost 0 credits
// (see the rotated-key validation). Never calls /odds/. Admin-gated (BETPRO_ADMIN_TOKEN),
// read-only, no pipeline/state mutation. Revert once the root cause is confirmed and fixed.
const BASE_URL = 'https://api.the-odds-api.com/v4';
function clean(value) { return String(value ?? '').trim(); }
function sameText(left, right) { const a = clean(left), b = clean(right); if (!a || !b || a.length !== b.length) return false; let mismatch = 0; for (let i = 0; i < a.length; i += 1) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i); return mismatch === 0; }
function adminToken(request) { const bearer = clean(request?.headers?.get?.('authorization')); if (bearer.toLowerCase().startsWith('bearer ')) return clean(bearer.slice(7)); return clean(request?.headers?.get?.('x-admin-token')); }
function authorized(request, env = {}) { return sameText(adminToken(request), env.BETPRO_ADMIN_TOKEN); }

async function attempt(fetchImpl, url) {
  try {
    const response = await fetchImpl(url, { headers: { accept: 'application/json' } });
    const bodyText = await response.text().catch(() => null);
    return { status: response?.status ?? null, ok: response?.ok === true, bodyText: bodyText ?? null };
  } catch (error) {
    return { status: null, ok: false, error: String(error?.message || error) };
  }
}

export async function diagnoseOddsApiEventsFormat(env = {}, fetchImpl = fetch) {
  const apiKey = clean(env.BETPRO_THE_ODDS_API_KEY);
  if (!apiKey) return { ok: false, reason: 'BETPRO_THE_ODDS_API_KEY_MISSING' };
  const sportsUrl = `${BASE_URL}/sports/?apiKey=${encodeURIComponent(apiKey)}`;
  const sportsResult = await attempt(fetchImpl, sportsUrl);
  let sampleSportKey = null;
  if (sportsResult.ok && sportsResult.bodyText) {
    try {
      const sports = JSON.parse(sportsResult.bodyText);
      sampleSportKey = Array.isArray(sports) ? (sports.find(s => s.active === true && s.has_outrights !== true && String(s.group || '').toLowerCase() === 'soccer')?.key || sports[0]?.key || null) : null;
    } catch { /* ignore parse error, reported via sportsResult itself */ }
  }
  if (!sampleSportKey) return { ok: false, reason: 'NO_SAMPLE_SPORT_KEY', sportsResult: { status: sportsResult.status, ok: sportsResult.ok } };

  const nowMs = Date.now();
  const withMs = new Date(nowMs).toISOString();
  const noMs = withMs.replace(/\.\d{3}Z$/, 'Z');
  const toWithMs = new Date(nowMs + 24 * 3600 * 1000).toISOString();
  const toNoMs = toWithMs.replace(/\.\d{3}Z$/, 'Z');

  const variants = [
    { label: 'current_code_shape_with_milliseconds', params: { apiKey, commenceTimeFrom: withMs, commenceTimeTo: toWithMs } },
    { label: 'without_milliseconds', params: { apiKey, commenceTimeFrom: noMs, commenceTimeTo: toNoMs } },
    { label: 'no_commence_time_params_at_all', params: { apiKey } },
  ];

  const results = [];
  for (const variant of variants) {
    const url = new URL(`${BASE_URL}/sports/${encodeURIComponent(sampleSportKey)}/events`);
    for (const [key, value] of Object.entries(variant.params)) url.searchParams.set(key, value);
    const result = await attempt(fetchImpl, url.toString());
    results.push({
      label: variant.label,
      url: url.toString().replace(apiKey, 'REDACTED'),
      params: { ...variant.params, apiKey: 'REDACTED' },
      status: result.status,
      ok: result.ok,
      bodyText: result.bodyText ? result.bodyText.slice(0, 2000) : null,
      error: result.error || null,
    });
  }

  return { ok: true, sampleSportKey, sportsHttpStatus: sportsResult.status, variants: results };
}

export async function handleOddsApiEventsFormatDiagnosticAdmin(request, env = {}) {
  if (request.method !== 'GET') return new Response(JSON.stringify({ ok: false, error: 'METHOD_NOT_ALLOWED' }), { status: 405, headers: { 'content-type': 'application/json' } });
  if (!authorized(request, env)) return new Response(JSON.stringify({ ok: false, error: 'UNAUTHORIZED' }), { status: 401, headers: { 'content-type': 'application/json' } });
  const result = await diagnoseOddsApiEventsFormat(env, fetch);
  return new Response(JSON.stringify({ ...result, safety: { readOnly: true, oddsEndpointCalled: false, creditsConsumed: 0, scopeAdminOnly: true } }, null, 2), { headers: { 'content-type': 'application/json' } });
}
