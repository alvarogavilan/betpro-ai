// Enterprise Phase 5 — safe Worker shell modularization.
// This module owns only the Cloudflare Worker adapter/routing boundary.
// Legacy Core and product handlers are injected unchanged from worker.js.

import { handleHistoricalBackfillAdmin } from '../operations/historical-backfill-admin.js';
import { handleInternalPickAdmin } from '../operations/internal-pick-admin.js';
import { handleOddsApiIoVerifyAdmin } from '../operations/odds-api-io-verify-admin.js';
import { handleOddsApiIoBookmakerSelectionAdmin } from '../operations/odds-api-io-bookmaker-selection-admin.js';
import { handleLiveRadarAdmin } from '../operations/live-radar-admin.js';
import { handleVerifiedLiveRadarAdmin } from '../operations/live-radar-verified-admin.js';
import { handleShadowPickLedgerAdmin } from '../operations/shadow-pick-ledger-admin.js';
import { handleHumanReviewDecisionAdmin } from '../operations/human-review-decision-admin.js';
import { handleShadowSettlementAdmin } from '../operations/shadow-settlement-admin.js';
import { handleApprovedPickDeliveryAdmin } from '../operations/approved-pick-delivery-admin.js';
import { handleLiveAutoDeliveryAdmin } from '../operations/live-auto-delivery-admin.js';
import { handleCombinationPickAdmin } from '../operations/combination-pick-admin.js';
import { handleCombinationReviewAdmin } from '../operations/combination-review-admin.js';
import { handlePrivateTelegramPickAdmin } from '../operations/private-telegram-pick-admin.js';
import { handleTelegramReviewWebhook } from '../operations/telegram-review-webhook.js';
import { handlePrivateTelegramReadinessAdmin } from '../operations/private-telegram-readiness-admin.js';
import { handleXMarketingAdmin, handleXMarketingPublicStatus, runScheduledXMarketing } from '../operations/x-marketing-admin.js';
import { handleKnowledgeExplorerAdmin } from '../explorer/knowledge-explorer-admin.js';
import { handleInteractiveBibleAdmin } from '../intelligence/interactive-bible-admin.js';
import cronScheduler from '../orchestration/cron-scheduler.js';
import { readinessConsoleResponse } from './readiness-console.js';
import { oddsApiIoVerifyConsoleResponse } from './odds-api-io-verify-console.js';
import { liveRadarConsoleResponse } from './live-radar-console.js';
import { interactiveBibleConsoleResponse } from './interactive-bible-console.js';
import { pickApprovalConsoleResponse } from './pick-approval-console.js';

const PUBLIC_JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function publicJson(body,status=200){return new Response(JSON.stringify(body),{status,headers:PUBLIC_JSON_HEADERS});}
function enabledFlag(value) { return value === true || String(value || '').toLowerCase() === 'true'; }
function explicitConfirmation(value) { return value === true || value === 1 || String(value ?? '').trim().toLowerCase() === 'true'; }
function numeric(value,fallback){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:fallback; }
function normalizedField(body, expectedName) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const expected = String(expectedName).replace(/[^a-z0-9]/gi, '').toLowerCase();
  for (const [key, value] of Object.entries(body)) if (String(key).replace(/[^a-z0-9]/gi, '').toLowerCase() === expected) return value;
  return undefined;
}
async function requestBody(request){ let body={}; try{body=await request.clone().json();}catch{} return body&&typeof body==='object'&&!Array.isArray(body)?body:{}; }
async function normalizeReadinessRequest(request) {
  if (request.method !== 'POST') return request;
  const body=await requestBody(request);
  const confirmRemote = explicitConfirmation(normalizedField(body, 'confirmRemote')) || explicitConfirmation(request.headers.get('x-confirm-remote'));
  const headers = new Headers(request.headers); headers.set('content-type', 'application/json');
  return new Request(request.url, { method:request.method, headers, body:JSON.stringify({ ...body, confirmRemote }) });
}
export async function readinessPipelineEnvironment(request,env={}){
  if(request.method!=='POST')return env;
  const body=await requestBody(request);
  const remote=body.source==='remote'||body.remote===true||Boolean(body.provider);
  const confirmed=explicitConfirmation(body.confirmRemote);
  const recovery=explicitConfirmation(body.recoveryProbe);
  const requestedUnits=Math.floor(numeric(body.recoveryProbeUnits,1));
  if(!remote||!confirmed||!recovery||requestedUnits<2)return env;
  const configured=numeric(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET,numeric(env.BETPRO_PROVIDER_DAILY_BUDGET,50));
  const base=Math.max(0,Math.floor(configured));
  return {
    ...env,
    BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET:String(base+1),
    BETPRO_PROVIDER_PIPELINE_QUOTE_UNIT:'1',
    BETPRO_PROVIDER_PIPELINE_QUOTE_BASE_BUDGET:String(base)
  };
}

