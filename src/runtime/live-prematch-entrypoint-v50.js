import worker from '../../worker.js';
import { handleShadowPickHistoryAdmin } from '../operations/shadow-pick-history-admin.js';
import { handleCeoReadingDataAdmin } from '../operations/ceo-reading-data-admin.js';
import { handleFirstPickAuditAdmin, handleFirstPickAuditPublic } from '../operations/first-pick-audit-admin.js';
import { handleCeoHq } from '../operations/ceo-hq-dashboard.js';
import { handleXPublicFailureStatus } from '../operations/x-public-failure-status.js';
import { runAutomaticShadowSettlement } from '../operations/automatic-shadow-settlement.js';
import { buildPickStatusObservability } from '../operations/pick-status-observability.js';
import { followUpCachedPrematchReview } from '../operations/cached-prematch-review-followup.js';
import { handlePrivateTelegramBootstrap, capturePrivateTelegramBootstrapUpdate, withPrivateReviewTelegramEnv } from '../operations/private-telegram-bootstrap.js';
import { runBet365FreshnessSentinel, markBet365FreshnessTriggered } from '../operations/bet365-freshness-sentinel.js';
import { scheduleFollowerGrowthPost } from '../marketing/x-growth-engine-v2.js';
import { ceoKnowledgePicksClientResponse } from './ceo-knowledge-picks-client.js';
import { ceoHouseServerResponse } from './ceo-house-server.js';
import { privateFootballDataVaultResponse } from './private-football-data-vault.js';
import { governedScanConsoleResponse } from './governed-scan-console.js';
import { publicProductionAuditResponse } from './public-production-audit.js';
import { prematchCatalogRetentionEnv } from './bet365-live-catalog-retention-v83.js';
import { isManualLivePublishCallback } from './live-candidate-manual-publish.js';
import { handleManualLivePublishCallbackWithShadowBridge } from './live-candidate-manual-publish-shadow-bridge.js';
import {
  LIVE_CRON,
  PREMATCH_CRON,
  SETTLEMENT_CRON,
  INTERNAL_LIVE_CRON,
  controllerWithCron,
  liveOnlyIsolationEnabled,
  liveRuntimeEnv,
  prematchRuntimeEnv
} from './live-prematch-schedule-v50.js';

