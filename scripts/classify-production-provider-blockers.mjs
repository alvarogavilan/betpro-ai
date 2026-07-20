import fs from 'node:fs';

const text = value => String(value ?? '').trim();
const rows = value => Array.isArray(value) ? value : [];

export function classifyProductionProviderBlockers(prematch = {}) {
  const attempts = rows(prematch?.provider?.attempts);
  const health = rows(prematch?.providerHealth || prematch?.providerStatus?.providers);
  const credentials = rows(prematch?.providerStatus?.credentials || prematch?.configuration?.credentials);
  const presentCredentials = credentials.filter(item => item?.present === true).map(item => text(item.key)).filter(Boolean);
  const emptyAttempts = attempts.filter(item => text(item?.errorType).toUpperCase() === 'EMPTY_RESPONSE');
  const configuredHealth = health.filter(item => item?.configured === true);
  const persistentFailures = configuredHealth.filter(item => Number(item?.quota?.consecutiveFailures || item?.consecutiveFailures || 0) >= 3);
  const providersAttempted = attempts.map(item => text(item.providerId)).filter(Boolean);
  const errors = attempts.map(item => ({
    providerId: text(item.providerId),
    errorType: text(item.errorType) || null,
    error: text(item.error) || null
  }));

  let classification = 'PROVIDER_STATUS_INCONCLUSIVE';
  let nearestAction = 'INSPECT_PROVIDER_ATTEMPTS';
  let externalConfigurationRequired = false;

  if (attempts.length === 0) {
    classification = 'NO_PROVIDER_ATTEMPTS';
    nearestAction = 'VERIFY_REMOTE_PROVIDER_EXECUTION';
  } else if (configuredHealth.length === 0) {
    classification = 'NO_CONFIGURED_PROVIDER';
    nearestAction = 'CONFIGURE_AT_LEAST_ONE_PREMATCH_PROVIDER';
    externalConfigurationRequired = true;
  } else if (emptyAttempts.length === attempts.length && new Set(providersAttempted).size >= 2) {
    classification = 'MULTI_PROVIDER_EMPTY_RESPONSE';
    nearestAction = 'INSPECT_24H_WINDOW_AND_CONFIGURED_ENDPOINTS';
  } else if (emptyAttempts.length === attempts.length) {
    classification = 'SINGLE_PROVIDER_EMPTY_RESPONSE';
    nearestAction = 'INSPECT_PROVIDER_ENDPOINT_AND_NORMALIZATION';
  } else if (attempts.some(item => text(item?.errorType).toUpperCase() === 'AUTH_ERROR')) {
    classification = 'PROVIDER_AUTHENTICATION_FAILURE';
    nearestAction = 'ROTATE_OR_RECONFIGURE_PROVIDER_CREDENTIALS';
    externalConfigurationRequired = true;
  } else if (attempts.some(item => text(item?.errorType).toUpperCase() === 'RATE_LIMITED')) {
    classification = 'PROVIDER_RATE_LIMITED';
    nearestAction = 'WAIT_FOR_PROVIDER_QUOTA_OR_USE_HEALTHY_FALLBACK';
  }

  return {
    generatedAt: new Date().toISOString(),
    classification,
    nearestAction,
    externalConfigurationRequired,
    providersAttempted,
    configuredProviders: configuredHealth.map(item => text(item.providerId)).filter(Boolean),
    presentCredentials,
    attempts: errors,
    persistentFailures: persistentFailures.map(item => ({
      providerId: text(item.providerId),
      consecutiveFailures: Number(item?.quota?.consecutiveFailures || item?.consecutiveFailures || 0),
      lastError: text(item?.quota?.lastError || item?.lastError) || null,
      lastFailureAt: text(item?.quota?.lastFailureAt || item?.lastFailureAt) || null
    })),
    evidence: {
      eventsReceived: Number(prematch?.ingestion?.eventsReceived || prematch?.metrics?.eventsReceived || 0),
      providerError: text(prematch?.ingestion?.providerError || prematch?.provider?.errorType) || null,
      blockers: rows(prematch?.blockers)
    },
    safety: {
      publishes: false,
      telegramSends: false,
      bets: false,
      payments: false,
      externalEffectsExecuted: false
    }
  };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const input = process.argv[2] || 'prematch-readiness.json';
  const output = process.argv[3] || 'provider-blocker-analysis.json';
  const prematch = JSON.parse(fs.readFileSync(input, 'utf8'));
  const result = classifyProductionProviderBlockers(prematch);
  fs.writeFileSync(output, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
}
