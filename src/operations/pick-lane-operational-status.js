// Telemetry refresh layer. The complete operational status implementation remains
// byte-for-byte in pick-lane-operational-status-base.js.

import * as base from './pick-lane-operational-status-base.js';

export * from './pick-lane-operational-status-base.js';

const PICK_LANE_STATUS_KEY=base.PICK_LANE_STATUS_KEY;
const PICK_LANE_TELEGRAM_STATUS_KEY='scheduler:pick-lanes:telegram-status:v7';
const STATUS_VERSION='betpro-pick-lanes-status-v8';
const GENERIC_COMMITTEE_BLOCKERS=new Set(['COMMITTEE_REJECTED','COMMITTEE_APPROVAL_REQUIRED']);
const REJECTION_ONLY_BLOCKERS=new Set(['unknown_market']);

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function unique(values=[]){return [...new Set(values.map(text).filter(Boolean))].slice(0,12);}
function committeeBlockerPriority(value){
  const blocker=text(value);
  if(/^MISSING_[A-Z0-9_]+_EVIDENCE$/.test(blocker))return 0;
  if(/^COMMITTEE_VETO_[A-Z0-9_]+$/.test(blocker))return 1;
  if(GENERIC_COMMITTEE_BLOCKERS.has(blocker))return 9;
  return 2;
}
function prioritizeCommitteeBlockers(values=[]){
  return unique(values).map((value,index)=>({value,index,priority:committeeBlockerPriority(value)})).sort((left,right)=>left.priority-right.priority||left.index-right.index).map(item=>item.value);
}
function actionableBlockers(values=[]){return prioritizeCommitteeBlockers(values).filter(value=>!REJECTION_ONLY_BLOCKERS.has(value));}
function specificNearestBlocker(nearestBlocker,blockers=[]){
  const current=text(nearestBlocker);
  const actionable=actionableBlockers(blockers);
  if(GENERIC_COMMITTEE_BLOCKERS.has(current))return actionable[0]||current||null;
  if(REJECTION_ONLY_BLOCKERS.has(current)&&actionable.length)return actionable[0];
  return current||actionable[0]||null;
}
function refreshed(status){
  if(!status||typeof status!=='object')return status;
  const prematch=status.prematch&&typeof status.prematch==='object'?status.prematch:{};
  const blockers=prioritizeCommitteeBlockers(list(prematch.blockers));
  return{...status,version:STATUS_VERSION,prematch:{...prematch,blockers,nearestBlocker:specificNearestBlocker(prematch.nearestBlocker,blockers)}};
}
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
export async function readPickLaneOperationalStatus(env={}){return refreshed(await base.readPickLaneOperationalStatus(env));}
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

export{PICK_LANE_STATUS_KEY,PICK_LANE_TELEGRAM_STATUS_KEY,STATUS_VERSION,GENERIC_COMMITTEE_BLOCKERS,REJECTION_ONLY_BLOCKERS,committeeBlockerPriority,prioritizeCommitteeBlockers,actionableBlockers,specificNearestBlocker,refreshed};
export default{buildPickLaneOperationalStatus,collectPickLaneOperationalStatus,persistPickLaneOperationalStatus,readPickLaneOperationalStatus,notifyPickLaneOperationalStatus,reportPickLaneOperationalCycle};
