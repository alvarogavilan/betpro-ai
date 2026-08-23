// Bounded production retry layer for the governed pick cycle.
// The complete, previously audited router remains byte-for-byte in worker-router-base.js.

import * as base from './worker-router-base.js';
import { ensureThirdConsensusBookmaker } from '../operations/odds-api-io-bookmaker-selection-admin.js';
import { runManualPrematchAuditStep, readState as readManualPrematchAuditState } from '../operations/manual-prematch-market-audit.js';
import { handleLiveBet365MatchingDiagnosticsAdmin } from '../operations/live-bet365-matching-diagnostics-admin.js';
import { handleFantasyRequest } from '../fantasy/fantasy-manager-http.js';

export * from './worker-router-base.js';

const FORCE_ENV='BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION';
const FORCE_MAX_ATTEMPTS_ENV='BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS';
const FORCE_KEY_PREFIX='scheduler:governed-force-once:';
const FEED_RESULT_CACHE_KEY='feed:ingestion:last-preview:v1';
const DEFAULT_MAX_ATTEMPTS=3;
const MAX_ATTEMPTS_CAP=4;
const MANUAL_AUDIT_PATH='/api/operations/manual-prematch-audit-v25';
const MANUAL_AUDIT_CRON='* * * * *';
const MANUAL_AUDIT_CRON_ENV='BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED';
const LIVE_SKIP_PREMATCH_FEED_ENV='BETPRO_LIVE_SKIP_PREMATCH_FEED';
const GOVERNED_CYCLE_LAST_ERROR_KEY='scheduler:governed-cycle:last-error:v1';
const MANUAL_AUDIT_TOKEN_SHA256='a2cadb2b1b386a3fcb0b8289b3612b95f2b83fee67187bada8423e2aba9159fc';
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};

