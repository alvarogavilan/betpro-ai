const assert = require('node:assert/strict');
const test = require('node:test');
const { OFFICIAL_API_FOOTBALL_BASE_URL, resolveApiFootballBaseUrl, usingApiFootballProxy } = require('../../src/ingestion/api-football-proxy-base-url');

test('resolveApiFootballBaseUrl falls back to the official endpoint when the proxy is not configured', () => {
  assert.equal(resolveApiFootballBaseUrl({}), OFFICIAL_API_FOOTBALL_BASE_URL);
  assert.equal(resolveApiFootballBaseUrl({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: '' }), OFFICIAL_API_FOOTBALL_BASE_URL);
  assert.equal(resolveApiFootballBaseUrl({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: '   ' }), OFFICIAL_API_FOOTBALL_BASE_URL);
});

test('resolveApiFootballBaseUrl uses a valid, configured HTTPS proxy URL', () => {
  assert.equal(
    resolveApiFootballBaseUrl({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'https://api-football-proxy.example.com' }),
    'https://api-football-proxy.example.com'
  );
});

test('resolveApiFootballBaseUrl trims a trailing slash so path-joining stays identical to the official host', () => {
  assert.equal(
    resolveApiFootballBaseUrl({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'https://api-football-proxy.example.com/' }),
    'https://api-football-proxy.example.com'
  );
});

// Real evidence this session: the API key is only ever sent over the wire via the
// x-apisports-key header, never a query string -- a real account key must never be sent in
// plaintext, so a misconfigured proxy value that isn't HTTPS is refused, not silently used.
test('resolveApiFootballBaseUrl refuses a configured non-HTTPS value and falls back to the official HTTPS endpoint', () => {
  assert.equal(
    resolveApiFootballBaseUrl({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'http://api-football-proxy.example.com' }),
    OFFICIAL_API_FOOTBALL_BASE_URL
  );
});

test('resolveApiFootballBaseUrl falls back to the official endpoint on an unparseable configured value', () => {
  assert.equal(resolveApiFootballBaseUrl({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'not a url' }), OFFICIAL_API_FOOTBALL_BASE_URL);
});

test('usingApiFootballProxy reports true only when a real, valid HTTPS proxy is in effect', () => {
  assert.equal(usingApiFootballProxy({}), false);
  assert.equal(usingApiFootballProxy({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'http://insecure.example.com' }), false);
  assert.equal(usingApiFootballProxy({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'https://api-football-proxy.example.com' }), true);
});

// A caller that already had its own legacy base-URL override (third-bookmaker.js,
// live-radar-admin.js, intelligence-evidence-join.js, current-team-news.js,
// global-football-backfill.js, automatic-shadow-settlement.js) keeps that behavior working
// unchanged when the new, unified proxy var isn't set -- BETPRO_API_FOOTBALL_PROXY_BASE_URL only
// ever needs to be configured once, in one place, to override every real consumer at once.
test('resolveApiFootballBaseUrl uses the caller-supplied fallback when the new proxy var is not set', () => {
  assert.equal(resolveApiFootballBaseUrl({}, 'https://legacy-override.example.com'), 'https://legacy-override.example.com');
});

test('resolveApiFootballBaseUrl still prefers the new proxy var over a caller-supplied fallback', () => {
  assert.equal(
    resolveApiFootballBaseUrl({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'https://api-football-proxy.example.com' }, 'https://legacy-override.example.com'),
    'https://api-football-proxy.example.com'
  );
});

test('resolveApiFootballBaseUrl falls back to the caller-supplied value (not the official default) on an invalid configured proxy', () => {
  assert.equal(resolveApiFootballBaseUrl({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'http://insecure.example.com' }, 'https://legacy-override.example.com'), 'https://legacy-override.example.com');
  assert.equal(resolveApiFootballBaseUrl({ BETPRO_API_FOOTBALL_PROXY_BASE_URL: 'not a url' }, 'https://legacy-override.example.com'), 'https://legacy-override.example.com');
});
