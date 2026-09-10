import * as base from './manual-prematch-market-audit-base.js';
import bet365Adapter from '../ingestion/odds-api-io-bet365-adapter.js';
import { readBet365FootballMirrorIndex } from '../ingestion/bet365-football-raw-mirror.js';

export * from './manual-prematch-market-audit-base.js';

const {fetchBet365PrematchEvents}=bet365Adapter;
const VERSION=base.VERSION;
const STATE_KEY=base.STATE_KEY;
const ANALYSIS_KEY=base.ANALYSIS_KEY;
const ROLLOVER_STATE_KEY='operations:manual-prematch-market-audit:v46';
const ROLLOVER_ANALYSIS_KEY='operations:comprehensive-prematch-market-analysis:v4';
const AUDIT_DATE_ENV='BETPRO_MANUAL_PREMATCH_AUDIT_DATE_MADRID';
const MAX_PREFETCH_BATCH_SIZE=10;
const MAX_CATALOG_EVENTS=250;
const INVENTORY_KEY='operations:bet365-full-market-inventory:latest:v1';
const MAX_PREMATCH_HORIZON_MS=24*60*60*1000;

function clean(value){return String(value??'').trim();}
function safeJson(value){try{return typeof value==='string'?JSON.parse(value):value;}catch{return null;}}
function mappedKey(key){if(key===base.STATE_KEY)return ROLLOVER_STATE_KEY;if(key===base.ANALYSIS_KEY)return ROLLOVER_ANALYSIS_KEY;return key;}
function configuredAuditDate(env={}){return clean(env?.[AUDIT_DATE_ENV]);}
function manualAuditDateAllowed(env={},nowMs=Date.now()){const configured=configuredAuditDate(env);return !configured||configured===base.madridDateKey(nowMs);}
function dateBoundAuditStatus(env={},nowMs=Date.now()){return{version:VERSION,status:'completed',dateMadrid:base.madridDateKey(nowMs),window:{startsAt:null,endsAt:null,horizonHours:24},startedAt:null,updatedAt:new Date(nowMs).toISOString(),completedAt:new Date(nowMs).toISOString(),progress:{catalogEvents:0,examined:0,remaining:0,consensusEvents:0,batches:0},governedMarkets:[...(base.GOVERNED_PREMATCH_MARKETS||[])],comprehensiveMarketAnalysis:{eventsAnalyzed:0,quotesAnalyzed:0,familiesAnalyzed:0,positiveValueOpportunities:0,analysisKey:ROLLOVER_ANALYSIS_KEY},marketCoverage:{},failures:{},provider:{rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:'MANUAL_AUDIT_DATE_MISMATCH',peerSource:null,referenceSource:'odds-api-io-bet365',accountMutationRequired:false,peerDiscovery:{disabled:true,reason:'BET365_ONLY_FULL_MARKET_INVENTORY'}},result:{ready:false,nearestBlocker:'MANUAL_AUDIT_DATE_MISMATCH',picksReadyForReview:0},safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,candidateDetailsExposed:false,allMarketVariantsAnalyzed:false,configuredDateMadrid:configuredAuditDate(env)}};}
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
  return{version:state.version||VERSION,status:'pending',dateMadrid,window:{startsAt:null,endsAt:null,horizonHours:24},windowStartsAt:null,windowEndsAt:null,startedAt:null,updatedAt:at,completedAt:null,initialized:false,catalog:[],cursor:0,progress:{catalogEvents:0,examined:0,remaining:0,consensusEvents:0,batches:0},governedMarkets:[...(base.GOVERNED_PREMATCH_MARKETS||[])],analysisSummary:{},comprehensiveMarketAnalysis:{eventsAnalyzed:0,quotesAnalyzed:0,familiesAnalyzed:0,positiveValueOpportunities:0,analysisKey:ROLLOVER_ANALYSIS_KEY},marketCoverage:{},failures:{},provider:{rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:'DAILY_ROLLOVER_REQUIRED',peerSource:null,referenceSource:'odds-api-io-bet365',accountMutationRequired:false,peerDiscovery:{disabled:true,reason:'BET365_ONLY_FULL_MARKET_INVENTORY'}},peerDiscovery:{disabled:true,reason:'BET365_ONLY_FULL_MARKET_INVENTORY'},result:{ready:false,nearestBlocker:'DAILY_ROLLOVER_REQUIRED',picksReadyForReview:0},dailyRolloverRequired:true,safety:{dryRun:true,humanReviewRequired:true,automaticBetting:false,payments:false,publicPickPublication:false,candidateDetailsExposed:false,allMarketVariantsAnalyzed:false}};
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
    async put(key,value,options){return store.put(mappedKey(key),value,options);},
    async list(options){return store.list?store.list(options):{keys:[]};}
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
  const families=state?.analysisSummary?.families||{};
  return{...status,provider:{...(status.provider||{}),peerSource:null,referenceSource:'odds-api-io-bet365',peerDiscovery:state?.peerDiscovery||{disabled:true,reason:'BET365_ONLY_FULL_MARKET_INVENTORY'}},comprehensiveMarketAnalysis:{...(status.comprehensiveMarketAnalysis||{}),analysisKey:ROLLOVER_ANALYSIS_KEY,exactConsensusCoverage:exactCoverageSummary(state),familiesAnalyzed:Object.keys(families).length,families},fullMarketPeerPrefetch:null,dailyRollover:{timeZone:base.MADRID_TIME_ZONE,dateMadrid:status.dateMadrid||null,required:state?.dailyRolloverRequired===true},inventory:{key:INVENTORY_KEY,bet365Only:true,allMarketVariantsAnalyzed:true}};
}
async function readState(env={},nowMs=Date.now()){return base.readState(runtimeEnv(env,nowMs,false));}
async function writeState(env={},state={}){return base.writeState(runtimeEnv(env,Date.parse(state.updatedAt||'')||Date.now(),true),state);}
async function readAnalysis(env={},nowMs=Date.now()){return base.readAnalysis(runtimeEnv(env,nowMs,false));}
async function writeAnalysis(env={},analysis={}){return base.writeAnalysis(runtimeEnv(env,Date.now(),true),analysis);}
async function writeInventory(env={},state={},nowMs=Date.now()){
  const kv=env?.LIVE_KV||env?.BETPRO_MEMORY;if(!kv?.put)return false;
  const events=(Array.isArray(state.marketAnalysisEvents)?state.marketAnalysisEvents:[]).map(base.compactCatalogEvent);
  const payload={version:'bet365-full-market-inventory-v1',generatedAt:new Date(nowMs).toISOString(),dateMadrid:base.madridDateKey(nowMs),source:'odds-api-io-bet365',events,analysisSummary:state.analysisSummary||{},safety:{bet365Only:true,quoteFreshnessMaxSeconds:900,humanReviewRequired:true,automaticBetting:false,publicPublication:false}};
  await kv.put(INVENTORY_KEY,JSON.stringify(payload),{expirationTtl:60*60*48});return true;
}
// 2026-09-10 (P0, CTO directive): the full-market audit must not sit idle just because
// odds-api.io's live catalog call is rate-limited -- BetPro already owns a real, independently
// populated Bet365 catalog (bet365-football-raw-mirror.js's index, filled by the football mirror
// cron) covering a real recent snapshot of upcoming Bet365 football fixtures. When the live
// catalog fetch fails, this reads that mirror index and keeps only events whose REAL stored
// startsAt still falls inside the next 24h -- never fabricating a fixture or a kickoff time, only
// reusing one already captured. If the mirror has nothing usable either, the original
// rate-limited/blocked state is preserved exactly as before (a genuine external blocker, not
// papered over).
async function cloneFirstCatalogFallback(env,nowMs){
  try{
    const index=await readBet365FootballMirrorIndex(env);
    const rows=Array.isArray(index?.events)?index.events:[];
    const withinWindow=rows.filter(row=>{
      const kickoffMs=Date.parse(row?.startsAt||'');
      return Number.isFinite(kickoffMs)&&kickoffMs>nowMs&&kickoffMs<=nowMs+MAX_PREMATCH_HORIZON_MS;
    });
    return withinWindow.map(row=>base.compactCatalogEvent({id:row.eventId,competition:row.competition,homeTeam:row.homeTeam,awayTeam:row.awayTeam,startsAt:row.startsAt,status:'scheduled'}));
  }catch{
    return [];
  }
}
async function initializeState(env={},fetchImpl=fetch,nowMs=Date.now()){
  if(!manualAuditDateAllowed(env,nowMs)){
    const status=dateBoundAuditStatus(env,nowMs);return{version:VERSION,initialized:true,status:'completed',dateMadrid:status.dateMadrid,windowStartsAt:null,windowEndsAt:null,startedAt:status.updatedAt,updatedAt:status.updatedAt,completedAt:status.updatedAt,catalog:[],total:0,cursor:0,acceptedEvents:[],marketAnalysisEvents:[],analysisSummary:{},failures:[],batches:[],rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:'MANUAL_AUDIT_DATE_MISMATCH',peerDiscovery:{disabled:true,reason:'BET365_ONLY_FULL_MARKET_INVENTORY'},result:status.result};
  }
  const at=new Date(nowMs).toISOString(),windowEndsAt=new Date(nowMs+MAX_PREMATCH_HORIZON_MS).toISOString();
  let catalog=[],rateLimited=false,capabilityBlocked=false,preflightBlocker=null,catalogSource='odds-api-io-bet365',cloneFallbackUsed=false;
  try{catalog=(await fetchBet365PrematchEvents({...env,BETPRO_ODDS_API_IO_EVENT_LIMIT:String(MAX_CATALOG_EVENTS)},fetchImpl,nowMs)).slice(0,MAX_CATALOG_EVENTS).map(base.compactCatalogEvent);}
  catch(error){
    const reason=clean(error?.message||error);
    rateLimited=base.rateLimitedReason(reason);capabilityBlocked=base.capabilityReason(reason);preflightBlocker=reason||'BET365_CATALOG_FETCH_FAILED';
    const cloneCatalog=await cloneFirstCatalogFallback(env,nowMs);
    if(cloneCatalog.length){catalog=cloneCatalog.slice(0,MAX_CATALOG_EVENTS);catalogSource='clone-first-bet365-football-raw-mirror';cloneFallbackUsed=true;rateLimited=false;capabilityBlocked=false;preflightBlocker=null;}
  }
  const state={version:VERSION,initialized:true,status:rateLimited?'rate_limited':capabilityBlocked?'blocked':catalog.length?'pending':'completed',dateMadrid:base.madridDateKey(nowMs),windowStartsAt:at,windowEndsAt,startedAt:at,updatedAt:at,completedAt:catalog.length||rateLimited||capabilityBlocked?null:at,catalog,total:catalog.length,cursor:0,acceptedEvents:[],marketAnalysisEvents:catalog,analysisSummary:{},failures:preflightBlocker?[{reason:preflightBlocker}]:[],batches:[],rateLimited,capabilityBlocked,retryAt:rateLimited?new Date(nowMs+60_000).toISOString():null,preflightBlocker,catalogSource,cloneFallbackUsed,peerDiscovery:{disabled:true,reason:'BET365_ONLY_FULL_MARKET_INVENTORY',catalogEvents:catalog.length,sourceMode:cloneFallbackUsed?'clone-first-bet365-football-raw-mirror':'odds-api-io-bet365-all-markets',fallbackMode:null,referenceSource:'odds-api-io-bet365'},result:catalog.length?null:{ready:false,nearestBlocker:preflightBlocker||'NO_BET365_PREMATCH_EVENTS_NEXT_24H',picksReadyForReview:0}};
  await base.writeState(runtimeEnv(env,nowMs,true),state);await writeInventory(env,state,nowMs);return state;
}
function prefetchBatchSize(env={}){const configured=Math.floor(Number(env.BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE||base.DEFAULT_BATCH_SIZE||8));return Math.max(1,Math.min(MAX_PREFETCH_BATCH_SIZE,Number.isFinite(configured)?configured:8));}
async function prefetchCompleteMarketPeers(runtime={},state={},fetchImpl=fetch,nowMs=Date.now()){
  void runtime;void fetchImpl;void nowMs;
  return{...state,peerDiscovery:{...(state.peerDiscovery||{}),disabled:true,reason:'BET365_ONLY_FULL_MARKET_INVENTORY'}};
}
async function reopenRetryableState(runtime,state={},nowMs=Date.now()){
  if(state?.status==='blocked'){state.status='pending';state.capabilityBlocked=false;state.completedAt=null;state.result=null;state.updatedAt=new Date(nowMs).toISOString();await base.writeState(runtime,state);return state;}
  if(state?.status!=='rate_limited'||Date.parse(state.retryAt||'')>nowMs)return state;
  state.status=state.cursor>=state.catalog.length?'finalizing':'pending';state.rateLimited=false;state.retryAt=null;state.result=null;state.updatedAt=new Date(nowMs).toISOString();await base.writeState(runtime,state);return state;
}
async function runManualPrematchAuditStep({env={},fetchImpl=fetch,nowMs=Date.now()}={}){
  if(!manualAuditDateAllowed(env,nowMs))return{ok:true,skipped:true,reason:'MANUAL_AUDIT_DATE_MISMATCH',publicStatus:dateBoundAuditStatus(env,nowMs),pipelineResult:null};
  const runtime=runtimeEnv(env,nowMs,true);
  let state=await base.readState(runtime);
  if(!state||state.version!==VERSION||state.initialized!==true||!Array.isArray(state.catalog))state=await initializeState(env,fetchImpl,nowMs);
  if(state.status==='completed')return{ok:true,skipped:false,state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};
  if(state.status==='rate_limited'&&Date.parse(state.retryAt||'')>nowMs)return{ok:true,skipped:false,state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};
  state=await reopenRetryableState(runtime,state,nowMs);
  if(state.status==='blocked'&&state.capabilityBlocked)return{ok:false,skipped:false,state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};
  if(state.status==='pending')state=await base.processBatch(runtime,state,fetchImpl,nowMs);
  state.peerDiscovery={...(state.peerDiscovery||{}),disabled:true,reason:'BET365_ONLY_FULL_MARKET_INVENTORY',sourceMode:'odds-api-io-bet365-all-markets',fallbackMode:null};
  await writeInventory(env,state,nowMs);
  if(state.status!=='finalizing')return{ok:true,skipped:false,state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult:null};
  const pipelineResult=await base.finalizePipeline(runtime,state,fetchImpl,nowMs);
  state.status='completed';state.updatedAt=new Date(nowMs).toISOString();state.completedAt=state.updatedAt;state.result={ready:!!pipelineResult.bestPick,picksReadyForReview:Number(pipelineResult?.metrics?.picksReadyForReview||0),nearestBlocker:pipelineResult.bestPick?null:base.terminalNoPickBlocker(state,pipelineResult),eventsReceived:Number(pipelineResult.eventsReceived||0),opportunitiesAccepted:Number(pipelineResult.opportunitiesAccepted||0),opportunitiesRejected:Number(pipelineResult.opportunitiesRejected||0),comprehensivePositiveValue:Number(state.analysisSummary?.positiveValueOpportunities||0)};
  await base.writeState(runtime,state);await writeInventory(env,state,nowMs);return{ok:true,skipped:false,state,publicStatus:publicManualPrematchAuditStatus(state),pipelineResult};
}
export{VERSION,STATE_KEY,ANALYSIS_KEY,ROLLOVER_STATE_KEY,ROLLOVER_ANALYSIS_KEY,INVENTORY_KEY,AUDIT_DATE_ENV,MAX_PREFETCH_BATCH_SIZE,configuredAuditDate,manualAuditDateAllowed,dateBoundAuditStatus,stateRequiresDailyRollover,staleVisibleState,remappedStore,runtimeEnv,exactCoverageSummary,publicManualPrematchAuditStatus,readState,writeState,readAnalysis,writeAnalysis,writeInventory,initializeState,prefetchBatchSize,prefetchCompleteMarketPeers,reopenRetryableState,runManualPrematchAuditStep};
export default{...base,VERSION,STATE_KEY,ANALYSIS_KEY,ROLLOVER_STATE_KEY,ROLLOVER_ANALYSIS_KEY,INVENTORY_KEY,AUDIT_DATE_ENV,MAX_PREFETCH_BATCH_SIZE,configuredAuditDate,manualAuditDateAllowed,dateBoundAuditStatus,stateRequiresDailyRollover,staleVisibleState,remappedStore,runtimeEnv,exactCoverageSummary,publicManualPrematchAuditStatus,readState,writeState,readAnalysis,writeAnalysis,writeInventory,initializeState,prefetchBatchSize,prefetchCompleteMarketPeers,reopenRetryableState,runManualPrematchAuditStep};
