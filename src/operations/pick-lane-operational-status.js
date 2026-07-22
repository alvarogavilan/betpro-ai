// Telemetry refresh layer. The complete operational status implementation remains
// byte-for-byte in pick-lane-operational-status-base.js.

import * as base from './pick-lane-operational-status-base.js';

export * from './pick-lane-operational-status-base.js';

const PICK_LANE_STATUS_KEY=base.PICK_LANE_STATUS_KEY;
const PICK_LANE_TELEGRAM_STATUS_KEY='scheduler:pick-lanes:telegram-status:v4';
const STATUS_VERSION='betpro-pick-lanes-status-v5';

function refreshed(status){return status&&typeof status==='object'?{...status,version:STATUS_VERSION}:status;}
function remappedStore(store){
  if(!store)return store;
  return{
    get:key=>store.get(key===base.PICK_LANE_TELEGRAM_STATUS_KEY?PICK_LANE_TELEGRAM_STATUS_KEY:key),
    put:(key,value,options)=>store.put(key===base.PICK_LANE_TELEGRAM_STATUS_KEY?PICK_LANE_TELEGRAM_STATUS_KEY:key,value,options)
  };
}

export function buildPickLaneOperationalStatus(input={}){return refreshed(base.buildPickLaneOperationalStatus(input));}
export async function collectPickLaneOperationalStatus(env={},options={}){return refreshed(await base.collectPickLaneOperationalStatus(env,options));}
export async function persistPickLaneOperationalStatus(env={},status={}){return base.persistPickLaneOperationalStatus(env,refreshed(status));}
export async function readPickLaneOperationalStatus(env={}){return base.readPickLaneOperationalStatus(env);}
export function pickLaneOperationalSignature(status={}){return base.pickLaneOperationalSignature(refreshed(status));}
export function buildPickLaneOperationalTelegramMessage(status={}){return base.buildPickLaneOperationalTelegramMessage(refreshed(status));}
export async function notifyPickLaneOperationalStatus(env={},status={},options={}){
  return base.notifyPickLaneOperationalStatus({...env,LIVE_KV:remappedStore(env.LIVE_KV)},refreshed(status),options);
}
export async function reportPickLaneOperationalCycle(env={},input={},options={}){
  const status=buildPickLaneOperationalStatus(input);
  let persistence={ok:false,persisted:false,skipped:'NOT_ATTEMPTED'};
  let notification={ok:false,notified:false,skipped:'NOT_ATTEMPTED'};
  try{persistence=await persistPickLaneOperationalStatus(env,status);}catch(error){persistence={ok:false,persisted:false,error:'PICK_LANE_STATUS_PERSIST_FAILED',detail:String(error?.message||error).slice(0,160)};}
  try{notification=await notifyPickLaneOperationalStatus(env,status,options);}catch(error){notification={ok:false,notified:false,error:'PICK_LANE_TELEGRAM_STATUS_FAILED',detail:String(error?.message||error).slice(0,160)};}
  return{status,persistence,notification:{ok:notification.ok,notified:notification.notified===true,idempotent:notification.idempotent===true,skipped:notification.skipped||null,messageReceiptPresent:notification.messageId!==null&&notification.messageId!==undefined,chatReceiptPresent:notification.chatId!==null&&notification.chatId!==undefined,error:notification.error||null}};
}

export{PICK_LANE_STATUS_KEY,PICK_LANE_TELEGRAM_STATUS_KEY,STATUS_VERSION};
export default{buildPickLaneOperationalStatus,collectPickLaneOperationalStatus,persistPickLaneOperationalStatus,readPickLaneOperationalStatus,notifyPickLaneOperationalStatus,reportPickLaneOperationalCycle};