const CEO_DATA_PATHS=new Set(['/api/admin/bible/sections','/api/admin/library/shelves','/api/admin/stats/performance']);
const CEO_HQ_PATHS=new Set(['/ceo','/ceo-hq']);
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
// 2026-09-05 (owner directive): the dedicated hourly PREMATCH cron ('7 * * * *') had been
// unreachable in production for days (see wrangler.toml's [triggers] comment) with no persisted
// signal anywhere to reveal that. This is a plain heartbeat/debug record -- same pattern as
// worker.js's own 'cronHeartbeat'/'lastSeedDebug' keys -- written unconditionally the moment this
// dedicated tick actually fires, so a human can confirm from KV alone (no candidate details, no
// new pick-generation logic) that Cloudflare is really invoking it again, independent of whatever
// the shared LIVE-cron-driven scheduler state (cron-scheduler.js STATE_KEY) says.
const PREMATCH_CRON_TELEMETRY_KEY='betpro:prematch:cron-execution:v1';
const PREMATCH_CRON_TELEMETRY_TTL_SECONDS=60*60*24*7;
function prematchTelemetryStore(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
async function writePrematchCronTelemetry(env,record){
  const store=prematchTelemetryStore(env);
  if(!store?.put)return false;
  try{await store.put(PREMATCH_CRON_TELEMETRY_KEY,JSON.stringify(record),{expirationTtl:PREMATCH_CRON_TELEMETRY_TTL_SECONDS});return true;}catch{return false;}
}

async function runManualGovernedScan(token,request,env,ctx){
  const target=new URL(request.url);target.pathname='/api/admin/picks/scan-now';target.search='';
  const response=await worker.fetch(new Request(target.toString(),{method:'POST',headers:{'content-type':'application/json','x-admin-token':token},body:JSON.stringify({confirmRemote:true,dryRun:true,publish:false,telegramSend:false,xPublish:false})}),env,ctx);
  let body={};try{body=await response.json();}catch{body={ok:false,error:'invalid_scan_response',status:response.status};}return body;
}
async function pickStatusWithObservability(request,env,ctx){const response=await worker.fetch(request,env,ctx);let body=null;try{body=await response.clone().json();}catch{return response;}if(!body||typeof body!=='object'||Array.isArray(body))return response;return new Response(JSON.stringify({...body,observability:buildPickStatusObservability(body,env)}),{status:response.status,headers:JSON_HEADERS});}
async function readJsonResponse(response,{source='unknown',critical=false}={}){let body=null;try{body=await response.json();}catch{return critical?{error:`${source}_invalid_json`,sourceStatus:response.status,source}:{sourceError:`${source}_invalid_json`,sourceStatus:response.status,source};}if(!body||typeof body!=='object'||Array.isArray(body))return critical?{error:`${source}_invalid_payload`,sourceStatus:response.status,source}:{sourceError:`${source}_invalid_payload`,sourceStatus:response.status,source};if(!response.ok){const detail=String(body.error||body.message||`${source}_http_${response.status}`);return critical?{...body,error:detail,sourceStatus:response.status,source}:{...body,sourceError:detail,sourceStatus:response.status,source};}return body;}
async function ceoHqResponse(request,env,ctx){const readPickStatus=async()=>{const target=new URL(request.url);target.pathname='/api/operations/pick-status';target.search='';const response=await pickStatusWithObservability(new Request(target.toString(),{method:'GET',headers:request.headers}),env,ctx);return readJsonResponse(response,{source:'pick_status',critical:true});};const readXStatus=async()=>{const target=new URL(request.url);target.pathname='/api/marketing/x/status';target.search='';const response=await worker.fetch(new Request(target.toString(),{method:'GET',headers:request.headers}),env,ctx);return readJsonResponse(response,{source:'x_status'});};return handleCeoHq(request,env,{readPickStatus,readXStatus,readCosts:async()=>({proposedMonthlyEur:0})});}
async function telegramReviewWebhookResponse(request,env,ctx){
  let payload=null;try{payload=await request.clone().json();}catch{}
  const hydrated=await withPrivateReviewTelegramEnv(env);
  if(isManualLivePublishCallback(payload))return handleManualLivePublishCallbackWithShadowBridge(request,hydrated);
  const captured=await capturePrivateTelegramBootstrapUpdate(request,env);
  return captured||worker.fetch(request,hydrated,ctx);
}

export async function runLiveScheduledCycle({controller,env,ctx,scheduledWorker=null,followUp=null,settle=null,sentinel=null,markSentinel=null}={}){
  const workerRunner=scheduledWorker||((nextController,nextEnv,nextCtx)=>worker.scheduled(nextController,nextEnv,nextCtx));
  const followUpRunner=followUp||followUpCachedPrematchReview;
  const settlementRunner=settle||runAutomaticShadowSettlement;
  const sentinelRunner=sentinel||runBet365FreshnessSentinel;
  const marker=markSentinel||markBet365FreshnessTriggered;
  const scheduledTime=Number.isFinite(Number(controller?.scheduledTime))?Number(controller.scheduledTime):Date.now();
  const liveOnly=liveOnlyIsolationEnabled(env);
  let sentinelResult=liveOnly?{ok:true,skipped:true,reason:'PREMATCH_DISABLED_LIVE_ONLY',shouldTriggerPrematch:false}:{ok:true,skipped:true,reason:'SENTINEL_NOT_RUN',shouldTriggerPrematch:false};
  if(!liveOnly){try{sentinelResult=await sentinelRunner(env,fetch,scheduledTime);}catch(error){sentinelResult={ok:false,error:String(error?.message||error),shouldTriggerPrematch:false};}}
  const promoteToPrematch=!liveOnly&&sentinelResult?.shouldTriggerPrematch===true;
  const hydratedEnv=await withPrivateReviewTelegramEnv(env);
  const liveController=controllerWithCron(controller,INTERNAL_LIVE_CRON);
  const liveEnv=liveRuntimeEnv(hydratedEnv);
  const liveResult=await Promise.allSettled([workerRunner(liveController,liveEnv,ctx)]);
  if(promoteToPrematch){const prematchController=controllerWithCron(controller,PREMATCH_CRON);const prematchEnv=prematchCatalogRetentionEnv(prematchRuntimeEnv(hydratedEnv),scheduledTime);const prematchResult=await Promise.allSettled([workerRunner(prematchController,prematchEnv,ctx)]);if(prematchResult[0]?.status==='fulfilled'&&sentinelResult?.signature)await Promise.resolve(marker(env,sentinelResult.signature,scheduledTime)).catch(()=>false);}
  const postLive=await Promise.allSettled([followUpRunner(hydratedEnv),settlementRunner(env)]);
  return [liveResult[0],postLive[0],postLive[1]];
}
export async function runPrematchScheduledCycle({controller,env,ctx,scheduledWorker=null,followUp=null,settle=null}={}){
  const scheduledTime=Number.isFinite(Number(controller?.scheduledTime))?Number(controller.scheduledTime):Date.now();
  const firedAt=new Date(scheduledTime).toISOString();
  if(liveOnlyIsolationEnabled(env)){
    await writePrematchCronTelemetry(env,{cron:controller?.cron||PREMATCH_CRON,firedAt,skipped:true,reason:'PREMATCH_DISABLED_LIVE_ONLY'});
    const skipped=()=>({status:'fulfilled',value:{ok:true,skipped:true,reason:'PREMATCH_DISABLED_LIVE_ONLY'}});return[skipped(),skipped(),skipped()];
  }
  await writePrematchCronTelemetry(env,{cron:controller?.cron||PREMATCH_CRON,firedAt,skipped:false,stage:'started'});
  const workerRunner=scheduledWorker||((nextController,nextEnv,nextCtx)=>worker.scheduled(nextController,nextEnv,nextCtx));const followUpRunner=followUp||followUpCachedPrematchReview;const settlementRunner=settle||runAutomaticShadowSettlement;const hydratedEnv=await withPrivateReviewTelegramEnv(env);const runtimeEnv=prematchCatalogRetentionEnv(prematchRuntimeEnv(hydratedEnv),scheduledTime);const initial=await Promise.allSettled([workerRunner(controller,runtimeEnv,ctx),settlementRunner(env)]);const followUpResult=await Promise.allSettled([followUpRunner(hydratedEnv)]);
  await writePrematchCronTelemetry(env,{cron:controller?.cron||PREMATCH_CRON,firedAt,completedAt:new Date().toISOString(),skipped:false,stage:'completed',scanOk:initial[0]?.status==='fulfilled',settlementOk:initial[1]?.status==='fulfilled',followUpOk:followUpResult[0]?.status==='fulfilled'});
  return[initial[0],followUpResult[0],initial[1]];
}
async function runDefaultScheduledCycle(controller,env,ctx){const now=new Date(Number.isFinite(Number(controller?.scheduledTime))?Number(controller.scheduledTime):Date.now()).toISOString();const growth=await Promise.resolve(scheduleFollowerGrowthPost(env,{now})).catch(error=>({ok:false,error:String(error?.message||error)}));const remaining=await Promise.allSettled([worker.scheduled(controller,env,ctx),runAutomaticShadowSettlement(env)]);return[{status:growth?.ok===false?'rejected':'fulfilled',value:growth},...remaining];}

export default {
  fetch(request, env, ctx) {
    const path=new URL(request.url).pathname;
    if(path==='/api/admin/telegram/private/bootstrap') return handlePrivateTelegramBootstrap(request,env);
    if(path==='/api/telegram/pick-review-webhook'&&request.method==='POST') return telegramReviewWebhookResponse(request,env,ctx);
    if(path.startsWith('/api/admin/picks/review/')||path==='/api/admin/picks/scan-now') return withPrivateReviewTelegramEnv(env).then(nextEnv=>worker.fetch(request,nextEnv,ctx));
    if(CEO_HQ_PATHS.has(path)) return ceoHqResponse(request,env,ctx);
    if(path==='/live/ceo-centre') return ceoHouseServerResponse(request,env);
    if(path==='/live/data-vault') return privateFootballDataVaultResponse(request,env);
    if(path==='/live/production-audit') return publicProductionAuditResponse(env);
    if(path==='/live/picks-scan-now') return governedScanConsoleResponse(request,env,(token)=>runManualGovernedScan(token,request,env,ctx));
    if(path==='/assets/ceo-house.js') return request.method==='GET'?ceoKnowledgePicksClientResponse():new Response('',{status:405});
    if(path==='/api/operations/first-pick-audit-summary') return handleFirstPickAuditPublic(request,env);
    if(path==='/api/operations/pick-status') return pickStatusWithObservability(request,env,ctx);
    if(path==='/api/marketing/x/failure-status') return handleXPublicFailureStatus(request,env);
    if(path==='/api/admin/picks/history') return handleShadowPickHistoryAdmin(request,env);
    if(path==='/api/admin/picks/first-pick-audit') return handleFirstPickAuditAdmin(request,env);
    if(CEO_DATA_PATHS.has(path)) return handleCeoReadingDataAdmin(request,env);
    return worker.fetch(request, env, ctx);
  },
  scheduled(controller, env, ctx) {
    if(controller?.cron===PREMATCH_CRON)return runPrematchScheduledCycle({controller,env,ctx});
    if(controller?.cron===LIVE_CRON)return runLiveScheduledCycle({controller,env,ctx});
    if(controller?.cron===SETTLEMENT_CRON)return runAutomaticShadowSettlement(env);
    return runDefaultScheduledCycle(controller,env,ctx);
  }
};

export{telegramReviewWebhookResponse,PREMATCH_CRON_TELEMETRY_KEY};
