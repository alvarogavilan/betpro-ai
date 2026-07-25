import * as base from './manual-prematch-market-audit-base.js';

export * from './manual-prematch-market-audit-base.js';

const VERSION=base.VERSION;
const STATE_KEY=base.STATE_KEY;
const ANALYSIS_KEY=base.ANALYSIS_KEY;
const ROLLOVER_STATE_KEY='operations:manual-prematch-market-audit:v44';
const ROLLOVER_ANALYSIS_KEY='operations:comprehensive-prematch-market-analysis:v2';

function clean(value){return String(value??'').trim();}
function safeJson(value){try{return typeof value==='string'?JSON.parse(value):value;}catch{return null;}}
function mappedKey(key){if(key===base.STATE_KEY)return ROLLOVER_STATE_KEY;if(key===base.ANALYSIS_KEY)return ROLLOVER_ANALYSIS_KEY;return key;}
function stateRequiresDailyRollover(state={},nowMs=Date.now()){
  if(!state||typeof state!=='object'||Array.isArray(state))return true;
  if(state.version!==base.VERSION||state.initialized!==true||!Array.isArray(state.catalog))return true;
  const dateMadrid=clean(state.dateMadrid);
  if(dateMadrid&&dateMadrid!==base.madridDateKey(nowMs))return true;
  const windowEndsAt=clean(state.windowEndsAt),windowEndsAtMs=Date.parse(windowEndsAt);
  return Boolean(windowEndsAt)&&Number.isFinite(windowEndsAtMs)&&windowEndsAtMs<=nowMs;
}
function encodedLike(value,state){return typeof value==='string'?JSON.stringify(state):state;}
function staleVisibleState(state={}){return{...state,status:'pending',initialized:false,completedAt:null,result:null,dailyRolloverRequired:true};}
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
      return execution?null:encodedLike(value,staleVisibleState(state||{}));
    },
    async put(key,value,options){return store.put(mappedKey(key),value,options);}
  };
}
function runtimeEnv(env={},nowMs=Date.now(),execution=false){
  return{...env,LIVE_KV:remappedStore(env.LIVE_KV,nowMs,{execution}),BETPRO_MEMORY:remappedStore(env.BETPRO_MEMORY,nowMs,{execution})};
}
function publicManualPrematchAuditStatus(state={}){
  const status=base.publicManualPrematchAuditStatus(state);
  return{...status,dailyRollover:{timeZone:base.MADRID_TIME_ZONE,dateMadrid:status.dateMadrid||null,required:state?.dailyRolloverRequired===true}};
}
async function readState(env={},nowMs=Date.now()){return base.readState(runtimeEnv(env,nowMs,false));}
async function writeState(env={},state={}){return base.writeState(runtimeEnv(env,Date.parse(state.updatedAt||'')||Date.now(),true),state);}
async function readAnalysis(env={},nowMs=Date.now()){return base.readAnalysis(runtimeEnv(env,nowMs,false));}
async function writeAnalysis(env={},analysis={}){return base.writeAnalysis(runtimeEnv(env,Date.now(),true),analysis);}
async function initializeState(env={},fetchImpl=fetch,nowMs=Date.now()){return base.initializeState(runtimeEnv(env,nowMs,true),fetchImpl,nowMs);}
async function runManualPrematchAuditStep({env={},fetchImpl=fetch,nowMs=Date.now()}={}){
  const result=await base.runManualPrematchAuditStep({env:runtimeEnv(env,nowMs,true),fetchImpl,nowMs});
  return{...result,publicStatus:result?.state?publicManualPrematchAuditStatus(result.state):result?.publicStatus||null};
}

export{VERSION,STATE_KEY,ANALYSIS_KEY,ROLLOVER_STATE_KEY,ROLLOVER_ANALYSIS_KEY,stateRequiresDailyRollover,remappedStore,runtimeEnv,publicManualPrematchAuditStatus,readState,writeState,readAnalysis,writeAnalysis,initializeState,runManualPrematchAuditStep};
export default{...base,VERSION,STATE_KEY,ANALYSIS_KEY,ROLLOVER_STATE_KEY,ROLLOVER_ANALYSIS_KEY,stateRequiresDailyRollover,remappedStore,runtimeEnv,publicManualPrematchAuditStatus,readState,writeState,readAnalysis,writeAnalysis,initializeState,runManualPrematchAuditStep};