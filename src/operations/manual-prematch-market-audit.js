import * as base from './manual-prematch-market-audit-base.js';
import bet365Adapter from '../ingestion/odds-api-io-bet365-adapter.js';
import comprehensiveAnalysis from './comprehensive-prematch-market-analysis.js';

export * from './manual-prematch-market-audit-base.js';

const {fetchMultiEventConsensus,consensusBookmakers}=bet365Adapter;
const {normalizePayloadAllMarkets,mergeMarketAnalysisEvents}=comprehensiveAnalysis;
const VERSION=base.VERSION;
const STATE_KEY=base.STATE_KEY;
const ANALYSIS_KEY=base.ANALYSIS_KEY;
const ROLLOVER_STATE_KEY='operations:manual-prematch-market-audit:v45';
const ROLLOVER_ANALYSIS_KEY='operations:comprehensive-prematch-market-analysis:v3';
const AUDIT_DATE_ENV='BETPRO_MANUAL_PREMATCH_AUDIT_DATE_MADRID';
const MAX_PREFETCH_BATCH_SIZE=10;

function clean(value){return String(value??'').trim();}
function safeJson(value){try{return typeof value==='string'?JSON.parse(value):value;}catch{return null;}}
function mappedKey(key){if(key===base.STATE_KEY)return ROLLOVER_STATE_KEY;if(key===base.ANALYSIS_KEY)return ROLLOVER_ANALYSIS_KEY;return key;}
function configuredAuditDate(env={}){return clean(env?.[AUDIT_DATE_ENV]);}
function manualAuditDateAllowed(env={},nowMs=Date.now()){const configured=configuredAuditDate(env);return !configured||configured===base.madridDateKey(nowMs);}
function dateBoundAuditStatus(env={},nowMs=Date.now()){return{version:VERSION,status:'completed',dateMadrid:base.madridDateKey(nowMs),window:{startsAt:null,endsAt:null,horizonHours:24},startedAt:null,updatedAt:new Date(nowMs).toISOString(),completedAt:new Date(nowMs).toISOString(),progress:{catalogEvents:0,examined:0,remaining:0,consensusEvents:0,batches:0},governedMarkets:[...(base.GOVERNED_PREMATCH_MARKETS||[])],comprehensiveMarketAnalysis:{eventsAnalyzed:0,quotesAnalyzed:0,familiesAnalyzed:0,positiveValueOpportunities:0,analysisKey:ANALYSIS_KEY},marketCoverage:{},failures:{},provider:{rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:'MANUAL_AUDIT_DATE_MISMATCH',peerSource:null,referenceSource:'odds-api-io-bet365',accountMutationRequired:false,peerDiscovery:null},result:{ready:false,nearestBlocker:'MANUAL_AUDIT_DATE_MISMATCH',picksReadyForReview:0},safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,candidateDetailsExposed:false,allMarketVariantsAnalyzed:false,configuredDateMadrid:configuredAuditDate(env)}};}
function stateRequiresDailyRollover(state={},nowMs=Date.now()){
  if(!state||typeof state!=='object'||Array.isArray(state))return true;
  if(state.version!==base.VERSION||state.initialized!==true||!Array.isArray(state.catalog))return true;
  const dateMadrid=clean(state.dateMadrid);
  if(dateMadrid&&dateMadrid!==base.madridDateKey(nowMs))return true;
  const windowEndsAt=clean(state.windowEndsAt),windowEndsAtMs=Date.parse(windowEndsAt);
  return Boolean(windowEndsAt)&&Number.isFinite(windowEndsAtMs)&&windowEndsAtMs<=nowMs;
}
function encodedLike(value,state){return typeof value==='string'?JSON.stringify(state):state;}
function staleVisibleState(state={},nowMs=Date.now()){
  const dateMadrid=base.madridDateKey(nowMs),at=new Date(nowMs).toISOString();
  return{version:state.version||VERSION,status:'pending',dateMadrid,window:{startsAt:null,endsAt:null,horizonHours:24},windowStartsAt:null,windowEndsAt:null,startedAt:null,updatedAt:at,completedAt:null,initialized:false,catalog:[],cursor:0,progress:{catalogEvents:0,examined:0,remaining:0,consensusEvents:0,batches:0},governedMarkets:[...(base.GOVERNED_PREMATCH_MARKETS||[])],analysisSummary:{},comprehensiveMarketAnalysis:{eventsAnalyzed:0,quotesAnalyzed:0,familiesAnalyzed:0,positiveValueOpportunities:0,analysisKey:ANALYSIS_KEY},marketCoverage:{},failures:{},provider:{rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:'DAILY_ROLLOVER_REQUIRED',peerSource:null,referenceSource:'odds-api-io-bet365',accountMutationRequired:false,peerDiscovery:null},peerDiscovery:null,result:{ready:false,nearestBlocker:'DAILY_ROLLOVER_REQUIRED',picksReadyForReview:0},dailyRolloverRequired:true,safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,candidateDetailsExposed:false,allMarketVariantsAnalyzed:false}};
}
function remappedStore(store,nowMs=Date.now(),{execution=false}={}){
  if(!store)return store;
  return{
    async get(key,...args){
      const target=mappedKey(key);
      let value=await store.get(target,...args);
      if((value===null||value===undefined)&&target!==key)value=await store.get(key,...args);
      if(key!==base.STATE_KEY||value===null||value===undefined)return value;
      const state=safeJson(value);
      if(!stateRequiresDailyRollover(state,nowMs))return value;
      return execution?null:encodedLike(value,staleVisibleState(state||{},nowMs));
    },
    async put(key,value,options){return store.put(mappedKey(key),value,options);}
  };
}
function runtimeEnv(env={},nowMs=Date.now(),execution=false){
  return{...env,LIVE_KV:remappedStore(env.LIVE_KV,nowMs,{execution}),BETPRO_MEMORY:remappedStore(env.BETPRO_MEMORY,nowMs,{execution})};
}
function exactCoverageSummary(state={}){
  const coverage=state?.analysisSummary?.exactConsensusCoverage||{};
  return{autoEligibleIdentities:Number(coverage.autoEligibleIdentities||0),identitiesWithBet365:Number(coverage.identitiesWithBet365||0),identitiesWithThreeCompleteBookmakers:Number(coverage.identitiesWithThreeCompleteBookmakers||0),identitiesMissingTwoPeers:Number(coverage.identitiesMissingTwoPeers||0),byFamily:coverage.byFamily||{},exactMarketIdentityRequired:true};
}
function publicManualPrematchAuditStatus(state={}){
  const status=base.publicManualPrematchAuditStatus(state);
  return{...status,comprehensiveMarketAnalysis:{...(status.comprehensiveMarketAnalysis||{}),exactConsensusCoverage:exactCoverageSummary(state)},fullMarketPeerPrefetch:state?.peerDiscovery?.fullMarketPrefetch||null,dailyRollover:{timeZone:base.MADRID_TIME_ZONE,dateMadrid:status.dateMadrid||null,required:state?.dailyRolloverRequired===true}};
}
async function readState(env={},nowMs=Date.now()){return base.readState(runtimeEnv(env,nowMs,false));}
async function writeState(env={},state={}){return base.writeState(runtimeEnv(env,Date.parse(state.updatedAt||'')||Date.now(),true),state);}
async function readAnalysis(env={},nowMs=Date.now()){return base.readAnalysis(runtimeEnv(env,nowMs,false));}
async function writeAnalysis(env={},analysis={}){return base.writeAnalysis(runtimeEnv(env,Date.now(),true),analysis);}
async function initializeState(env={},fetchImpl=fetch,nowMs=Date.now()){return base.initializeState(runtimeEnv(env,nowMs,true),fetchImpl,nowMs);}
function prefetchBatchSize(env={}){const configured=Math.floor(Number(env.BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE||base.DEFAULT_BATCH_SIZE||8));return Math.max(1,Math.min(MAX_PREFETCH_BATCH_SIZE,Number.isFinite(configured)?configured:8));}
async function prefetchCompleteMarketPeers(runtime={},state={},fetchImpl=fetch,nowMs=Date.now()){
  if(state?.status!=='pending'||!Array.isArray(state.catalog)||state.cursor>=state.catalog.length)return state;
  const batch=state.catalog.slice(state.cursor,state.cursor+prefetchBatchSize(runtime)),apiKey=clean(runtime.BETPRO_ODDS_API_IO_KEY),bookmakers=consensusBookmakers(runtime);
  if(!batch.length||!apiKey)return state;
  const telemetry={attempted:true,at:new Date(nowMs).toISOString(),requestedEvents:batch.length,bookmakers,eventsWithPayload:0,quotesAdded:0,rateLimited:false,capabilityBlocked:false,error:null};
  try{
    const result=await fetchMultiEventConsensus(apiKey,batch,bookmakers,fetchImpl),byId=new Map((Array.isArray(result.payload)?result.payload:[]).map(payload=>[clean(payload?.id),payload]).filter(([id])=>id)),enriched=[];
    state.catalog=state.catalog.map(event=>{const payload=byId.get(clean(event?.id));if(!payload)return event;telemetry.eventsWithPayload++;const allMarkets=normalizePayloadAllMarkets(payload,nowMs),odds=base.mergeAllOdds(event.odds||[],allMarkets);telemetry.quotesAdded+=Math.max(0,odds.length-(Array.isArray(event.odds)?event.odds.length:0));const next={...event,odds};enriched.push(next);return next;});
    state.marketAnalysisEvents=mergeMarketAnalysisEvents(state.marketAnalysisEvents||[],enriched);state.analysisSummary=comprehensiveAnalysis.summarizeMarketAnalysis(state.marketAnalysisEvents||[]);
  }catch(error){const reason=clean(error?.message||error);telemetry.error=reason;telemetry.rateLimited=base.rateLimitedReason(reason);telemetry.capabilityBlocked=base.capabilityReason(reason);}
  state.peerDiscovery={...(state.peerDiscovery||{}),fullMarketPrefetch:telemetry};state.updatedAt=new Date(nowMs).toISOString();await base.writeState(runtime,state);return state;
}
async function reopenRetryableState(runtime,state={},nowMs=Date.now()){
  if(state?.status==='blocked'){state.status='pending';state.capabilityBlocked=false;state.completedAt=null;state.result=null;state.updatedAt=new Date(nowMs).toISOString();await base.writeState(runtime,state);return state;}
  if(state?.status!=='rate_limited'||Date.parse(state.retryAt||'')>nowMs)return state;
  state.status=state.cursor>=state.catalog.length?'finalizing':'pending';state.rateLimited=false;state.retryAt=null;state.result=null;state.updatedAt=new Date(nowMs).toISOString();await base.writeState(runtime,state);return state;
}
async function runManualPrematchAuditStep({env={},fetchImpl=fetch,nowMs=Date.now()}={}){
  if(!manualAuditDateAllowed(env,nowMs))return{ok:true,skipped:true,reason:'manual_prematch_audit_date_mismatch',publicStatus:dateBoundAuditStatus(env,nowMs)};
  const runtime=runtimeEnv(env,nowMs,true);let state=await base.readState(runtime);
  if(!state||stateRequiresDailyRollover(state,nowMs))state=await base.initializeState(runtime,fetchImpl,nowMs);
  state=await reopenRetryableState(runtime,state,nowMs);
  if(state?.status==='pending')state=await prefetchCompleteMarketPeers(runtime,state,fetchImpl,nowMs);
  const result=await base.runManualPrematchAuditStep({env:runtime,fetchImpl,nowMs});
  return{...result,publicStatus:result?.state?publicManualPrematchAuditStatus(result.state):result?.publicStatus||null};
}

