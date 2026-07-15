import { buildRecoveryPlan, summarizeSyntheticChecks } from './system-doctor.js';

const DEFAULT_TIMEOUT_MS = 8_000;

function text(value) { return String(value ?? '').trim(); }
function upper(value) { return text(value).toUpperCase(); }

function safeHeaders(token) {
  return token ? { authorization: `Bearer ${token}`, 'content-type': 'application/json' } : { 'content-type': 'application/json' };
}

async function withTimeout(task, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

function failure(code, provider, detail, critical = true, extra = {}) {
  const plan = buildRecoveryPlan({ code, provider, attempts: 0, cacheAvailable: extra.cacheAvailable === true });
  return {
    name: provider,
    ok: false,
    critical,
    detail: text(detail) || code,
    code,
    recovery: plan,
    ...extra
  };
}

function success(name, detail = 'ok', extra = {}) {
  return { name, ok: true, critical: true, detail, code: 'OK', ...extra };
}

async function checkKv(env) {
  if (!env?.LIVE_KV || typeof env.LIVE_KV.get !== 'function') {
    return failure('CONTRACT_INVALID', 'kv', 'LIVE_KV binding unavailable');
  }
  try {
    await env.LIVE_KV.get('__betpro_system_doctor_probe__');
    return success('kv', 'LIVE_KV readable');
  } catch (error) {
    return failure('TEMPORARY_UNAVAILABLE', 'kv', error?.message || 'LIVE_KV read failed');
  }
}

async function checkJsonEndpoint({ name, url, fetchImpl, token, method = 'GET', body, validate, critical = true }) {
  if (!url) return failure('CREDENTIAL_MISSING', name, `${name} endpoint unavailable`, critical);
  try {
    const response = await withTimeout((signal) => fetchImpl(url, {
      method,
      headers: safeHeaders(token),
      body: body === undefined ? undefined : JSON.stringify(body),
      signal
    }));
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const code = response.status === 401 || response.status === 403 ? 'CREDENTIAL_REJECTED'
        : response.status === 429 ? 'RATE_LIMITED'
        : response.status >= 500 ? 'TEMPORARY_UNAVAILABLE'
        : 'CONTRACT_INVALID';
      return failure(code, name, `${name} returned HTTP ${response.status}`, critical, { status: response.status });
    }
    const validation = validate(payload);
    if (validation !== true) return failure('CONTRACT_INVALID', name, text(validation) || `${name} contract invalid`, critical);
    return success(name, `${name} contract healthy`, { status: response.status });
  } catch (error) {
    const code = error?.name === 'AbortError' ? 'TIMEOUT' : 'TEMPORARY_UNAVAILABLE';
    return failure(code, name, error?.message || `${name} request failed`, critical);
  }
}

export async function runSystemDoctorSyntheticChecks(input = {}) {
  const env = input.env || {};
  const fetchImpl = input.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');

  const baseUrl = text(input.baseUrl || env.BETPRO_PUBLIC_BASE_URL).replace(/\/$/, '');
  const adminToken = text(input.adminToken || env.BETPRO_ADMIN_TOKEN);
  const checks = [];

  checks.push(await checkKv(env));

  checks.push(await checkJsonEndpoint({
    name: 'readiness',
    url: baseUrl ? `${baseUrl}/api/admin/readiness` : '',
    fetchImpl,
    token: adminToken,
    method: 'POST',
    body: { dryRun: true, confirmRemote: false, externalEffects: false },
    validate: (payload) => payload && typeof payload.ready === 'boolean' && Array.isArray(payload.blockers)
  }));

  checks.push(await checkJsonEndpoint({
    name: 'live-radar',
    url: baseUrl ? `${baseUrl}/api/admin/live/radar/verified-scan` : '',
    fetchImpl,
    token: adminToken,
    method: 'POST',
    body: { dryRun: true, externalEffects: false },
    validate: (payload) => payload && payload.externalEffectsExecuted !== true && (
      Array.isArray(payload.blockers) || Array.isArray(payload.fixtures) || Array.isArray(payload.candidates)
    )
  }));

  const providerContracts = [
    ['api-football', env.API_FOOTBALL_KEY || env.BETPRO_API_FOOTBALL_KEY],
    ['bet365', env.ODDS_API_IO_KEY || env.BETPRO_ODDS_API_IO_KEY],
    ['context', env.BETPRO_CONTEXT_FEED_URL]
  ];
  for (const [name, value] of providerContracts) {
    checks.push(value ? success(name, `${name} configuration present`) : failure('CREDENTIAL_MISSING', name, `${name} configuration missing`));
  }

  const summary = summarizeSyntheticChecks(checks);
  return {
    generatedAt: new Date(input.now || Date.now()).toISOString(),
    healthy: summary.healthy,
    criticalFailure: summary.criticalFailure,
    checks,
    failed: checks.filter((check) => !check.ok),
    externalEffectsExecuted: false,
    humanReviewRequired: true,
    safeguards: {
      bet365Mandatory: true,
      liveStatisticsMandatory: true,
      sportingThesisMandatory: true,
      committeeVetoesActive: true,
      publish: false,
      telegram: false,
      x: false,
      betting: false,
      payments: false
    }
  };
}

export function classifySyntheticIncident(check = {}) {
  const code = upper(check.code) || 'UNKNOWN';
  return buildRecoveryPlan({
    code,
    provider: text(check.name) || 'unknown',
    attempts: Number(check.attempts || 0),
    cacheAvailable: check.cacheAvailable === true
  });
}
