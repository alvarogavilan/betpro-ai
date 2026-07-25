import worker from '../../worker.js';
import { handleShadowPickHistoryAdmin } from '../operations/shadow-pick-history-admin.js';
import { handleCeoReadingDataAdmin } from '../operations/ceo-reading-data-admin.js';
import { runAutomaticShadowSettlement } from '../operations/automatic-shadow-settlement.js';
import { ceoKnowledgePicksConsoleResponse } from './ceo-knowledge-picks-console.js';
import { ceoKnowledgePicksClientResponse } from './ceo-knowledge-picks-client.js';
import {
  LIVE_CRON,
  PREMATCH_CRON,
  INTERNAL_LIVE_CRON,
  INTERNAL_PREMATCH_CRON,
  controllerWithCron,
  liveRuntimeEnv,
  prematchRuntimeEnv
} from './live-prematch-schedule-v50.js';

const CEO_DATA_PATHS=new Set(['/api/admin/bible/sections','/api/admin/library/shelves','/api/admin/stats/performance']);

export default {
  fetch(request, env, ctx) {
    const path=new URL(request.url).pathname;
    if(path==='/live/ceo-centre') return request.method==='GET'
      ? ceoKnowledgePicksConsoleResponse()
      : new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:{'content-type':'application/json; charset=utf-8'}});
    if(path==='/assets/ceo-house.js') return request.method==='GET'
      ? ceoKnowledgePicksClientResponse()
      : new Response('',{status:405});
    if(path==='/api/admin/picks/history') return handleShadowPickHistoryAdmin(request,env);
    if(CEO_DATA_PATHS.has(path)) return handleCeoReadingDataAdmin(request,env);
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
      return Promise.allSettled([
        worker.scheduled(
          controllerWithCron(controller, INTERNAL_LIVE_CRON),
          liveRuntimeEnv(env),
          ctx
        ),
        runAutomaticShadowSettlement(env)
      ]);
    }

    return Promise.allSettled([
      worker.scheduled(controller, env, ctx),
      runAutomaticShadowSettlement(env)
    ]);
  }
};