function clean(value){return String(value??'').trim();}
function numeric(value,fallback){const parsed=Number(value);return Number.isFinite(parsed)?parsed:fallback;}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function safeJson(value){try{return JSON.parse(value);}catch{return null;}}
function enabled(value){return value===true||clean(value).toLowerCase()==='true';}
function forceVersion(env={}){return clean(env?.[FORCE_ENV]);}
function forceKey(version){return `${FORCE_KEY_PREFIX}${version}`;}
function forceMaxAttempts(env={}){return Math.max(1,Math.min(MAX_ATTEMPTS_CAP,Math.floor(numeric(env?.[FORCE_MAX_ATTEMPTS_ENV],DEFAULT_MAX_ATTEMPTS))));}
function terminalStatus(value){return ['verified_receipt','exhausted'].includes(clean(value));}
function runtimeWithoutLegacyForce(env={}){return{...env,[FORCE_ENV]:''};}
function sameText(left,right){const a=clean(left),b=clean(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let index=0;index<a.length;index++)mismatch|=a.charCodeAt(index)^b.charCodeAt(index);return mismatch===0;}
async function sha256Hex(value){const bytes=new TextEncoder().encode(clean(value));const digest=await crypto.subtle.digest('SHA-256',bytes);return[...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');}
async function manualAuditAuthorized(request){const url=new URL(request.url);const token=clean(request.headers.get('x-betpro-once-token')||url.searchParams.get('token'));return token?sameText(await sha256Hex(token),MANUAL_AUDIT_TOKEN_SHA256):false;}
function manualAuditRuntimeEnv(env={}){return{...runtimeWithoutLegacyForce(env),BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'false',BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'false',BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE:'25',BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE:'8',BETPRO_MANUAL_PREMATCH_PEER_SPORT_LIMIT:'40',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'40',BETPRO_THE_ODDS_API_BOOKMAKERS:''};}
function terminalManualAuditState(state={}){return['completed','blocked'].includes(clean(state?.status));}
function manualAuditDefersToGovernedCron(controller={},nowMs=Date.now()){const scheduledTime=numeric(controller?.scheduledTime,nowMs);return new Date(scheduledTime).getUTCMinutes()%15===0;}

async function readBoundedForceState(env={}){
  const version=forceVersion(env),maxAttempts=forceMaxAttempts(env),store=env?.LIVE_KV;
  if(!version)return{configured:false,pending:false,version:null,key:null,attempts:0,maxAttempts,status:null,deferredCount:0};
  const key=forceKey(version);
  if(!store?.get)return{configured:true,pending:true,version,key,attempts:0,maxAttempts,status:null,deferredCount:0,kvConfigured:false};
  let record=null;
  try{record=safeJson(await store.get(key));}catch{}
  const attempts=Math.max(0,Math.floor(numeric(record?.attempts,0)));
  const deferredCount=Math.max(0,Math.floor(numeric(record?.deferredCount,0)));
  const pending=!terminalStatus(record?.status)&&attempts<maxAttempts;
  return{configured:true,pending,version,key,attempts,maxAttempts,status:record?.status||null,outcome:record?.outcome||null,deferredCount,kvConfigured:true};
}

function normalizedProviderError(value){
  const error=clean(value).toLowerCase();
  if(!error)return null;
  if(error.includes('429')||error.includes('rate')||error.includes('too many requests')||error.includes('requests per minute'))return'RATE_LIMITED';
  if(error.includes('budget')||error.includes('quota'))return'BUDGET_EXHAUSTED';
  if(error.includes('401')||error.includes('403')||error.includes('auth')||error.includes('unauthorized'))return'AUTH_ERROR';
  if(error.includes('timeout')||error.includes('abort'))return'TIMEOUT';
  if(error.includes('empty')||error.includes('insufficient'))return'EMPTY_RESPONSE';
  return'PROVIDER_ERROR';
}

function providerExecutionDeferral(feedResult={}){
  const providerError=clean(feedResult?.metrics?.providerError||feedResult?.error);
  if(providerError!=='ALL_PROVIDERS_FAILED')return null;
  const attempts=Array.isArray(feedResult?.attempts)?feedResult.attempts:[];
  if(attempts.length>0)return null;
  const providers=Array.isArray(feedResult?.providerHealth)?feedResult.providerHealth:[];
  const eligible=providers.filter(provider=>provider?.enabled===true&&provider?.configured===true);
  if(eligible.some(provider=>clean(provider?.healthStatus)==='RATE_LIMITED'))return'RATE_LIMITED';
  if(eligible.some(provider=>Number(provider?.quota?.remaining||0)<Number(provider?.estimatedRequestCost||1)))return'BUDGET_EXHAUSTED';
  return null;
}

async function readFeedResult(env={}){
  const store=env?.LIVE_KV;
  if(!store?.get)return null;
  try{return safeJson(await store.get(FEED_RESULT_CACHE_KEY));}catch{return null;}
}

function boundedForceOutcome(result={},feedResult={}){
  const receipt=base.redactedPrivateReviewStatus(result?.privateReviewHandoff||{});
  if(Number(result?.privateReviewSummary?.verifiedReceipts||0)>0||base.hasVerifiedPrivateReceipt(receipt))return'verified_private_receipt';
  const deferral=providerExecutionDeferral(feedResult);
  if(deferral)return deferral;
  const providerError=normalizedProviderError(result?.metrics?.providerError||result?.error||feedResult?.metrics?.providerError||feedResult?.error);
  if(providerError)return providerError;
  if(Number(result?.privateReviewSummary?.failed||0)>0)return'private_review_failed';
  if(Number(result?.privateReviewSummary?.candidatesReceived||0)>0||Number(result?.privateReviewSummary?.liveCandidatesReceived||0)>0)return'candidate_without_receipt';
  const lanes=result?.pickLaneOperational||{};
  return clean(lanes?.prematch?.nearestBlocker)||clean(lanes?.live?.nearestBlocker)||clean(lanes?.combination?.nearestBlocker)||'no_governed_candidate';
}

async function recordBoundedForceAttempt(env,state={},result={},feedResult={}){
  const baseResult={recorded:false,consumed:false,pending:state?.pending===true,status:state?.status||null,attempts:Number(state?.attempts||0),maxAttempts:Number(state?.maxAttempts||forceMaxAttempts(env)),outcome:state?.outcome||null,deferredCount:Number(state?.deferredCount||0),deferred:false};
  if(!state?.pending||result?.skipped===true||!env?.LIVE_KV?.put)return baseResult;
  const outcome=boundedForceOutcome(result,feedResult);
  const deferred=providerExecutionDeferral(feedResult)!==null;
  const at=new Date().toISOString();
  if(deferred){
    const deferredCount=baseResult.deferredCount+1;
    await env.LIVE_KV.put(state.key,JSON.stringify({version:state.version,status:'retry_pending',attempts:baseResult.attempts,maxAttempts:baseResult.maxAttempts,outcome,deferredCount,lastDeferredAt:at,completedAt:null,runId:result?.runId||null}),{expirationTtl:60*60*24*365});
    return{recorded:true,consumed:false,pending:true,status:'retry_pending',attempts:baseResult.attempts,maxAttempts:baseResult.maxAttempts,outcome,deferredCount,deferred:true};
  }
  const attempts=baseResult.attempts+1;
  const verifiedReceipt=outcome==='verified_private_receipt';
  const exhausted=!verifiedReceipt&&attempts>=baseResult.maxAttempts;
  const status=verifiedReceipt?'verified_receipt':exhausted?'exhausted':'retry_pending';
  await env.LIVE_KV.put(state.key,JSON.stringify({version:state.version,status,attempts,maxAttempts:baseResult.maxAttempts,outcome,deferredCount:baseResult.deferredCount,lastAttemptAt:at,completedAt:verifiedReceipt||exhausted?at:null,runId:result?.runId||null}),{expirationTtl:60*60*24*365});
  return{recorded:true,consumed:verifiedReceipt||exhausted,pending:!verifiedReceipt&&!exhausted,status,attempts,maxAttempts:baseResult.maxAttempts,outcome,deferredCount:baseResult.deferredCount,deferred:false};
}

function redactedBookmakerSelection(result={}){
  const before=result?.before||{},after=result?.after||{};
  const rawHttpStatus=result?.httpStatus;
  return{
    attempted:true,ok:result?.ok===true,idempotent:result?.idempotent===true,mutated:result?.mutated===true,
    target:clean(result?.target)||'Unibet',mode:clean(result?.mode)||null,error:clean(result?.error)||null,
    httpStatus:rawHttpStatus===null||rawHttpStatus===undefined||rawHttpStatus===''?null:(Number.isFinite(Number(rawHttpStatus))?Number(rawHttpStatus):null),
    bet365Selected:after?.bet365Selected===true||before?.bet365Selected===true,targetSelected:after?.targetSelected===true||before?.targetSelected===true,
    accountConsensusReady:after?.accountConsensusReady===true||before?.accountConsensusReady===true
  };
}
async function manualAuditBookmakerSelection(env={},ensureSelection=ensureThirdConsensusBookmaker){
  try{return redactedBookmakerSelection(await ensureSelection(env));}
  catch{return redactedBookmakerSelection({ok:false,error:'BOOKMAKER_SELECTION_RECOVERY_FAILED',httpStatus:null,mode:'ACCOUNT_SELECTION_REQUIRED'});}
}
async function ensureBoundedAccountConsensus(env={},state={},ensureSelection=ensureThirdConsensusBookmaker){
  if(state?.pending!==true)return{attempted:false,ok:true,skipped:'FORCE_SCAN_NOT_PENDING',mutated:false,idempotent:false,target:'Unibet',mode:null,error:null,httpStatus:null,bet365Selected:false,targetSelected:false,accountConsensusReady:false};
  try{return redactedBookmakerSelection(await ensureSelection(env));}
  catch{return{attempted:true,ok:false,idempotent:false,mutated:false,target:'Unibet',mode:'ACCOUNT_SELECTION_REQUIRED',error:'BOOKMAKER_SELECTION_RECOVERY_FAILED',httpStatus:null,bet365Selected:false,targetSelected:false,accountConsensusReady:false};}
}
function activePeerConsensusReceipt(){return{attempted:false,ok:true,skipped:'ACTIVE_PEERS_PLUS_BET365_REFERENCE',idempotent:true,mutated:false,target:null,mode:'THE_ODDS_API_PEERS_PLUS_BET365_REFERENCE',error:null,httpStatus:null,bet365Selected:true,targetSelected:false,accountConsensusReady:false,accountMutationRequired:false};}
function liveOnlyFeedBypassEnabled(env={}){return enabled(env?.[LIVE_SKIP_PREMATCH_FEED_ENV]);}
function liveOnlyAdaptiveSkip(controller={}){
  const at=new Date().toISOString();
  return{
    ok:true,skipped:true,reason:'adaptive_cadence',liveOnly:true,source:'live_provider_isolation',
    runId:`live-only-${at}`,version:'live-only-provider-isolation-v84',dryRun:true,startedAt:at,completedAt:at,cron:clean(controller?.cron)||null,
    metrics:{eventsReceived:0,opportunitiesAccepted:0,opportunitiesRejected:0,picksReadyForReview:0,bestPickId:null,providerError:null},
    safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,externalEffectsExecuted:false}
  };
}

async function runBoundedGovernedFeed({env={},controller={},scheduledFeedOrchestrator}={}){
  const runtimeEnv=runtimeWithoutLegacyForce(env);
  const { criticalWindowActive }=await import('../intelligence/api-football-priority-reservation.js');
  if(await criticalWindowActive(runtimeEnv)){
    return{
      ok:true,skipped:true,reason:'critical_quiet_window_reserved',
      bookmakerSelection:activePeerConsensusReceipt(),
      forceOnce:{configured:false,pending:false,recorded:false,consumed:false,deferred:true}
    };
  }
  const state=await readBoundedForceState(env);
  const bookmakerSelection=activePeerConsensusReceipt();
  const orchestrator=async args=>{
    const common={...args,env:runtimeEnv,controller:args?.controller||controller};
    if(liveOnlyFeedBypassEnabled(runtimeEnv))return liveOnlyAdaptiveSkip(common.controller);
    return scheduledFeedOrchestrator(state.pending?{...common,source:'remote',force:true,dryRun:true}:common);
  };
  let result;
  try{result=await base.runFeedCronWithPrivateReview(orchestrator,runtimeEnv,controller);}
  catch(error){
    const detail=clean(error?.message||error);
    result={ok:false,skipped:false,error:detail,metrics:{providerError:detail}};
    if(env?.LIVE_KV?.put){
      try{await env.LIVE_KV.put(GOVERNED_CYCLE_LAST_ERROR_KEY,JSON.stringify({at:new Date().toISOString(),cron:clean(controller?.cron)||null,error:detail}),{expirationTtl:60*60*24*30});}catch{}
    }
  }
  const feedResult=await readFeedResult(env);
  const forceOnce=await recordBoundedForceAttempt(env,state,result,feedResult||{});
  return{...result,bookmakerSelection,forceOnce:{configured:state.configured,version:state.version,...forceOnce}};
}

// This counter tracks only the automatic Cloudflare cron's bounded forced-once mechanism
// (BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION). Manual /api/admin/picks/scan-now calls never
// touch it (see recordBoundedForceAttempt / runBoundedGovernedFeed), and once status is
// terminal ('exhausted' or 'verified_receipt') outcome freezes at whatever it was on the
// attempt that reached the limit -- it does not reflect any scan run afterward. Callers
// comparing this against a fresh manual scan's own privateReviewSummary/lanes must not
// treat a frozen outcome here as a live recomputation for that other scan.
function publicForceState(state={}){
  return{configured:state.configured===true,pending:state.pending===true,status:state.status||null,attempts:Number(state.attempts||0),maxAttempts:Number(state.maxAttempts||0),outcome:state.outcome||null,deferredCount:Number(state.deferredCount||0),receiptRequired:true,scope:'automatic_cron_bounded_once_only'};
}

async function runScheduledManualPrematchAudit({env={},controller={},normalizeRuntimeEnv}={}){
  normalizeRuntimeEnv(env);
  if(!enabled(env?.[MANUAL_AUDIT_CRON_ENV]))return{ok:true,skipped:true,reason:'manual_prematch_audit_cron_disabled'};
  if(manualAuditDefersToGovernedCron(controller))return{ok:true,skipped:true,reason:'manual_prematch_audit_defers_to_governed_cron'};
  const runtimeEnv=manualAuditRuntimeEnv(env);
  const existing=await readManualPrematchAuditState(runtimeEnv);
  if(terminalManualAuditState(existing))return{ok:true,skipped:true,reason:`manual_prematch_audit_${clean(existing.status)}`,auditStatus:clean(existing.status)};
  const bookmakerSelection=activePeerConsensusReceipt();
  const step=await runManualPrematchAuditStep({env:runtimeEnv});
  let governed=null;
  if(step.pipelineResult)governed=await base.runFeedCronWithPrivateReview(async()=>step.pipelineResult,runtimeEnv,{cron:MANUAL_AUDIT_CRON});
  return{ok:true,skipped:false,bookmakerSelection,audit:step.publicStatus,privateReviewSummary:governed?.privateReviewSummary||null,lanes:governed?.pickLaneOperational||null};
}

async function handleManualPrematchAudit(request,env={},normalizeRuntimeEnv){
  if(!['GET','POST'].includes(request.method))return json({ok:false,error:'method_not_allowed'},405);
  const url=new URL(request.url);
  const confirmed=clean(url.searchParams.get('confirmRemote')).toLowerCase()==='true'||clean(request.headers.get('x-confirm-remote')).toLowerCase()==='true';
  if(!confirmed)return json({ok:false,error:'confirm_remote_required'},409);
  if(!await manualAuditAuthorized(request))return json({ok:false,error:'unauthorized'},401);
  normalizeRuntimeEnv(env);
  const runtimeEnv=manualAuditRuntimeEnv(env);
  const bookmakerSelection=activePeerConsensusReceipt();
  const step=await runManualPrematchAuditStep({env:runtimeEnv});
  let governed=null;
  if(step.pipelineResult)governed=await base.runFeedCronWithPrivateReview(async()=>step.pipelineResult,runtimeEnv,{cron:'manual-prematch-market-audit-v38'});
  const receipt=governed?base.redactedPrivateReviewStatus(governed.privateReviewHandoff||{}):null;
  return json({
    ok:step.publicStatus.status==='completed'&&!step.publicStatus.provider.capabilityBlocked,
    bookmakerSelection,audit:step.publicStatus,privateReview:receipt,privateReviewSummary:governed?.privateReviewSummary||null,lanes:governed?.pickLaneOperational||null,
    next:step.publicStatus.status==='pending'?'CALL_AGAIN':step.publicStatus.status==='rate_limited'?'RETRY_AFTER_PROVIDER_WINDOW':null,
    safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,tokenReusableOnlyForThisBoundedAudit:true,candidateDetailsExposed:false}
  });
}

