// Enterprise Phase 5 — safe Worker shell modularization.
// This module owns only the Cloudflare Worker adapter/routing boundary.
// Legacy Core and product handlers are injected unchanged from worker.js.

import { handleHistoricalBackfillAdmin } from '../operations/historical-backfill-admin.js';
import { handleFootballBlindBacktestAdmin } from '../operations/football-blind-backtest-admin.js';
import { handleInternalPickAdmin } from '../operations/internal-pick-admin.js';
import { handleOddsApiIoVerifyAdmin } from '../operations/odds-api-io-verify-admin.js';
import { handleOddsApiIoBookmakerSelectionAdmin } from '../operations/odds-api-io-bookmaker-selection-admin.js';
import { handleLiveRadarAdmin } from '../operations/live-radar-admin.js';
import { handleVerifiedLiveRadarAdmin } from '../operations/live-radar-verified-admin.js';
import { handleShadowPickLedgerAdmin } from '../operations/shadow-pick-ledger-admin.js';
import { handleShadowPickHistoryAdmin } from '../operations/shadow-pick-history-admin.js';
import { handleFootballBacktestEnsembleAdmin } from '../operations/football-backtest-ensemble-admin.js';
import { handleDuplicatePendingPickCleanup } from '../operations/duplicate-pending-pick-cleanup.js';
import { handleHumanReviewDecisionAdmin } from '../operations/human-review-decision-admin.js';
import { handleShadowSettlementAdmin } from '../operations/shadow-settlement-admin.js';
import { handleApprovedPickDeliveryAdmin } from '../operations/approved-pick-delivery-admin.js';
import { handleLiveAutoDeliveryAdmin } from '../operations/live-auto-delivery-admin.js';
import { handleCombinationPickAdmin } from '../operations/combination-pick-admin.js';
import { handleCombinationReviewAdmin } from '../operations/combination-review-admin.js';
import { handlePrivateTelegramPickAdmin, handleTelegramWebhookDiagnosticsAdmin } from '../operations/private-telegram-pick-admin.js';
import { handleTelegramReviewWebhook } from '../operations/telegram-review-webhook.js';
import { handlePrivateTelegramReadinessAdmin, handlePrivateReviewTelegramTestAdmin } from '../operations/private-telegram-readiness-admin.js';
import { handlePrematchAuditOnlyScan, handleApiFootballMinimalDiagnostic, handleApiFootballLiveOddsDiagnostic, handleOddsApiIoAccountDiagnostic, handleOddsApiIoSportsCatalogDiagnostic, handleTheOddsApiMinimalDiagnostic, handlePrematchStageProgressDiagnostic } from '../operations/prematch-audit-only-admin.js';
import { handleXMarketingAdmin, handleXMarketingPublicStatus, runScheduledXMarketing } from '../operations/x-marketing-admin.js';
import { reportPickLaneOperationalCycle, readPickLaneOperationalStatus } from '../operations/pick-lane-operational-status.js';
import pickReviewHandoff from '../orchestration/pick-review-handoff.js';
import * as governedPickReviewCycle from '../orchestration/governed-pick-review-cycle.js';
import cronScheduler from '../orchestration/cron-scheduler.js';
import { handleKnowledgeExplorerAdmin } from '../explorer/knowledge-explorer-admin.js';
import { handleInteractiveBibleAdmin } from '../intelligence/interactive-bible-admin.js';
import { readinessConsoleResponse } from './readiness-console.js';
import { oddsApiIoVerifyConsoleResponse } from './odds-api-io-verify-console.js';
import { liveRadarConsoleResponse } from './live-radar-console.js';
import { interactiveBibleConsoleResponse } from './interactive-bible-console.js';
import { pickApprovalConsoleResponse } from './pick-approval-console.js';
import readinessService from '../operations/readiness-service.js';

const { apiFootballQuotaStatus } = readinessService;

