const test = require('node:test');
const assert = require('node:assert/strict');
const { runtimeDiagnostics } = require('../../src/ingestion/provider-orchestrator');

test('reports active football discovery details', () => {
  const diagnostics = runtimeDiagnostics({
    discovery: {
      requestMode: 'bounded_parallel_event_discovery_sequential_odds_window_fallback',
      sportsScanned: 12,
      oddsSportsRequested: 3
    },
    bet365ReferenceCatalog: { events: 14, error: null }
  }, true);

  assert.equal(diagnostics.enabled, true);
  assert.equal(diagnostics.mode, 'active_football');
  assert.equal(diagnostics.fallback.used, false);
  assert.equal(diagnostics.discovery.sportsScanned, 12);
  assert.equal(diagnostics.bet365ReferenceCatalog.events, 14);
});

test('reports a bounded legacy fallback and redacts its reason', () => {
  const diagnostics = runtimeDiagnostics({
    discoveryFallback: {
      used: true,
      reason: 'provider_http_429 apiKey=super-secret',
      mode: 'legacy_configured_url'
    }
  }, true);

  assert.equal(diagnostics.mode, 'legacy_fallback');
  assert.equal(diagnostics.fallback.used, true);
  assert.equal(diagnostics.fallback.mode, 'legacy_configured_url');
  assert.match(diagnostics.fallback.reason, /\[REDACTED\]/);
  assert.doesNotMatch(diagnostics.fallback.reason, /super-secret/);
});

test('reports configured URL mode when active discovery is disabled', () => {
  const diagnostics = runtimeDiagnostics({}, false);
  assert.equal(diagnostics.enabled, false);
  assert.equal(diagnostics.mode, 'configured_provider_url');
  assert.equal(diagnostics.fallback.used, false);
});
