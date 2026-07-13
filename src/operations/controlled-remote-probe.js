const MODEL = 'controlled-remote-probe-v1';

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function enabled(value) {
  return value === true || text(String(value ?? '')).toLowerCase() === 'true';
}

function providerRequest(env = {}) {
  const provider = text(env.BETPRO_FEED_PROVIDER);
  if (provider === 'api-football') {
    return {
      provider,
      url: 'https://v3.football.api-sports.io/status',
      headers: { 'x-apisports-key': text(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY) }
    };
  }
  if (provider === 'the-odds-api') {
    const key = text(env.BETPRO_THE_ODDS_API_KEY || env.THE_ODDS_API_KEY);
    return {
      provider,
      url: `https://api.the-odds-api.com/v4/sports/?apiKey=${encodeURIComponent(key)}`,
      headers: {}
    };
  }
  if (provider === 'generic') {
    return {
      provider,
      url: text(env.BETPRO_GENERIC_FEED_URL),
      headers: text(env.BETPRO_GENERIC_FEED_TOKEN)
        ? { authorization: `Bearer ${text(env.BETPRO_GENERIC_FEED_TOKEN)}` }
        : {}
    };
  }
  return { provider, url: '', headers: {} };
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}${url.pathname}`;
  } catch {
    return null;
  }
}

export async function runControlledRemoteProbe(env = {}, input = {}, dependencies = {}) {
  const fetcher = dependencies.fetcher || globalThis.fetch;
  const blockers = [];
  const request = providerRequest(env);
  const confirmed = input.confirmRemote === true;

  if (!confirmed) blockers.push('REMOTE_CONFIRMATION_REQUIRED');
  if (!enabled(env.BETPRO_FEED_PROVIDER_ENABLED)) blockers.push('FEED_PROVIDER_DISABLED');
  if (!['api-football', 'the-odds-api', 'generic'].includes(request.provider)) blockers.push('FEED_PROVIDER_UNSUPPORTED');
  if (!request.url) blockers.push('FEED_PROVIDER_ENDPOINT_MISSING');
  if (typeof fetcher !== 'function') blockers.push('FETCH_UNAVAILABLE');

  const result = {
    model: MODEL,
    ready: false,
    blockers,
    provider: request.provider || null,
    endpoint: safeUrl(request.url),
    confirmed,
    remote: { called: false, ok: false, status: null, contentType: null, responseBytes: 0 },
    secretsExposed: false,
    kvWritten: false,
    externalEffectsExecuted: false,
    safety: { publish: false, telegram: false, x: false, betting: false, payments: false, humanReviewRequired: true }
  };

  if (blockers.length) return result;

  const controller = new AbortController();
  const timeoutMs = Math.min(10000, Math.max(1000, Number(input.timeoutMs) || 5000));
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(request.url, {
      method: 'GET',
      headers: { accept: 'application/json', ...request.headers },
      signal: controller.signal,
      redirect: 'error'
    });
    const body = await response.text();
    result.remote = {
      called: true,
      ok: response.ok,
      status: response.status,
      contentType: text(response.headers.get('content-type')) || null,
      responseBytes: new TextEncoder().encode(body.slice(0, 65536)).byteLength
    };
    if (!response.ok) result.blockers.push('REMOTE_PROVIDER_REJECTED');
    if (body.length > 65536) result.blockers.push('REMOTE_RESPONSE_TOO_LARGE');
  } catch (error) {
    result.remote.called = true;
    result.blockers.push(error?.name === 'AbortError' ? 'REMOTE_PROVIDER_TIMEOUT' : 'REMOTE_PROVIDER_UNREACHABLE');
  } finally {
    clearTimeout(timer);
  }

  result.ready = result.blockers.length === 0 && result.remote.ok;
  return result;
}

export const CONTROLLED_REMOTE_PROBE = Object.freeze({ MODEL });
