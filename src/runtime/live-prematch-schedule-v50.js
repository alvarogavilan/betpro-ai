const LIVE_CRON = '*/15 * * * *';
const PREMATCH_CRON = '7 * * * *';
const INTERNAL_LIVE_CRON = 'betpro-live-every-fifteen-minutes-v70';

function controllerWithCron(controller, cron) {
  return { ...controller, cron };
}

function liveRuntimeEnv(env = {}) {
  return {
    ...env,
    BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED: 'false',
    BETPRO_CRON_DAY_INTERVAL_MINUTES: '240',
    BETPRO_LIVE_SKIP_PREMATCH_FEED: 'true',
    BETPRO_PROVIDER_API_FOOTBALL_DISABLED: 'true',
    BETPRO_PROVIDER_THE_ODDS_API_FALLBACKS: 'generic',
    BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true',
    BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED: 'true'
  };
}

function prematchRuntimeEnv(env = {}) {
  return {
    ...env,
    BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED: 'false',
    BETPRO_MANUAL_PREMATCH_AUDIT_DATE_MADRID: '',
    BETPRO_CRON_DAY_INTERVAL_MINUTES: String(env.BETPRO_CRON_DAY_INTERVAL_MINUTES || '60'),
    BETPRO_LIVE_SKIP_PREMATCH_FEED: 'false',
    BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'false',
    BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED: 'false'
  };
}

export {
  LIVE_CRON,
  PREMATCH_CRON,
  INTERNAL_LIVE_CRON,
  controllerWithCron,
  liveRuntimeEnv,
  prematchRuntimeEnv
};
