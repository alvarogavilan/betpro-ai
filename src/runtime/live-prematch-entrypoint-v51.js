import runtime from './live-prematch-entrypoint-v50.js';
import { LIVE_CRON } from './live-prematch-schedule-v50.js';
import { runPrivateWarehouseBackfillStep } from '../intelligence/private-football-warehouse-backfill.js';
import { archiveFirstHalfLiveStats } from '../intelligence/live-first-half-stat-archive.js';
import { labelPendingFirstHalfOutcomes } from '../intelligence/live-first-half-outcome-labeling.js';
import { calibrateVerifiedLiveSnapshotWithHistory } from '../intelligence/live-history-snapshot-calibration.js';
import { sendCeoLiveCandidateGatedPreview } from '../operations/ceo-live-candidate-gated-preview-v3.js';
import { withPrivateReviewTelegramEnv } from '../operations/private-telegram-bootstrap.js';
import { verifyPublicTelegramReadiness } from '../operations/public-telegram-readiness.js';
import { liveCandidatePreviewPageResponse } from './live-candidate-preview-page.js';
import { sendPrivateLiveNearMissTelegramOnce } from './live-candidate-private-telegram-once.js';

const LEGACY_PERFORMANCE_PATHS=new Set(['/live/test-free-teaser','/live/test-weekly-chart','/live/test-pinned-chart']);
function enabled(env={}){return String(env.BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED||'').trim().toLowerCase()==='true';}
function scheduledTime(controller={}){const value=Number(controller?.scheduledTime);return Number.isFinite(value)?value:Date.now();}
function legacyPerformanceBlockedResponse(){return new Response(JSON.stringify({ok:false,blocked:true,reason:'LEGACY_FORECASTLOG_PERFORMANCE_DISABLED',message:'Las estadísticas públicas solo pueden proceder de picks realmente aprobados, publicados y liquidados.'}),{status:410,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});}
function scheduleWarehouseAfterLive({cycle,controller,env,ctx,backfill=runPrivateWarehouseBackfillStep}={}){
  if(controller?.cron!==LIVE_CRON||!enabled(env)||!ctx?.waitUntil)return false;
  const warehouseWork=Promise.resolve(cycle).then(()=>backfill(env,{nowMs:scheduledTime(controller)})).catch(()=>undefined);
  ctx.waitUntil(warehouseWork);return true;
}
// Labels any first-half fixtures whose real outcome (a genuine half-time score, or a genuine
// postponement/abandonment) has since become resolvable from already-ingested warehouse data --
// chained after archiving on the SAME cron tick (never a second, duplicate archive call). Zero new
// API calls -- see live-first-half-outcome-labeling.js.
function scheduleFirstHalfArchiveAfterLive({cycle,controller,env,ctx,archive=archiveFirstHalfLiveStats,label=labelPendingFirstHalfOutcomes}={}){
  if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;
  const nowMs=scheduledTime(controller);
  const work=Promise.resolve(cycle).then(()=>archive(env,{nowMs})).then(()=>label(env,{nowMs})).catch(()=>undefined);
  ctx.waitUntil(work);return true;
}
// Retained as an importable helper for regression compatibility only. The old gated CEO preview
// is deliberately NOT scheduled anymore: the canonical private LIVE dossier below owns CEO review
// so Telegram can never receive two competing formats for the same opportunity.
function scheduleCeoCandidateAfterLive({cycle,controller,env,ctx,notify=sendCeoLiveCandidateGatedPreview}={}){
  if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;
  const notification=Promise.resolve(cycle).then(()=>withPrivateReviewTelegramEnv(env)).then(privateEnv=>notify(privateEnv,{nowMs:scheduledTime(controller)})).catch(()=>undefined);
  ctx.waitUntil(notification);return true;
}
function schedulePrivateNearMissAfterLive({cycle,controller,env,ctx,notify=sendPrivateLiveNearMissTelegramOnce,calibrate=calibrateVerifiedLiveSnapshotWithHistory}={}){
  if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;
  const nowMs=scheduledTime(controller);
  const notification=Promise.resolve(cycle)
    .then(()=>calibrate(env,{nowMs}))
    .then(()=>withPrivateReviewTelegramEnv(env))
    .then(privateEnv=>notify(privateEnv,{nowMs}))
    .catch(()=>undefined);
  ctx.waitUntil(notification);return true;
}
function schedulePublicTelegramReadinessAfterLive({cycle,controller,env,ctx,verify=verifyPublicTelegramReadiness}={}){
  if(controller?.cron!==LIVE_CRON||!ctx?.waitUntil)return false;
  const work=Promise.resolve(cycle).then(()=>withPrivateReviewTelegramEnv(env)).then(privateEnv=>verify(privateEnv,{nowMs:scheduledTime(controller)})).catch(()=>undefined);
  ctx.waitUntil(work);return true;
}

export default {
  fetch(request,env,ctx){
    const path=new URL(request.url).pathname;
    if(path==='/live/candidate-preview')return liveCandidatePreviewPageResponse(request,env);
    if(LEGACY_PERFORMANCE_PATHS.has(path))return legacyPerformanceBlockedResponse();
    return runtime.fetch(request,env,ctx);
  },
  scheduled(controller,env,ctx){
    const cycle=runtime.scheduled(controller,env,ctx);
    scheduleFirstHalfArchiveAfterLive({cycle,controller,env,ctx});
    schedulePrivateNearMissAfterLive({cycle,controller,env,ctx});
    schedulePublicTelegramReadinessAfterLive({cycle,controller,env,ctx});
    scheduleWarehouseAfterLive({cycle,controller,env,ctx});
    return cycle;
  }
};

export{LEGACY_PERFORMANCE_PATHS,enabled,scheduledTime,legacyPerformanceBlockedResponse,scheduleWarehouseAfterLive,scheduleFirstHalfArchiveAfterLive,schedulePrivateNearMissAfterLive,schedulePublicTelegramReadinessAfterLive,scheduleCeoCandidateAfterLive,labelPendingFirstHalfOutcomes};