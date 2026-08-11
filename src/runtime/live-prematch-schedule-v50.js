const LIVE_CRON = '10,25,40,55 * * * *';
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
    BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED: 'false',
    // Dedicated hourly PREMATCH_CRON tick is authoritative: the real cron fires every hour, but
    // the adaptive night cadence (up to 120 minutes overnight, src/orchestration/cron-scheduler.js
    // scanCadence()) was silently skipping every other hourly tick with reason:'adaptive_cadence',
    // producing eventsReceived=0 and every provider NOT_ATTEMPTED even though the trigger itself
    // ran successfully. This flag makes runCronScheduler() bypass only that temporal gate for this
    // specific tick -- locks, real provider rate limits/cooldowns and every downstream governance
    // gate remain untouched. LIVE_CRON must never set this.
    BETPRO_PREMATCH_CRON_AUTHORITATIVE: 'true'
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
