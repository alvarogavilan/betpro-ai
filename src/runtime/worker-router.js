// Bounded production retry layer for the governed pick cycle.
// The complete, previously audited router remains byte-for-byte in worker-router-base.js.

import * as base from './worker-router-base.js';

export * from './worker-router-base.js';

const FORCE_ENV='BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION';
const FORCE_MAX_ATTEMPTS_ENV='BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS';
const FORCE_KEY_PREFIX='scheduler:governed-force-once:';
const DEFAULT_MAX_ATTEMPTS=3;
const MAX_ATTEMPTS_CAP=4;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};

function clean(value){return String(value??'').trim();}
function numeric(value,fallback){const parsed=Number(value);return Number.isFinite(parsed)?parsed:fallback;}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function safeJson(value){try{return JSON.parse(value);}catch{return null;}}
function forceVersion(env={}){return clean(env?.[FORCE_ENV]);}
function forceKey(version){return `${FORCE_KEY_PREFIX}${version}`;}
function forceMaxAttempts(env={}){return Math.max(1,Math.min(MAX_ATTEMPTS_CAP,Math.floor(numeric(env?.[FORCE_MAX_ATTEMPTS_ENV],DEFAULT_MAX_ATTEMPTS))));}
function terminalStatus(value){return ['verified_receipt','exhausted'].includes(clean(value));}
function runtimeWithoutLegacyForce(env={}){return{...env,[FORCE_ENV]:''};}

async function readBoundedForceState(env={}){
  const version=forceVersion(env),maxAttempts=forceMaxAttempts(env),store=env?.LIVE_KV;
  if(!version)return{configured:false,pending:false,version:null,key:null,attempts:0,maxAttempts,status:null};
  const key=forceKey(version);
  if(!store?.get)return{configured:true,pending:true,version,key,attempts:0,maxAttempts,status:null,kvConfigured:false};
  let record=null;
  try{record=safeJson(await store.get(key));}catch{}
  const attempts=Math.max(0,Math.floor(numeric(record?.attempts,0)));
  const pending=!terminalStatus(record?.status)&&attempts<maxAttempts;
  return{configured:true,pending,version,key,attempts,maxAttempts,status:record?.status||null,outcome:record?.outcome||null,kvConfigured:true};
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

function boundedForceOutcome(result={}){
  const receipt=base.redactedPrivateReviewStatus(result?.privateReviewHandoff||{});
  if(Number(result?.privateReviewSummary?.verifiedReceipts||0)>0||base.hasVerifiedPrivateReceipt(receipt))return'verified_private_receipt';
  const providerError=normalizedProviderError(result?.metrics?.providerError||result?.error);
  if(providerError)return providerError;
  if(Number(result?.privateReviewSummary?.failed||0)>0)return'private_review_failed';
  if(Number(result?.privateReviewSummary?.candidatesReceived||0)>0||Number(result?.privateReviewSummary?.liveCandidatesReceived||0)>0)return'candidate_without_receipt';
  const lanes=result?.pickLaneOperational||{};
  return clean(lanes?.prematch?.nearestBlocker)||clean(lanes?.live?.nearestBlocker)||clean(lanes?.combination?.nearestBlocker)||'no_governed_candidate';
}

async function recordBoundedForceAttempt(env,state={},result={}){
  const baseResult={recorded:false,consumed:false,pending:state?.pending===true,status:state?.status||null,attempts:Number(state?.attempts||0),maxAttempts:Number(state?.maxAttempts||forceMaxAttempts(env)),outcome:state?.outcome||null};
  if(!state?.pending||result?.skipped===true||!env?.LIVE_KV?.put)return baseResult;
  const attempts=baseResult.attempts+1,outcome=boundedForceOutcome(result);
  const verifiedReceipt=outcome==='verified_private_receipt';
  const exhausted=!verifiedReceipt&&attempts>=baseResult.maxAttempts;
  const status=verifiedReceipt?'verified_receipt':exhausted?'exhausted':'retry_pending';
  const at=new Date().toISOString();
  await env.LIVE_KV.put(state.key,JSON.stringify({version:state.version,status,attempts,maxAttempts:baseResult.maxAttempts,outcome,lastAttemptAt:at,completedAt:verifiedReceipt||exhausted?at:null,runId:result?.runId||null}),{expirationTtl:60*60*24*365});
  return{recorded:true,consumed:verifiedReceipt||exhausted,pending:!verifiedReceipt&&!exhausted,status,attempts,maxAttempts:baseResult.maxAttempts,outcome};
}

async function runBoundedGovernedFeed({env={},controller={},scheduledFeedOrchestrator}={}){
  const state=await readBoundedForceState(env);
  const runtimeEnv=runtimeWithoutLegacyForce(env);
  const orchestrator=async args=>{
    const common={...args,env:runtimeEnv,controller:args?.controller||controller};
    return scheduledFeedOrchestrator(state.pending?{...common,source:'remote',force:true,dryRun:true}:common);
  };
  let result;
  try{
    result=await base.runFeedCronWithPrivateReview(orchestrator,runtimeEnv,controller);
  }catch(error){
    result={ok:false,skipped:false,error:clean(error?.message||error),metrics:{providerError:clean(error?.message||error)}};
  }
  const forceOnce=await recordBoundedForceAttempt(env,state,result);
  return{...result,forceOnce:{configured:state.configured,version:state.version,...forceOnce}};
}

function publicForceState(state={}){
  return{configured:state.configured===true,pending:state.pending===true,status:state.status||null,attempts:Number(state.attempts||0),maxAttempts:Number(state.maxAttempts||0),outcome:state.outcome||null,receiptRequired:true};
}

export function createBetProWorker(dependencies) {
  const {normalizeRuntimeEnv,scheduledFeedOrchestrator}=dependencies;
  const baseWorker=base.createBetProWorker({...dependencies,scheduledFeedOrchestrator:null});
  return{
    async fetch(request,env,ctx){
      const url=new URL(request.url);
      if(url.pathname==='/api/admin/picks/scan-now'){
        normalizeRuntimeEnv(env);
        const cycleRunner=(orchestrator,runtimeEnv,controller)=>base.runFeedCronWithPrivateReview(orchestrator,runtimeWithoutLegacyForce(runtimeEnv),controller);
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
      normalizeRuntimeEnv(env);
      const jobs=[Promise.resolve(baseWorker.scheduled(controller,env,ctx))];
      if(typeof scheduledFeedOrchestrator==='function')jobs.push(runBoundedGovernedFeed({env,controller,scheduledFeedOrchestrator}));
      return Promise.allSettled(jobs);
    }
  };
}

export{FORCE_ENV,FORCE_MAX_ATTEMPTS_ENV,FORCE_KEY_PREFIX,DEFAULT_MAX_ATTEMPTS,MAX_ATTEMPTS_CAP,forceVersion,forceKey,forceMaxAttempts,terminalStatus,runtimeWithoutLegacyForce,readBoundedForceState,normalizedProviderError,boundedForceOutcome,recordBoundedForceAttempt,runBoundedGovernedFeed,publicForceState};