export function createBetProWorker({legacyWorker,newWorker,normalizeRuntimeEnv,scheduledMarketingBrief,scheduledOperationalLaunch,scheduledFeedOrchestrator}) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url), p = url.pathname;
      if (p === '/api/telegram/pick-review-webhook') return handleTelegramReviewWebhook(request, env);
      if (p.startsWith('/api/admin/history/')) return handleHistoricalBackfillAdmin(request, env);
      if (p === '/api/admin/picks/shadow-ledger') return handleShadowPickLedgerAdmin(request, env);
      if (p === '/api/admin/picks/review/readiness') return handlePrivateTelegramReadinessAdmin(request, env);
      if (p === '/api/admin/picks/review/decision') return handleHumanReviewDecisionAdmin(request, env);
      if (p === '/api/admin/picks/deliver') return handleApprovedPickDeliveryAdmin(request, env);
      if (p === '/api/admin/picks/live-auto-deliver') return handleLiveAutoDeliveryAdmin(request, env);
      if (p === '/api/admin/picks/combinations') return handleCombinationPickAdmin(request, env);
      if (p === '/api/admin/picks/combinations/review') return handleCombinationReviewAdmin(request, env);
      if (p === '/api/admin/picks/settlement') return handleShadowSettlementAdmin(request, env);
      if (['/api/admin/picks/review/latest','/api/admin/picks/review/preview','/api/admin/picks/review/request','/api/admin/picks/review-and-send','/api/admin/picks/review/reject','/api/admin/picks/settle'].includes(p)) return handlePrivateTelegramPickAdmin(request, env);
      if (p.startsWith('/api/admin/picks/')) return handleInternalPickAdmin(request, env);
      if (p === '/api/marketing/x/status') return handleXMarketingPublicStatus(request, env);
      if (p === '/api/operations/pick-status') return request.method==='GET'?publicJson(await cronScheduler.schedulerPublicStatus(env)):publicJson({ok:false,error:'method_not_allowed'},405);
      if (p.startsWith('/api/admin/marketing/x/')) return handleXMarketingAdmin(request, env);
      if (p === '/api/admin/explorer/knowledge') return handleKnowledgeExplorerAdmin(request, env);
      if (p === '/api/admin/bible/query') return handleInteractiveBibleAdmin(request, env);
      if (p === '/api/admin/providers/odds-api-io/verify') return handleOddsApiIoVerifyAdmin(request, env);
      if (p === '/api/admin/providers/odds-api-io/select-peer') return handleOddsApiIoBookmakerSelectionAdmin(request, env);
      if (p === '/api/admin/live/radar/scan') return handleLiveRadarAdmin(request, env);
      if (p === '/api/admin/live/radar/verified-scan') return handleVerifiedLiveRadarAdmin(request, env);
      if (p === '/api/operations/readiness/run') {
        const normalized=await normalizeReadinessRequest(request);
        return newWorker.fetch(normalized,await readinessPipelineEnvironment(normalized,env),ctx);
      }
      if (p === '/live/pick-approval-console') return request.method==='GET'?pickApprovalConsoleResponse():new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:{'content-type':'application/json; charset=utf-8'}});
      if (p === '/live/readiness-console') return request.method==='GET'?readinessConsoleResponse():new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:{'content-type':'application/json; charset=utf-8'}});
      if (p === '/live/bet365-verify-console') return request.method==='GET'?oddsApiIoVerifyConsoleResponse():new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:{'content-type':'application/json; charset=utf-8'}});
      if (p === '/live/radar-console') return request.method==='GET'?liveRadarConsoleResponse():new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:{'content-type':'application/json; charset=utf-8'}});
      if (p === '/live/bible-console') return request.method==='GET'?interactiveBibleConsoleResponse():new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:{'content-type':'application/json; charset=utf-8'}});
      if (p === '/live/readiness') {
        if (request.method !== 'GET') return new Response(JSON.stringify({ok:false,error:'method_not_allowed'}),{status:405,headers:{'content-type':'application/json; charset=utf-8'}});
        const token=url.searchParams.get('token')||url.searchParams.get('admin_token')||url.searchParams.get('adminToken')||'';
        const target=new URL(request.url); target.pathname='/api/operations/readiness/run'; target.search='';
        const headers=new Headers(request.headers); if(token)headers.set('x-admin-token',token); headers.set('content-type','application/json');
        const normalized=new Request(target.toString(),{method:'POST',headers,body:JSON.stringify({source:url.searchParams.get('source')||(enabledFlag(url.searchParams.get('confirmRemote'))?'remote':'fixture'),provider:url.searchParams.get('provider')||undefined,confirmRemote:enabledFlag(url.searchParams.get('confirmRemote')),dryRun:true,publish:false,autopublish:false,telegramSend:false,xPublish:false})});
        return newWorker.fetch(normalized,await readinessPipelineEnvironment(normalized,env),ctx);
      }
      if (p.startsWith('/live/')) return legacyWorker.fetch(request, env, ctx);
      if (p.startsWith('/api/live/') && !['/api/live/client-config','/api/live/bridge/status'].includes(p)) { const mapped=new URL(request.url); mapped.pathname=p.replace(/^\/api/,''); return legacyWorker.fetch(new Request(mapped.toString(),request),env,ctx); }
      return newWorker.fetch(request, env, ctx);
    },
    async scheduled(controller, env, ctx) {
      normalizeRuntimeEnv(env); const jobs=[];
      if (enabledFlag(env.BETPRO_LEGACY_CRON_ENABLED) && typeof legacyWorker.scheduled === 'function') jobs.push(Promise.resolve(legacyWorker.scheduled(controller, env, ctx)));
      if (enabledFlag(env.BETPRO_MARKETING_CRON_ENABLED)) jobs.push(scheduledMarketingBrief(env));
      if (enabledFlag(env.BETPRO_OPERATIONAL_CRON_ENABLED)) jobs.push(scheduledOperationalLaunch(env));
      if (enabledFlag(env.BETPRO_X_MARKETING_QUEUE_ENABLED)) jobs.push(runScheduledXMarketing(env));
      if (typeof scheduledFeedOrchestrator === 'function') jobs.push(scheduledFeedOrchestrator({ env, controller }));
      return Promise.allSettled(jobs);
    }
  };
}