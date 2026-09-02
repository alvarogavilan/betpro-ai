const FAST_LIVE_CRON = '* * * * *';
const LIVE_CRON = '10,25,40,55 * * * *';
const PREMATCH_CRON = '7 * * * *';
const SETTLEMENT_CRON = '3,8,13,18,23,28,33,38,43,48,53,58 * * * *';
const INTERNAL_LIVE_CRON = 'betpro-live-every-fifteen-minutes-v70';

function controllerWithCron(controller, cron) {
  return { ...controller, cron };
}

function liveOnlyIsolationEnabled(env = {}) {
  return String(env.BETPRO_LIVE_SKIP_PREMATCH_FEED || '').trim().toLowerCase() === 'true';
}

function liveRuntimeEnv(env = {}) {
  return {
    ...env,
    // Legacy worker.js used TELEGRAM_FREE_CHANNEL_ID to publish monthly performance from
    // forecastlog, which includes internally graded forecasts that were never public picks.
    // The governed publication path uses BETPRO_TELEGRAM_FREE_CHAT_ID and immutable human
    // approval instead, so blank only the legacy destination here.
    TELEGRAM_FREE_CHANNEL_ID: '',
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
  const liveOnly = liveOnlyIsolationEnabled(env);
  return {
    ...env,
    TELEGRAM_FREE_CHANNEL_ID: '',
    BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED: 'false',
    BETPRO_MANUAL_PREMATCH_AUDIT_DATE_MADRID: '',
    BETPRO_CRON_DAY_INTERVAL_MINUTES: String(env.BETPRO_CRON_DAY_INTERVAL_MINUTES || '60'),
    // Defense in depth: both real call sites already gate on liveOnlyIsolationEnabled(env) before
    // ever reaching here, but this must still carry the true isolation signal through rather than
    // clearing it, so a future caller that skips that gate cannot accidentally let PREMATCH run
    // while LIVE-only isolation is active. See test/live-only-prematch-provider-isolation.test.js.
    BETPRO_LIVE_SKIP_PREMATCH_FEED: liveOnly ? 'true' : 'false',
    BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'false',
    BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED: 'false',
    BETPRO_PREMATCH_CRON_AUTHORITATIVE: 'true',
    BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT: '5'
  };
}

export {
  FAST_LIVE_CRON,
  LIVE_CRON,
  PREMATCH_CRON,
  SETTLEMENT_CRON,
  INTERNAL_LIVE_CRON,
  controllerWithCron,
  liveOnlyIsolationEnabled,
  liveRuntimeEnv,
  prematchRuntimeEnv
};