export function createBetProWorker(dependencies) {
  const {normalizeRuntimeEnv,scheduledFeedOrchestrator}=dependencies;
  const baseWorker=base.createBetProWorker({...dependencies,scheduledFeedOrchestrator:null});
  return{
    async fetch(request,env,ctx){
      const url=new URL(request.url);
      const fantasyResponse=await handleFantasyRequest(request,env);
      if(fantasyResponse)return fantasyResponse;
      if(url.pathname===MANUAL_AUDIT_PATH)return handleManualPrematchAudit(request,env,normalizeRuntimeEnv);
      if(url.pathname==='/api/admin/live/radar/matching-diagnostics')return handleLiveBet365MatchingDiagnosticsAdmin(request,env);
      if(url.pathname==='/api/admin/picks/scan-now'){
        normalizeRuntimeEnv(env);
        const cycleRunner=async(orchestrator,runtimeEnv,controller)=>{
          const bookmakerSelection=activePeerConsensusReceipt();
          const result=await base.runFeedCronWithPrivateReview(orchestrator,runtimeWithoutLegacyForce(runtimeEnv),controller);
          return{...result,bookmakerSelection};
        };
        return base.handleManualGovernedPickScan(request,env,scheduledFeedOrchestrator,cycleRunner);
      }
      if(url.pathname==='/api/operations/pick-status'){
        if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);
        const [status,force]=await Promise.all([base.publicPickStatus(env),readBoundedForceState(env)]);
        return json({...status,forceScan:publicForceState(force)});
      }
      return baseWorker.fetch(request,env,ctx);
    },
    async scheduled(controller,env,ctx){
      if(clean(controller?.cron)===MANUAL_AUDIT_CRON)return Promise.allSettled([runScheduledManualPrematchAudit({env,controller,normalizeRuntimeEnv})]);
      normalizeRuntimeEnv(env);
      const jobs=[Promise.resolve(baseWorker.scheduled(controller,env,ctx))];
      if(typeof scheduledFeedOrchestrator==='function')jobs.push(runBoundedGovernedFeed({env,controller,scheduledFeedOrchestrator}));
      return Promise.allSettled(jobs);
    }
  };
}