const PRIVATE_REVIEW_STATUS_KEY='scheduler:private-review:last:v1';
const FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY='scheduler:private-review:first-verified:v1';
const FEED_RESULT_CACHE_KEY='feed:ingestion:last-preview:v1';
const FORCE_GOVERNED_SCAN_ENV='BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION';
const FORCE_GOVERNED_SCAN_KEY_PREFIX='scheduler:governed-force-once:';
const MANUAL_GOVERNED_SCAN_VERSION='betpro-manual-governed-scan-v1';
const DEFAULT_PRIVATE_REVIEW_MAX_PER_CYCLE=10;
const MAX_PRIVATE_REVIEW_MAX_PER_CYCLE=25;
const PUBLIC_JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function publicJson(body,status=200){return new Response(JSON.stringify(body),{status,headers:PUBLIC_JSON_HEADERS});}
function enabledFlag(value) { return value === true || String(value || '').toLowerCase() === 'true'; }
function explicitConfirmation(value) { return value === true || value === 1 || String(value ?? '').trim().toLowerCase() === 'true'; }
function numeric(value,fallback){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:fallback; }
function clean(value){return String(value??'').trim();}
function normalizedField(body, expectedName) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const expected = String(expectedName).replace(/[^a-z0-9]/gi, '').toLowerCase();
  for (const [key, value] of Object.entries(body)) if (String(key).replace(/[^a-z0-9]/gi, '').toLowerCase() === expected) return value;
  return undefined;
}
async function requestBody(request){ let body={}; try{body=await request.clone().json();}catch{} return body&&typeof body==='object'&&!Array.isArray(body)?body:{}; }
function adminTokenFrom(request){
  const bearer=clean(request?.headers?.get?.('authorization'));
  if(bearer.toLowerCase().startsWith('bearer '))return clean(bearer.slice(7));
  return clean(request?.headers?.get?.('x-admin-token'));
}
function sameText(left,right){
  const a=clean(left),b=clean(right);
  if(!a||!b||a.length!==b.length)return false;
  let mismatch=0;
  for(let index=0;index<a.length;index+=1)mismatch|=a.charCodeAt(index)^b.charCodeAt(index);
  return mismatch===0;
}
function adminAuthorized(request,env={}){return sameText(adminTokenFrom(request),env.BETPRO_ADMIN_TOKEN);}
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
  return { ...env, BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET:String(base+1), BETPRO_PROVIDER_PIPELINE_QUOTE_UNIT:'1', BETPRO_PROVIDER_PIPELINE_QUOTE_BASE_BUDGET:String(base) };
}
function redactedPrivateReviewStatus(result={}){
  return {at:new Date().toISOString(),attempted:result?.attempted===true,ok:result?.ok===true,stage:result?.stage||null,skipped:result?.skipped||null,persisted:result?.persisted===true,reviewRequested:result?.reviewRequested===true,notificationStatus:result?.notificationStatus||null,messageReceiptPresent:result?.messageId!==null&&result?.messageId!==undefined,chatReceiptPresent:result?.chatId!==null&&result?.chatId!==undefined,idempotent:result?.idempotent===true,duplicate:result?.duplicate===true,blockers:Array.isArray(result?.blockers)?result.blockers.slice(0,10):[],error:result?.error||null};
}
function hasVerifiedPrivateReceipt(status={}){return status?.reviewRequested===true&&status?.messageReceiptPresent===true&&status?.chatReceiptPresent===true;}
async function readJsonKey(store,key){if(!store?.get)return null;try{const raw=await store.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function persistPrivateReviewStatus(env,result){
  if(!env?.LIVE_KV?.put)return;
  const next=redactedPrivateReviewStatus(result);
  await env.LIVE_KV.put(PRIVATE_REVIEW_STATUS_KEY,JSON.stringify(next),{expirationTtl:60*60*24*30});
  if(!hasVerifiedPrivateReceipt(next))return;
  const firstVerified=await readJsonKey(env.LIVE_KV,FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY);
  if(firstVerified)return;
  await env.LIVE_KV.put(FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY,JSON.stringify({...next,firstVerifiedAt:next.at}),{expirationTtl:60*60*24*365});
}
async function readPrivateReviewStatus(env){return readJsonKey(env?.LIVE_KV,PRIVATE_REVIEW_STATUS_KEY);}
async function readFirstVerifiedPrivateReviewStatus(env){return readJsonKey(env?.LIVE_KV,FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY);}
// 2026-09-05 (owner directive): "solo veo en prematch resultados 1x2... revisa porque solo veo
// eso siempre como pronóstico." runFeedPickPipeline() (feed-pipeline.js) already computes, on every
// real remote cycle, a per-market-family survival table -- how many real opportunities were
// requested/normalized/reached exact 3-bookmaker-or-Bet365-only identity/passed the committee for
// EACH market family (match_winner, btts, double_chance, total_goals_over_2_5, etc.), and where the
// rest died. It was already persisted under FEED_RESULT_CACHE_KEY on every cycle, but never
// surfaced anywhere -- nobody could see WHY only match_winner ever survived without reading raw KV
// by hand. This exposes that same, already-computed, aggregate-only table (no odds, no team names,
// no candidate identity) so the real reason is visible next real cycle instead of guessed at.
function marketCoverageFromCachedFeed(cached){
  if(!cached||typeof cached!=='object')return null;
  return{
    fetchedAt:cached.fetchedAt||null,
    selectedProvider:cached.selectedProvider||null,
    eventsReceived:Number(cached.eventsReceived||0),
    families:Array.isArray(cached.marketFamilySurvival)?cached.marketFamilySurvival:[]
  };
}
// 2026-09-05 (owner directive): "necesitamos ver la descomposicion concreta de
// NON_POSITIVE_EXPECTED_VALUE -- probabilidades BetPro, break-even Bet365 y que familias de
// mercado lo sufren". marketCoverage above already exposes counts (how many candidates in each
// family reached/died at each stage), but never WHY a candidate that reached the final EV gate
// was rejected -- BetPro's own modeled probability vs. Bet365's break-even probability implied by
// its odds. orchestratePickPipeline already computes expectedValueDecomposition (aggregate-only,
// per family and per league, across every market family in the taxonomy -- not just match_winner)
// from data the sporting-probability-model already produces for every real candidate; this only
// surfaces that same already-computed aggregate, exactly like marketCoverage does.
function expectedValueDecompositionFromCachedFeed(cached){
  if(!cached||typeof cached!=='object'||!cached.expectedValueDecomposition)return null;
  const decomposition=cached.expectedValueDecomposition;
  return{
    fetchedAt:cached.fetchedAt||null,
    byFamily:Array.isArray(decomposition.byFamily)?decomposition.byFamily:[],
    byLeague:Array.isArray(decomposition.byLeague)?decomposition.byLeague:[]
  };
}
// 2026-09-05 (CTO P0): "Trace activeFootballSports -> selectedSportKeys/league names -> odds
// requests -> normalized candidates" -- required evidence for "why did the real cycle collapse to
// one league despite the merged under-covered-league priority". the-odds-api-active-football.js
// already computes, on every real remote cycle, exactly which sports were scanned/attempted/
// succeeded and why any were skipped (selectionMode, prioritizedSportKeys, selectedSportKeys,
// successfulSportKeys, eventRequestFailures, oddsRequestFailures) -- persisted inside
// result.attempts[].runtimeDiagnostics.discovery on every cycle, but never surfaced. Sport keys
// and error strings only (no odds, no team names, no candidate identity) -- same safety posture
// as marketCoverage/expectedValueDecomposition above.
function leagueDiscoveryFromCachedFeed(cached){
  if(!cached||typeof cached!=='object'||!Array.isArray(cached.attempts))return null;
  const attempt=cached.attempts.find(row=>row?.runtimeDiagnostics?.discovery)||null;
  const discovery=attempt?.runtimeDiagnostics?.discovery;
  if(!discovery)return null;
  return{
    fetchedAt:cached.fetchedAt||null,
    providerId:attempt.providerId||null,
    selectionMode:discovery.selectionMode||null,
    activeFootballSports:Number(discovery.activeFootballSports||0),
    sportsScanned:Number(discovery.sportsScanned||0),
    sportsInside24h:Number(discovery.sportsInside24h||0),
    oddsSportsRequested:Number(discovery.oddsSportsRequested||0),
    prioritizedSportKeys:Array.isArray(discovery.prioritizedSportKeys)?discovery.prioritizedSportKeys:[],
    selectedSportKeys:Array.isArray(discovery.selectedSportKeys)?discovery.selectedSportKeys:[],
    successfulSportKeys:Array.isArray(discovery.successfulSportKeys)?discovery.successfulSportKeys:[],
    // 2026-09-06 (CTO P0, real production evidence): "por que solo veo una liga si consultasteis
    // 20 ligas reales" -- per-sport-key real event counts (before/after the real 24h prematch
    // window filter), sport keys and integer counts only, aggregate-only, no odds/team/candidate
    // identity -- distinguishes a real, benign fixture-calendar gap (a league with zero real
    // fixtures in the next 24h right now) from a real downstream bug (fixtures existed but never
    // reached an opportunity).
    rawEventsBySportKey:discovery.rawEventsBySportKey&&typeof discovery.rawEventsBySportKey==='object'?discovery.rawEventsBySportKey:{},
    eventsWithinWindowBySportKey:discovery.eventsWithinWindowBySportKey&&typeof discovery.eventsWithinWindowBySportKey==='object'?discovery.eventsWithinWindowBySportKey:{},
    overlappingSports:Number(discovery.overlappingSports||0),
    competitionTargetedSports:Number(discovery.competitionTargetedSports||0),
    eventRequestFailures:Array.isArray(discovery.eventRequestFailures)?discovery.eventRequestFailures.map(row=>({sportKey:row?.sportKey||null,error:row?.error||null})):[],
    oddsRequestFailures:Array.isArray(discovery.oddsRequestFailures)?discovery.oddsRequestFailures.map(row=>({sportKey:row?.sportKey||null,error:row?.error||null})):[]
  };
}
// 2026-09-06 (CTO P0, real production evidence: API-Football's Ultra-plan daily quota was
// observed fully exhausted again within hours -- owner asks "por que" with a paid plan).
// apiFootballQuotaStatus() (readiness-service.js) already computes the real, KV-persisted,
// per-lane (live/prematch/settlement/backfill) request count for today plus the exact moment a
// real DAILY_QUOTA_EXHAUSTED response was last observed -- it was previously wired ONLY into the
// provider-calling POST /api/operations/readiness/run report, so answering "why" required
// deliberately spending more quota just to read it. It is a pure KV read (see its own doc
// comment: never a real API-Football HTTP call), so surfacing it here on the already-zero-cost
// GET /api/operations/pick-status costs nothing extra and makes every future scan self-explaining.
async function publicPickStatus(env){
  const scheduler=await cronScheduler.schedulerPublicStatus(env);
  const [privateReview,firstVerifiedPrivateReview,pickLanes,cachedFeed,apiFootballQuota]=await Promise.all([readPrivateReviewStatus(env),readFirstVerifiedPrivateReviewStatus(env),readPickLaneOperationalStatus(env),readJsonKey(env?.LIVE_KV,FEED_RESULT_CACHE_KEY),apiFootballQuotaStatus(env)]);
  return{...scheduler,privateReview,firstVerifiedPrivateReview,pickLanes,marketCoverage:marketCoverageFromCachedFeed(cachedFeed),expectedValueDecomposition:expectedValueDecompositionFromCachedFeed(cachedFeed),leagueDiscovery:leagueDiscoveryFromCachedFeed(cachedFeed),apiFootballQuota,verifiedPrivateReceiptEver:hasVerifiedPrivateReceipt(firstVerifiedPrivateReview),safety:{...(scheduler.safety||{}),telegramReceiptIdsExposed:false,privateReviewReadOnly:true,verifiedReceiptProofImmutable:true,pickLaneDetailsRedacted:true,marketCoverageAggregateOnly:true,expectedValueDecompositionAggregateOnly:true,marketCoveragePositiveValueIsPreEvaluationSignalNotFinalEv:true,leagueDiscoveryAggregateOnly:true,apiFootballQuotaReadOnlyKvNoProviderCost:true}};
}
function privateReviewCycleLimit(env={}){
  return Math.max(1,Math.min(MAX_PRIVATE_REVIEW_MAX_PER_CYCLE,Math.floor(numeric(env.BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE,DEFAULT_PRIVATE_REVIEW_MAX_PER_CYCLE))));
}
function pickIdentity(pick={}){
  return String(pick.id||[pick.eventId,pick?.market?.name,pick?.market?.selection,pick?.odds?.referenceBookmakerOddTimestamp].join('|'));
}
async function cronPickCandidates(env,result={}){
  if(result?.skipped===true)return[];
  let cached=null;
  if(env?.LIVE_KV?.get)cached=await readJsonKey(env.LIVE_KV,FEED_RESULT_CACHE_KEY);
  const source=Array.isArray(cached?.picks)&&cached.picks.length?cached.picks:(result?.bestPick?[result.bestPick]:[]);
  const seen=new Set(),unique=[];
  for(const pick of source){const key=pickIdentity(pick);if(!key||seen.has(key))continue;seen.add(key);unique.push(pick);}
  return unique.slice(0,privateReviewCycleLimit(env));
}
function blockedLiveStatus(live={}){
  const blockers=[...new Set((live.blocked||[]).flatMap(item=>Array.isArray(item?.blockers)?item.blockers:[]))];
  return{ok:blockers.length===0,attempted:live.attempted===true,stage:'live_review_cycle',reviewRequested:false,blockers,skipped:blockers.length?'live_candidates_blocked':'no_live_pick'};
}
function forceGovernedScanVersion(env={}){return clean(env?.[FORCE_GOVERNED_SCAN_ENV]);}
function forceGovernedScanKey(version){return `${FORCE_GOVERNED_SCAN_KEY_PREFIX}${version}`;}
async function oneTimeForcedScanState(env={}){
  const version=forceGovernedScanVersion(env);
  const store=env?.LIVE_KV;
  if(!version)return{configured:false,pending:false,version:null,key:null};
  const key=forceGovernedScanKey(version);
  if(!store?.get)return{configured:true,pending:true,version,key,kvConfigured:false};
  let consumed=false;
  try{consumed=Boolean(await store.get(key));}catch{}
  return{configured:true,pending:!consumed,version,key,kvConfigured:true};
}
async function consumeOneTimeForcedScan(env,state={},result={}){
  if(!state?.pending||result?.skipped===true||!env?.LIVE_KV?.put)return false;
  await env.LIVE_KV.put(state.key,JSON.stringify({version:state.version,consumedAt:new Date().toISOString(),runId:result?.runId||null,status:result?.ok===true?'completed':'completed_with_error'}),{expirationTtl:60*60*24*365});
  return true;
}
async function feedOrchestratorInvocation(env,controller){
  const forceOnce=await oneTimeForcedScanState(env);
  return{forceOnce,args:forceOnce.pending?{env,controller,source:'remote',force:true,dryRun:true}:{env,controller}};
}
async function runFeedCronWithPrivateReview(scheduledFeedOrchestrator,env,controller,handoffRunner=pickReviewHandoff.handoffBestPickToPrivateReview){
  const invocation=await feedOrchestratorInvocation(env,controller);
  const result=await scheduledFeedOrchestrator(invocation.args);
  const adaptiveSkip=result?.skipped===true&&result?.reason==='adaptive_cadence';
  const hardSkip=result?.skipped===true&&!adaptiveSkip;
  const candidates=hardSkip||adaptiveSkip?[]:await cronPickCandidates(env,result);
  const prematchEntries=[];
  const privateReviewHandoffs=[];
  if(candidates.length){
    for(const bestPick of candidates){
      const handoff=await handoffRunner({env,bestPick});
      privateReviewHandoffs.push(handoff);
      prematchEntries.push({lane:'PREMATCH',pickId:bestPick?.id||null,fixtureId:bestPick?.eventId||null,pick:bestPick,result:handoff});
    }
  }else if(!adaptiveSkip){
    privateReviewHandoffs.push(await handoffRunner({env,bestPick:null}));
  }

  const live=hardSkip
    ? {enabled:enabledFlag(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED),attempted:false,skipped:result.reason,scan:null,results:[],blocked:[]}
    : await governedPickReviewCycle.liveLane({env,handoff:handoffRunner});
  for(const entry of live.results||[])privateReviewHandoffs.push(entry.result);
  const allEntries=[...prematchEntries,...(live.results||[])];
  const combination=hardSkip
    ? {enabled:enabledFlag(env.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED),attempted:false,skipped:result.reason,recordIds:[],created:null,review:null}
    : await governedPickReviewCycle.combinationLane({env,entries:allEntries});
  if(!privateReviewHandoffs.length)privateReviewHandoffs.push(blockedLiveStatus(live));

  const privateReviewHandoff=privateReviewHandoffs.find(item=>hasVerifiedPrivateReceipt(redactedPrivateReviewStatus(item)))||privateReviewHandoffs[0];
  await persistPrivateReviewStatus(env,privateReviewHandoff);
  const privateReviewSummary={
    candidatesReceived:candidates.length,
    liveCandidatesReceived:(live.results||[]).length,
    attempted:privateReviewHandoffs.filter(item=>item?.attempted===true).length,
    reviewRequested:privateReviewHandoffs.filter(item=>item?.reviewRequested===true).length,
    verifiedReceipts:privateReviewHandoffs.filter(item=>hasVerifiedPrivateReceipt(redactedPrivateReviewStatus(item))).length,
    failed:privateReviewHandoffs.filter(item=>item?.ok===false).length,
    limit:privateReviewCycleLimit(env)
  };
  const governedCycle={ok:privateReviewSummary.failed===0,skipped:hardSkip,reason:hardSkip?result.reason:null,prematch:prematchEntries,live,combination,primaryReview:privateReviewHandoff,metrics:{prematchCandidates:candidates.length,prematchReviewsRequested:prematchEntries.filter(entry=>entry?.result?.reviewRequested).length,liveReviewsRequested:(live.results||[]).filter(entry=>entry?.result?.reviewRequested).length,liveBlocked:(live.blocked||[]).length,combinationReviewRequested:combination?.review?.body?.ok===true}};
  const feedResult=await readJsonKey(env?.LIVE_KV,FEED_RESULT_CACHE_KEY);
  const pickLaneOperational=await reportPickLaneOperationalCycle(env,{schedulerResult:result,feedResult,governedCycle,privateReviewSummary});
  const forceOnceConsumed=await consumeOneTimeForcedScan(env,invocation.forceOnce,result);
  return{...result,privateReviewHandoff,privateReviewHandoffs,privateReviewSummary,governedCycle,pickLaneOperational,forceOnce:{configured:invocation.forceOnce.configured,pending:invocation.forceOnce.pending,version:invocation.forceOnce.version,consumed:forceOnceConsumed}};
}
function manualGovernedScanResponse(result={}){
  const receipt=redactedPrivateReviewStatus(result?.privateReviewHandoff||{});
  return{
    ok:result?.ok===true,
    version:MANUAL_GOVERNED_SCAN_VERSION,
    forced:true,
    scheduler:{runId:result?.runId||null,source:result?.source||null,skipped:result?.skipped===true,reason:result?.reason||null,eventsReceived:Number(result?.metrics?.eventsReceived||0),picksReadyForReview:Number(result?.metrics?.picksReadyForReview||0),providerError:result?.metrics?.providerError||null},
    privateReviewSummary:result?.privateReviewSummary||null,
    privateReview:receipt,
    lanes:result?.pickLaneOperational||null,
    safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,telegramReceiptIdsExposed:false,candidateDetailsExposed:false}
  };
}
async function handleManualGovernedPickScan(request,env,scheduledFeedOrchestrator,cycleRunner=runFeedCronWithPrivateReview){
  if(request.method!=='POST')return publicJson({ok:false,error:'method_not_allowed'},405);
  if(!adminAuthorized(request,env))return publicJson({ok:false,error:'unauthorized'},401);
  const body=await requestBody(request);
  const confirmRemote=explicitConfirmation(normalizedField(body,'confirmRemote'))||explicitConfirmation(request.headers.get('x-confirm-remote'));
  if(!confirmRemote)return publicJson({ok:false,error:'confirm_remote_required',safety:{dryRun:true,humanReviewRequired:true}},409);
  if(typeof scheduledFeedOrchestrator!=='function')return publicJson({ok:false,error:'scheduler_unavailable'},503);
  const forcedOrchestrator=({env:runtimeEnv,controller})=>scheduledFeedOrchestrator({env:runtimeEnv,controller,source:'remote',force:true,dryRun:true});
  const result=await cycleRunner(forcedOrchestrator,env,{cron:'manual-governed-pick-scan'});
  return publicJson(manualGovernedScanResponse(result));
}

export function createBetProWorker({legacyWorker,newWorker,normalizeRuntimeEnv,scheduledMarketingBrief,scheduledOperationalLaunch,scheduledFeedOrchestrator}) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url), p = url.pathname;
      if (p === '/api/telegram/pick-review-webhook') return handleTelegramReviewWebhook(request, env);
      if (p.startsWith('/api/admin/history/')) return handleHistoricalBackfillAdmin(request, env);
      if (p.startsWith('/api/admin/backtest/football/ensemble/')) return handleFootballBacktestEnsembleAdmin(request, env);
      if (p.startsWith('/api/admin/backtest/football/')) return handleFootballBlindBacktestAdmin(request, env);
      if (p === '/api/admin/picks/scan-now') { normalizeRuntimeEnv(env); return handleManualGovernedPickScan(request,env,scheduledFeedOrchestrator); }
      if (p === '/api/admin/picks/audit-only-scan') return handlePrematchAuditOnlyScan(request, env);
      if (p === '/api/admin/picks/audit-only-diagnostic') return handleApiFootballMinimalDiagnostic(request, env);
      if (p === '/api/admin/picks/api-football-live-odds-diagnostic') return handleApiFootballLiveOddsDiagnostic(request, env);
      if (p === '/api/admin/picks/odds-api-io-account-diagnostic') return handleOddsApiIoAccountDiagnostic(request, env);
      if (p === '/api/admin/picks/odds-api-io-sports-catalog-diagnostic') return handleOddsApiIoSportsCatalogDiagnostic(request, env);
      if (p === '/api/admin/picks/the-odds-api-account-diagnostic') return handleTheOddsApiMinimalDiagnostic(request, env);
      if (p === '/api/admin/picks/stage-progress-diagnostic') return handlePrematchStageProgressDiagnostic(request, env);
      if (p === '/api/admin/picks/shadow-ledger') return handleShadowPickLedgerAdmin(request, env);
      if (p === '/api/admin/picks/search') return handleShadowPickHistoryAdmin(request, env);
      if (p === '/api/admin/picks/duplicate-pending-cleanup') return handleDuplicatePendingPickCleanup(request, env);
      if (p === '/api/admin/picks/review/readiness') return handlePrivateTelegramReadinessAdmin(request, env);
      if (p === '/api/admin/picks/review/telegram-test') return handlePrivateReviewTelegramTestAdmin(request, env);
      if (p === '/api/admin/picks/review/webhook-diagnostics') return handleTelegramWebhookDiagnosticsAdmin(request, env);
      if (p === '/api/admin/picks/review/decision') return handleHumanReviewDecisionAdmin(request, env);
      if (p === '/api/admin/picks/deliver') return handleApprovedPickDeliveryAdmin(request, env);
      if (p === '/api/admin/picks/live-auto-deliver') return handleLiveAutoDeliveryAdmin(request, env);
      if (p === '/api/admin/picks/combinations') return handleCombinationPickAdmin(request, env);
      if (p === '/api/admin/picks/combinations/review') return handleCombinationReviewAdmin(request, env);
      if (p === '/api/admin/picks/settlement') return handleShadowSettlementAdmin(request, env);
      if (['/api/admin/picks/review/latest','/api/admin/picks/review/preview','/api/admin/picks/review/request','/api/admin/picks/review-and-send','/api/admin/picks/review/reject','/api/admin/picks/settle'].includes(p)) return handlePrivateTelegramPickAdmin(request, env);
      if (p.startsWith('/api/admin/picks/')) return handleInternalPickAdmin(request, env);
      if (p === '/api/marketing/x/status') return handleXMarketingPublicStatus(request, env);
      if (p === '/api/operations/pick-status') return request.method==='GET'?publicJson(await publicPickStatus(env)):publicJson({ok:false,error:'method_not_allowed'},405);
      if (p.startsWith('/api/admin/marketing/x/')) return handleXMarketingAdmin(request, env);
      if (p === '/api/admin/explorer/knowledge') return handleKnowledgeExplorerAdmin(request, env);
      if (p === '/api/admin/bible/query') return handleInteractiveBibleAdmin(request, env);
      if (p === '/api/admin/providers/odds-api-io/verify') return handleOddsApiIoVerifyAdmin(request, env);
      if (p === '/api/admin/providers/odds-api-io/select-peer') return handleOddsApiIoBookmakerSelectionAdmin(request, env);
      if (p === '/api/admin/live/radar/scan') return handleLiveRadarAdmin(request, env);
      if (p === '/api/admin/live/radar/verified-scan') return handleVerifiedLiveRadarAdmin(request, env);
      if (p === '/api/operations/readiness/run') { const normalized=await normalizeReadinessRequest(request); return newWorker.fetch(normalized,await readinessPipelineEnvironment(normalized,env),ctx); }
      if (p === '/live/pick-approval-console') return request.method==='GET'?pickApprovalConsoleResponse():publicJson({ok:false,error:'method_not_allowed'},405);
      if (p === '/live/readiness-console') return request.method==='GET'?readinessConsoleResponse():publicJson({ok:false,error:'method_not_allowed'},405);
      if (p === '/live/bet365-verify-console') return request.method==='GET'?oddsApiIoVerifyConsoleResponse():publicJson({ok:false,error:'method_not_allowed'},405);
      if (p === '/live/radar-console') return request.method==='GET'?liveRadarConsoleResponse():publicJson({ok:false,error:'method_not_allowed'},405);
      if (p === '/live/bible-console') return request.method==='GET'?interactiveBibleConsoleResponse():publicJson({ok:false,error:'method_not_allowed'},405);
      if (p === '/live/readiness') {
        if (request.method !== 'GET') return publicJson({ok:false,error:'method_not_allowed'},405);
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
      if (typeof scheduledFeedOrchestrator === 'function') jobs.push(runFeedCronWithPrivateReview(scheduledFeedOrchestrator,env,controller));
      return Promise.allSettled(jobs);
    }
  };
}

export{PRIVATE_REVIEW_STATUS_KEY,FIRST_VERIFIED_PRIVATE_REVIEW_STATUS_KEY,FEED_RESULT_CACHE_KEY,FORCE_GOVERNED_SCAN_ENV,FORCE_GOVERNED_SCAN_KEY_PREFIX,MANUAL_GOVERNED_SCAN_VERSION,redactedPrivateReviewStatus,hasVerifiedPrivateReceipt,persistPrivateReviewStatus,readPrivateReviewStatus,readFirstVerifiedPrivateReviewStatus,publicPickStatus,privateReviewCycleLimit,pickIdentity,cronPickCandidates,blockedLiveStatus,forceGovernedScanVersion,forceGovernedScanKey,oneTimeForcedScanState,consumeOneTimeForcedScan,feedOrchestratorInvocation,runFeedCronWithPrivateReview,manualGovernedScanResponse,handleManualGovernedPickScan};
