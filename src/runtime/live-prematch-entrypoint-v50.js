import worker from '../../worker.js';
import {
  LIVE_CRON,
  PREMATCH_CRON,
  INTERNAL_LIVE_CRON,
  INTERNAL_PREMATCH_CRON,
  controllerWithCron,
  liveRuntimeEnv,
  prematchRuntimeEnv
} from './live-prematch-schedule-v50.js';

export default {
  fetch(request, env, ctx) {
    return worker.fetch(request, env, ctx);
  },

  scheduled(controller, env, ctx) {
    if (controller?.cron === PREMATCH_CRON) {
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
