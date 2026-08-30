import runtime from './live-prematch-entrypoint-v50.js';
import { LIVE_CRON } from './live-prematch-schedule-v50.js';
import { runPrivateWarehouseBackfillStep } from '../intelligence/private-football-warehouse-backfill.js';

function enabled(env={}){
  return String(env.BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED||'').trim().toLowerCase()==='true';
}

function scheduledTime(controller={}){
  const value=Number(controller?.scheduledTime);
  return Number.isFinite(value)?value:Date.now();
}

export default {
  fetch(request,env,ctx){
    return runtime.fetch(request,env,ctx);
  },

  scheduled(controller,env,ctx){
    const cycle=runtime.scheduled(controller,env,ctx);
    if(controller?.cron===LIVE_CRON&&enabled(env)&&ctx?.waitUntil){
      const warehouseWork=Promise.resolve(cycle)
        .then(()=>runPrivateWarehouseBackfillStep(env,{nowMs:scheduledTime(controller)}))
        .catch(()=>undefined);
      ctx.waitUntil(warehouseWork);
    }
    return cycle;
  }
};

export{enabled,scheduledTime};
