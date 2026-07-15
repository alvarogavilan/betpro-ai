import { runControlledPickPipeline } from '../intelligence/controlled-pick-runner.js';

const MODEL = 'first-pick-readiness-v3';

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function enabled(value) {
  return value === true || text(String(value ?? '')).toLowerCase() === 'true';
}

function unique(values = []) {
  return [...new Set(values.filter(value => typeof value === 'string' && value.trim()))];
}

function csvValues(value) {
  return text(value).split(',').map(item => item.trim()).filter(Boolean);
}

function positiveNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0;
}

export function evaluateFirstPickReadiness(env = {}, input = {}) {
  const fixture = input.fixture && typeof input.fixture === 'object' && !Array.isArray(input.fixture)
    ? input.fixture
    : null;
  const historyCertification = input.historyCertification && typeof input.historyCertification === 'object' && !Array.isArray(input.historyCertification)
    ? input.historyCertification
    : null;
  const provider = text(env.BETPRO_FEED_PROVIDER);
  const providerCredentialPresent = provider === 'api-football'
    ? Boolean(text(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY))
    : provider === 'the-odds-api'
      ? Boolean(text(env.BETPRO_THE_ODDS_API_KEY || env.THE_ODDS_API_KEY))
      : provider === 'generic'
        ? Boolean(text(env.BETPRO_GENERIC_FEED_TOKEN || env.BETPRO_GENERIC_FEED_URL))
        : false;

  const checks = {
    workerConfigured: true,
    kv: Boolean(env.LIVE_KV || env.BETPRO_MEMORY),
    adminToken: Boolean(text(env.BETPRO_ADMIN_TOKEN)),
    providerSelected: ['api-football', 'the-odds-api', 'generic'].includes(provider),
    providerEnabled: enabled(env.BETPRO_FEED_PROVIDER_ENABLED),
    providerCredentialPresent,
    bet365Required: true,
    bet365CredentialPresent: Boolean(text(env.BETPRO_ODDS_API_IO_KEY)),
    contextFeedUrlPresent: Boolean(text(env.BETPRO_CONTEXT_FEED_URL)),
    contextFeedAllowlistPresent: csvValues(env.BETPRO_CONTEXT_ALLOWED_PUBLISHERS).length > 0,
    historicalIngestionBudgetActive: positiveNumber(env.BETPRO_HISTORY_DAILY_REQUEST_BUDGET),
    historicalLibraryCertified: historyCertification ? historyCertification.certified === true : null,
    liveStatisticsRequired: true,
    humanReviewRequired: true,
    telegramDisabled: !enabled(env.BETPRO_TELEGRAM_ENABLED),
    xDisabled: !enabled(env.BETPRO_X_ENABLED),
    bettingDisabled: !enabled(env.BETPRO_BETTING_ENABLED),
    paymentsDisabled: !enabled(env.BETPRO_PAYMENTS_ENABLED)
  };

  const configurationBlockers = unique([
    ...(!checks.kv ? ['LIVE_KV_MISSING'] : []),
    ...(!checks.adminToken ? ['BETPRO_ADMIN_TOKEN_MISSING'] : []),
    ...(!checks.providerSelected ? ['FEED_PROVIDER_UNSUPPORTED'] : []),
    ...(!checks.providerEnabled ? ['FEED_PROVIDER_DISABLED'] : []),
    ...(!checks.providerCredentialPresent ? ['FEED_PROVIDER_CREDENTIAL_MISSING'] : []),
    ...(!checks.bet365CredentialPresent ? ['BET365_CREDENTIAL_MISSING'] : []),
    ...(!checks.contextFeedUrlPresent ? ['CONTEXT_FEED_URL_MISSING'] : []),
    ...(!checks.contextFeedAllowlistPresent ? ['CONTEXT_FEED_ALLOWLIST_MISSING'] : []),
    ...(!checks.historicalIngestionBudgetActive ? ['HISTORICAL_INGESTION_BUDGET_DISABLED'] : []),
    ...(historyCertification && !checks.historicalLibraryCertified
      ? historyCertification.blockers?.length
        ? historyCertification.blockers
        : ['HISTORICAL_LIBRARY_NOT_CERTIFIED']
      : []),
    ...(!checks.telegramDisabled ? ['TELEGRAM_MUST_REMAIN_DISABLED'] : []),
    ...(!checks.xDisabled ? ['X_MUST_REMAIN_DISABLED'] : []),
    ...(!checks.bettingDisabled ? ['BETTING_MUST_REMAIN_DISABLED'] : []),
    ...(!checks.paymentsDisabled ? ['PAYMENTS_MUST_REMAIN_DISABLED'] : [])
  ]);

  let fixtureRun = null;
  if (fixture) fixtureRun = runControlledPickPipeline({ ...fixture, mode: 'fixture' });

  const blockers = unique([
    ...configurationBlockers,
    ...(fixtureRun && !fixtureRun.ready ? fixtureRun.blockers || ['FIXTURE_PIPELINE_BLOCKED'] : [])
  ]);

  return {
    model: MODEL,
    ready: blockers.length === 0,
    blockers,
    checks,
    provider: provider || null,
    fixtureEvaluated: Boolean(fixtureRun),
    fixtureRun,
    historyCertificationEvaluated: Boolean(historyCertification),
    historyCertification,
    secretsExposed: false,
    external: {
      providerCalled: false,
      kvWritten: false,
      telegramSent: false,
      xPublished: false,
      betPlaced: false,
      paymentExecuted: false
    },
    safety: {
      publish: false,
      telegram: false,
      x: false,
      betting: false,
      payments: false,
      humanReviewRequired: true
    }
  };
}

export const FIRST_PICK_READINESS = Object.freeze({ MODEL });