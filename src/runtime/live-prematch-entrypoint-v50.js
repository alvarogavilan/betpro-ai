import worker from '../../worker.js';

const LIVE_CRON = '* * * * *';
const DAILY_PREMATCH_CRON = '7 3 * * *';
const INTERNAL_LIVE_CRON = 'betpro-live-every-minute-v50';
const INTERNAL_PREMATCH_CRON = '* * * * *';

function controllerWithCron(controller, cron) {
  return { ...controller, cron };
}

function liveRuntimeEnv(env = {}) {
  return {
    ...env,
    BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED: 'false',
    BETPRO_CRON_DAY_INTERVAL_MINUTES: '1440',
    BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'true',
    BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED: 'true'
  };
}

function prematchRuntimeEnv(env = {}) {
  return {
    ...env,
    BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED: 'true',
    BETPRO_MANUAL_PREMATCH_AUDIT_DATE_MADRID: '',
    BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED: 'false',
    BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED: 'false'
  };
}

export default {
  fetch(request, env, ctx) {
    return worker.fetch(request, env, ctx);
  },

  scheduled(controller, env, ctx) {
    if (controller?.cron === DAILY_PREMATCH_CRON) {
      return worker.scheduled(
        controllerWithCron(controller, INTERNAL_PREMATCH_CRON),
        prematchRuntimeEnv(env),
        ctx
      );
    }

    if (controller?.cron === LIVE_CRON) {
      return worker.scheduled(
        controllerWithCron(controller, INTERNAL_LIVE_CRON),
        liveRuntimeEnv(env),
        ctx
      );
    }

    return worker.scheduled(controller, env, ctx);
  }
};

export {
  LIVE_CRON,
  DAILY_PREMATCH_CRON,
  INTERNAL_LIVE_CRON,
  INTERNAL_PREMATCH_CRON,
  liveRuntimeEnv,
  prematchRuntimeEnv
};
