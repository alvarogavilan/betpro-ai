import * as base from './manual-prematch-market-audit-base.js';

export * from './manual-prematch-market-audit-base.js';

const VERSION='betpro-manual-prematch-market-audit-v44';
const STATE_KEY='operations:manual-prematch-market-audit:v44';
const ANALYSIS_KEY='operations:comprehensive-prematch-market-analysis:v2';

function clean(value){return String(value??'').trim();}
function safeJson(value){try{return typeof value==='string'?JSON.parse(value):value;}catch{return null;}}
function mappedKey(key){if(key===base.STATE_KEY)return STATE_KEY;if(key===base.ANALYSIS_KEY)return ANALYSIS_KEY;return key;}
function stateRequiresDailyRollover(state={},nowMs=Date.now()){
  if(!state||typeof state!=='object'||Array.isArray(state))return true;
  if(state.version!==base.VERSION||state.initialized!==true||!Array.isArray(state.catalog))return true;
  if(clean(state.dateMadrid)!==base.madridDateKey(nowMs))return true;
  const windowEndsAtMs=Date.parse(state.windowEndsAt||'');
  return !Number.isFinite(windowEndsAtMs)||windowEndsAtMs<=nowMs;
}
function remappedStore(store,nowMs=Date.now()){
  if(!store)return store;
  return{
    async get(key,...args){
      const value=await store.get(mappedKey(key),...args);
      if(key!==base.STATE_KEY||value===null||value===undefined)return value;
      return stateRequiresDailyRollover(safeJson(value),nowMs)?null:value;
    },
    async put(key,value,options){return store.put(mappedKey(key),value,options);}
  };
}
function runtimeEnv(env={},nowMs=Date.now()){
  return{...env,LIVE_KV:remappedStore(env.LIVE_KV,nowMs),BETPRO_MEMORY:remappedStore(env.BETPRO_MEMORY,nowMs)};
}
function internalState(state={}){return{...state,version:base.VERSION};}
function publicManualPrematchAuditStatus(state={}){
  const status=base.publicManualPrematchAuditStatus(state);
  return{...status,version:VERSION,dailyRollover:{timeZone:base.MADRID_TIME_ZONE,dateMadrid:status.dateMadrid||null,windowFresh:true}};
}
async function readState(env={},nowMs=Date.now()){return base.readState(runtimeEnv(env,nowMs));}
async function writeState(env={},state={}){return base.writeState(runtimeEnv(env,Date.parse(state.updatedAt||'')||Date.now()),internalState(state));}
async function readAnalysis(env={},nowMs=Date.now()){return base.readAnalysis(runtimeEnv(env,nowMs));}
async function writeAnalysis(env={},analysis={}){return base.writeAnalysis(runtimeEnv(env,Date.now()),analysis);}
async function initializeState(env={},fetchImpl=fetch,nowMs=Date.now()){return base.initializeState(runtimeEnv(env,nowMs),fetchImpl,nowMs);}
async function runManualPrematchAuditStep({env={},fetchImpl=fetch,nowMs=Date.now()}={}){
  const result=await base.runManualPrematchAuditStep({env:runtimeEnv(env,nowMs),fetchImpl,nowMs});
  return{...result,publicStatus:result?.state?publicManualPrematchAuditStatus(result.state):result?.publicStatus||null};
}

export{VERSION,STATE_KEY,ANALYSIS_KEY,stateRequiresDailyRollover,remappedStore,runtimeEnv,publicManualPrematchAuditStatus,readState,writeState,readAnalysis,writeAnalysis,initializeState,runManualPrematchAuditStep};
export default{...base,VERSION,STATE_KEY,ANALYSIS_KEY,stateRequiresDailyRollover,remappedStore,runtimeEnv,publicManualPrematchAuditStatus,readState,writeState,readAnalysis,writeAnalysis,initializeState,runManualPrematchAuditStep};