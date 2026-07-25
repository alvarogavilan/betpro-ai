// Explicitly separated production cadences for LIVE and prematch.
import * as base from './worker-router-base.js';
import { runManualPrematchAuditStep, readState as readManualPrematchAuditState } from '../operations/manual-prematch-market-audit.js';

export * from './worker-router-base.js';

const LIVE_CRON='* * * * *';
const PREMATCH_AUDIT_CRON='3,13,23,33,43,53 * * * *';
const PREMATCH_AUDIT_PATH='/api/operations/manual-prematch-audit-v49';
const MAX_PREMATCH_STEPS_PER_INVOCATION=5;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};

function clean(value){return String(value??'').trim();}
function enabled(value){return value===true||clean(value).toLowerCase()==='true';}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function sameText(left,right){const a=clean(left),b=clean(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function adminTokenFrom(request){const bearer=clean(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?clean(bearer.slice(7)):clean(request.headers.get('x-admin-token'));}
function adminAuthorized(request,env={}){return sameText(adminTokenFrom(request),env.BETPRO_ADMIN_TOKEN);}
function liveRuntimeEnv(env={}){return{...env,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'',BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE:'25',BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'true',BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'false'};}
function prematchRuntimeEnv(env={}){return{...env,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'',BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED:'false',BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED:'false',BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE:'25',BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE:'10',BETPRO_MANUAL_PREMATCH_PEER_SPORT_LIMIT:'80',BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT:'80',BETPRO_THE_ODDS_API_BOOKMAKERS:'',BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET:clean(env.BETPRO_PROVIDER_THE_ODDS_API_DAILY_BUDGET)||'7500',BETPRO_PROVIDER_DAILY_BUDGET:clean(env.BETPRO_PROVIDER_DAILY_BUDGET)||'7500'};}
function terminalAudit(state={}){return['completed','blocked'].includes(clean(state?.status));}

async function runLiveOnlyCycle({env={},controller={}}={}){
  const runtime=liveRuntimeEnv(env);
  const adaptive=async()=>({ok:true,skipped:true,reason:'adaptive_cadence',status:'live_only',source:'live-only',metrics:{eventsReceived:0,opportunitiesAccepted:0,opportunitiesRejected:0,picksReadyForReview:0,providerError:null}});
  return base.runFeedCronWithPrivateReview(adaptive,runtime,controller);
}

async function runPrematchAuditBatch({env={},controller={}}={}){
  const runtime=prematchRuntimeEnv(env);
  let state=await readManualPrematchAuditState(runtime),last=null,governed=null,steps=0;
  if(terminalAudit(state))return{ok:true,skipped:true,reason:`prematch_audit_${clean(state.status)}`,auditStatus:clean(state.status),steps:0};
  while(steps<MAX_PREMATCH_STEPS_PER_INVOCATION){
    last=await runManualPrematchAuditStep({env:runtime});
    steps++;
    if(last?.pipelineResult)governed=await base.runFeedCronWithPrivateReview(async()=>last.pipelineResult,runtime,{cron:PREMATCH_AUDIT_CRON,scheduledTime:controller?.scheduledTime});
    const status=clean(last?.publicStatus?.status);
    if(['completed','blocked','rate_limited'].includes(status))break;
    if(Number(last?.publicStatus?.progress?.remaining||0)<=0)break;
  }
  return{ok:last?.publicStatus?.provider?.capabilityBlocked!==true,skipped:false,steps,audit:last?.publicStatus||null,privateReviewSummary:governed?.privateReviewSummary||null,lanes:governed?.pickLaneOperational||null};
}

async function handlePrematchAudit(request,env={},normalizeRuntimeEnv){
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(!adminAuthorized(request,env))return json({ok:false,error:'unauthorized'},401);
  let body={};try{body=await request.json();}catch{}
  if(body?.confirmRemote!==true)return json({ok:false,error:'confirm_remote_required'},409);
  normalizeRuntimeEnv(env);
  const result=await runPrematchAuditBatch({env,controller:{cron:'manual-prematch-audit-v49',scheduledTime:Date.now()}});
  return json({...result,safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,candidateDetailsExposed:false}});
}

export function createBetProWorker(dependencies){
  const {normalizeRuntimeEnv}=dependencies;
  const baseWorker=base.createBetProWorker(dependencies);
  return{
    async fetch(request,env,ctx){
      const url=new URL(request.url);
      if(url.pathname===PREMATCH_AUDIT_PATH)return handlePrematchAudit(request,env,normalizeRuntimeEnv);
      return baseWorker.fetch(request,env,ctx);
    },
    async scheduled(controller,env,ctx){
      normalizeRuntimeEnv(env);
      const cron=clean(controller?.cron);
      if(cron===LIVE_CRON)return Promise.allSettled([runLiveOnlyCycle({env,controller})]);
      if(cron===PREMATCH_AUDIT_CRON&&enabled(env.BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED))return Promise.allSettled([runPrematchAuditBatch({env,controller})]);
      return baseWorker.scheduled(controller,env,ctx);
    }
  };
}

export{LIVE_CRON,PREMATCH_AUDIT_CRON,PREMATCH_AUDIT_PATH,MAX_PREMATCH_STEPS_PER_INVOCATION,liveRuntimeEnv,prematchRuntimeEnv,runLiveOnlyCycle,runPrematchAuditBatch,handlePrematchAudit};