export{FORCE_ENV,FORCE_MAX_ATTEMPTS_ENV,FORCE_KEY_PREFIX,FEED_RESULT_CACHE_KEY,DEFAULT_MAX_ATTEMPTS,MAX_ATTEMPTS_CAP,MANUAL_AUDIT_PATH,MANUAL_AUDIT_CRON,MANUAL_AUDIT_CRON_ENV,LIVE_SKIP_PREMATCH_FEED_ENV,GOVERNED_CYCLE_LAST_ERROR_KEY,MANUAL_AUDIT_TOKEN_SHA256,forceVersion,forceKey,forceMaxAttempts,terminalStatus,runtimeWithoutLegacyForce,sameText,sha256Hex,manualAuditAuthorized,manualAuditRuntimeEnv,terminalManualAuditState,manualAuditDefersToGovernedCron,manualAuditBookmakerSelection,activePeerConsensusReceipt,liveOnlyFeedBypassEnabled,liveOnlyAdaptiveSkip,readBoundedForceState,normalizedProviderError,providerExecutionDeferral,readFeedResult,boundedForceOutcome,recordBoundedForceAttempt,redactedBookmakerSelection,ensureBoundedAccountConsensus,runBoundedGovernedFeed,publicForceState,runScheduledManualPrematchAudit,handleManualPrematchAudit};
