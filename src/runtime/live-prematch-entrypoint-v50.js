import worker from '../../worker.js';
import { handleShadowPickHistoryAdmin } from '../operations/shadow-pick-history-admin.js';
import { ceoKnowledgePicksConsoleResponse } from './ceo-knowledge-picks-console.js';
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
    const path=new URL(request.url).pathname;
    if(path==='/live/ceo-centre') return request.method==='GET'
      ? ceoKnowledgePicksConsoleResponse()
      : new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:{'content-type':'application/json; charset=utf-8'}});
    if(path==='/api/admin/picks/history') return handleShadowPickHistoryAdmin(request,env);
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