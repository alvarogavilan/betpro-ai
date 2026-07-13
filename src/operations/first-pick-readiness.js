import { runControlledPickPipeline } from '../intelligence/controlled-pick-runner.js';

const MODEL = 'first-pick-readiness-v1';

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function enabled(value) {
  return value === true || text(String(value ?? '')).toLowerCase() === 'true';
}

function unique(values = []) {
  return [...new Set(values.filter(value => typeof value === 'string' && value.trim()))];
}

export function evaluateFirstPickReadiness(env = {}, input = {}) {
  const fixture = input.fixture && typeof input.fixture === 'object' && !Array.isArray(input.fixture)
    ? input.fixture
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