export{VERSION,STATE_KEY,ANALYSIS_KEY,ROLLOVER_STATE_KEY,ROLLOVER_ANALYSIS_KEY,AUDIT_DATE_ENV,MAX_PREFETCH_BATCH_SIZE,configuredAuditDate,manualAuditDateAllowed,dateBoundAuditStatus,stateRequiresDailyRollover,staleVisibleState,remappedStore,runtimeEnv,exactCoverageSummary,publicManualPrematchAuditStatus,readState,writeState,readAnalysis,writeAnalysis,initializeState,prefetchBatchSize,prefetchCompleteMarketPeers,reopenRetryableState,runManualPrematchAuditStep};
export default{...base,VERSION,STATE_KEY,ANALYSIS_KEY,ROLLOVER_STATE_KEY,ROLLOVER_ANALYSIS_KEY,AUDIT_DATE_ENV,MAX_PREFETCH_BATCH_SIZE,configuredAuditDate,manualAuditDateAllowed,dateBoundAuditStatus,stateRequiresDailyRollover,staleVisibleState,remappedStore,runtimeEnv,exactCoverageSummary,publicManualPrematchAuditStatus,readState,writeState,readAnalysis,writeAnalysis,initializeState,prefetchBatchSize,prefetchCompleteMarketPeers,reopenRetryableState,runManualPrematchAuditStep};