import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyProductionProviderBlockers } from '../scripts/classify-production-provider-blockers.mjs';

test('classifies simultaneous configured empty providers without blaming credentials', () => {
  const result = classifyProductionProviderBlockers({
    blockers: ['ALL_PROVIDERS_FAILED', 'EMPTY_DATA'],
    provider: {
      attempts: [
        { providerId: 'the-odds-api', errorType: 'EMPTY_RESPONSE', error: 'active_discovery_empty_response' },
        { providerId: 'api-football', errorType: 'EMPTY_RESPONSE', error: 'provider_empty_response' }
      ]
    },
    providerStatus: {
      providers: [
        { providerId: 'the-odds-api', configured: true, quota: { consecutiveFailures: 4, lastError: 'active_discovery_empty_response' } },
        { providerId: 'api-football', configured: true, quota: { consecutiveFailures: 4, lastError: 'provider_empty_response' } }
      ],
      credentials: [
        { key: 'BETPRO_THE_ODDS_API_KEY', present: true },
        { key: 'BETPRO_API_FOOTBALL_KEY', present: true }
      ]
    },
    ingestion: { eventsReceived: 0, providerError: 'ALL_PROVIDERS_FAILED' }
  });

  assert.equal(result.classification, 'MULTI_PROVIDER_EMPTY_RESPONSE');
  assert.equal(result.nearestAction, 'INSPECT_24H_WINDOW_AND_CONFIGURED_ENDPOINTS');
  assert.equal(result.externalConfigurationRequired, false);
  assert.deepEqual(result.providersAttempted, ['the-odds-api', 'api-football']);
  assert.equal(result.safety.externalEffectsExecuted, false);
});

test('classifies provider authentication failures as external configuration', () => {
  const result = classifyProductionProviderBlockers({
    provider: { attempts: [{ providerId: 'api-football', errorType: 'AUTH_ERROR', error: 'provider_http_401' }] },
    providerStatus: { providers: [{ providerId: 'api-football', configured: true }] }
  });

  assert.equal(result.classification, 'PROVIDER_AUTHENTICATION_FAILURE');
  assert.equal(result.externalConfigurationRequired, true);
});
