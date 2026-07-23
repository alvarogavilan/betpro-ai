// Telemetry refresh layer. The complete operational status implementation remains
// byte-for-byte in pick-lane-operational-status-base.js.

import * as base from './pick-lane-operational-status-base.js';
import { readState as readManualPrematchAuditState, publicManualPrematchAuditStatus } from './manual-prematch-market-audit.js';

export * from './pick-lane-operational-status-base.js';

const PICK_LANE_STATUS_KEY=base.PICK_LANE_STATUS_KEY;
const PICK_LANE_TELEGRAM_STATUS_KEY='scheduler:pick-lanes:telegram-status:v9';
const STATUS_VERSION='betpro-pick-lanes-status-v11';
const GENERIC_COMMITTEE_BLOCKERS=new Set(['COMMITTEE_REJECTED','COMMITTEE_APPROVAL_REQUIRED']);
const REJECTION_ONLY_BLOCKERS=new Set(['unknown_market']);

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function number(value,fallback=0){const parsed=Number(value);return Number.isFinite(parsed)?parsed:fallback;}
function unique(values=[]){return [...new Set(values.map(text).filter(Boolean))].slice(0,12);}
function privateTelegramCredentials(env={}){const alertToken=text(env.BETPRO_ALERT_BOT_TOKEN),alertChatId=text(env.BETPRO_ALERT_CHAT_ID),canonicalToken=text(env.TELEGRAM_BOT_TOKEN),canonicalChatId=text(env.TELEGRAM_CHAT_ID);if(alertToken&&alertChatId)return{token:alertToken,chatId:alertChatId};if(canonicalToken&&canonicalChatId)return{token:canonicalToken,chatId:canonicalChatId};return{token:alertToken||canonicalToken,chatId:alertChatId||canonicalChatId};}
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
function diagnosticReason(value){
  const reason=text(value);
  if(!reason)return null;
  if(/429|rate.?limit|too many requests/i.test(reason))return'ODDS_API_IO_RATE_LIMITED';
  return reason.replace(/^Error:\s*/,'').slice(0,100);
}
function liveVerificationDiagnostics(input={}){
  const live=object(input?.governedCycle?.live),scan=object(live.scan),verification=object(scan.bet365Verification),automatic=object(verification.automaticFeed),diagnostics=object(automatic.diagnostics),matches=list(diagnostics.matches),events=list(scan.events),statistics=object(scan.matchedStatisticsRecovery);
  const fixturesReceived=number(scan.liveFixturesReceived);
  const catalogEvents=number(diagnostics.catalogEvents);
  const matchedFixtures=matches.filter(item=>item?.matched===true).length;
  const payloadFixtures=number(verification.payloadFixturesReceived);
  const statisticsRecovered=list(statistics.recoveredFixtureIds).length;
  const blockers=[];
  const automaticError=diagnosticReason(automatic.error);
  if(automaticError)blockers.push(automaticError);
  if(diagnostics.suppressedByCooldown===true||diagnostics.cooldown)blockers.push(text(diagnostics?.cooldown?.reason)||'ODDS_API_IO_RATE_LIMITED');
  if(fixturesReceived>0&&automatic.attempted===true&&catalogEvents===0)blockers.push('BET365_LIVE_CATALOG_EMPTY');
  if(catalogEvents>0){
    blockers.push(...matches.filter(item=>item?.matched!==true).map(item=>text(item?.reason)||'BET365_LIVE_EVENT_NOT_FOUND'));
    blockers.push(...matches.filter(item=>item?.matched===true&&item?.bet365Payload!==true).map(item=>diagnosticReason(item?.reason)||'BET365_LIVE_PAYLOAD_FETCH_FAILED'));
  }
  if(fixturesReceived>0&&automatic.attempted===true&&payloadFixtures===0)blockers.push('BET365_LIVE_PAYLOAD_MISSING');
  if(number(statistics.eligibleFixtures)>0&&statisticsRecovered===0){
    const statisticFailures=list(statistics.failed).map(item=>text(item?.error));
    blockers.push(statisticFailures.some(reason=>/429|rate.?limit|too many requests/i.test(reason))?'API_FOOTBALL_RATE_LIMITED':'LIVE_STATS_MISSING');
  }
  blockers.push(...events.flatMap(event=>[...list(event?.radar?.blockers),text(event?.radar?.marketCoverage?.blocker)]));
  blockers.push(text(scan?.marketCoverage?.blocker));
  return{blockers:unique(blockers),catalogEvents,queryTargets:matches.length,matchedFixtures,payloadFixtures,statisticsRecovered};
}
function refreshed(status,input={}){
  if(!status||typeof status!=='object')return status;
  const prematch=status.prematch&&typeof status.prematch==='object'?status.prematch:{};
  const prematchBlockers=prioritizeCommitteeBlockers(list(prematch.blockers));
  const live=status.live&&typeof status.live==='object'?status.live:{};
  const hasCycleDiagnostics=Boolean(input?.governedCycle?.live?.scan);
  const diagnostics=hasCycleDiagnostics?liveVerificationDiagnostics(input):{blockers:[],catalogEvents:number(live.bet365CatalogEvents),queryTargets:number(live.bet365QueryTargets),matchedFixtures:number(live.bet365MatchedFixtures),payloadFixtures:number(live.bet365PayloadFixtures),statisticsRecovered:number(live.statisticsRecovered)};
  const liveBlockers=unique([...diagnostics.blockers,...list(live.blockers)]);
  const replaceGeneric=list(live.providerErrors).length===0&&number(live.fixturesReceived)>0&&number(live.verifiedCandidates)===0&&diagnostics.blockers.length>0;
  return{
    ...status,
    version:STATUS_VERSION,
    prematch:{...prematch,blockers:prematchBlockers,nearestBlocker:specificNearestBlocker(prematch.nearestBlocker,prematchBlockers)},
    live:{
      ...live,
      blockers:liveBlockers,
      nearestBlocker:replaceGeneric?diagnostics.blockers[0]:(live.nearestBlocker||liveBlockers[0]||null),
      bet365CatalogEvents:diagnostics.catalogEvents,
      bet365QueryTargets:diagnostics.queryTargets,
      bet365MatchedFixtures:diagnostics.matchedFixtures,
      bet365PayloadFixtures:diagnostics.payloadFixtures,
      statisticsRecovered:diagnostics.statisticsRecovered
    }
  };
}
async function attachManualPrematchAudit(env={},status={}){
  let state=null;
  try{state=await readManualPrematchAuditState(env);}catch{}
  if(!state)return status;
  return{...status,manualPrematchAudit:publicManualPrematchAuditStatus(state)};
}
function manualAuditLine(status={}){
  const audit=object(status.manualPrematchAudit);
  if(!text(audit.status))return null;
  const progress=object(audit.progress),provider=object(audit.provider),result=object(audit.result),peers=object(provider.peerDiscovery);
  const blocker=text(result.nearestBlocker)||(provider.rateLimited===true?'RATE_LIMITED':provider.capabilityBlocked===true?'CAPABILITY_BLOCKED':'NINGUNO');
  return`Auditor PRE: estado ${text(audit.status)} · fecha ${text(audit.dateMadrid)||'-'} · catálogo ${number(progress.catalogEvents)} · pares activos ${number(peers.activeEvents)} · unidos ${number(peers.matchedEvents)} · con 2+ casas ${number(peers.eventsWithTwoPeers)} · examinados ${number(progress.examined)} · restantes ${number(progress.remaining)} · consenso ${number(progress.consensusEvents)} · bloqueo ${blocker}`;
}
function manualAuditSignature(status={}){
  const audit=object(status.manualPrematchAudit),progress=object(audit.progress),provider=object(audit.provider),result=object(audit.result),peers=object(provider.peerDiscovery);
  if(!text(audit.status))return null;
  return{version:text(audit.version),status:text(audit.status),dateMadrid:text(audit.dateMadrid)||null,catalogEvents:number(progress.catalogEvents),activeEvents:number(peers.activeEvents),matchedEvents:number(peers.matchedEvents),eventsWithTwoPeers:number(peers.eventsWithTwoPeers),maxCompletePeers:number(peers.maxCompletePeers),examined:number(progress.examined),remaining:number(progress.remaining),consensusEvents:number(progress.consensusEvents),rateLimited:provider.rateLimited===true,capabilityBlocked:provider.capabilityBlocked===true,nearestBlocker:text(result.nearestBlocker)||null,picksReadyForReview:number(result.picksReadyForReview)};
}
function remappedStore(store){
  if(!store)return store;
  return{
    get:key=>store.get(key===base.PICK_LANE_TELEGRAM_STATUS_KEY?PICK_LANE_TELEGRAM_STATUS_KEY:key),
    put:(key,value,options)=>store.put(key===base.PICK_LANE_TELEGRAM_STATUS_KEY?PICK_LANE_TELEGRAM_STATUS_KEY:key,value,options)
  };
}
function liveLine(status={}){
  const live=object(status.live);
  return`LIVE: ejecutado ${live.attempted?'sí':'no'} · partidos ${number(live.fixturesReceived)} · analizados ${number(live.eventsAnalyzed)} · catálogo Bet365 ${number(live.bet365CatalogEvents)} · emparejados ${number(live.bet365MatchedFixtures)}/${number(live.bet365QueryTargets)} · payloads ${number(live.bet365PayloadFixtures)} · stats ${number(live.statisticsRecovered)} · verificados ${number(live.verifiedCandidates)} · revisión ${number(live.reviewsRequested)} · recibos ${number(live.verifiedReceipts)} · bloqueo ${text(live.nearestBlocker)||'NINGUNO'}`;
}

export function buildPickLaneOperationalStatus(input={}){return refreshed(base.buildPickLaneOperationalStatus(input),input);}
export async function collectPickLaneOperationalStatus(env={},options={}){return attachManualPrematchAudit(env,refreshed(await base.collectPickLaneOperationalStatus(env,options)));}
export async function persistPickLaneOperationalStatus(env={},status={}){return base.persistPickLaneOperationalStatus(env,refreshed(status));}
export async function readPickLaneOperationalStatus(env={}){return attachManualPrematchAudit(env,refreshed(await base.readPickLaneOperationalStatus(env)));}
export function pickLaneOperationalSignature(status={}){const current=refreshed(status);return JSON.stringify({base:base.pickLaneOperationalSignature(current),manualPrematchAudit:manualAuditSignature(current)});}
export function buildPickLaneOperationalTelegramMessage(status={}){
  const current=refreshed(status);
  const lines=base.buildPickLaneOperationalTelegramMessage(current).split('\n');
  const index=lines.findIndex(line=>line.startsWith('LIVE:'));
  if(index>=0)lines[index]=liveLine(current);
  const auditLine=manualAuditLine(current);
  if(auditLine)lines.push(auditLine);
  return lines.join('\n');
}
export async function notifyPickLaneOperationalStatus(env={},status={},options={}){
  const current=await attachManualPrematchAudit(env,refreshed(status)),store=remappedStore(env.LIVE_KV),credentials=privateTelegramCredentials(env),fetchImpl=options.fetchImpl||globalThis.fetch;
  if(!store?.get||!store?.put)return{ok:true,notified:false,skipped:'LIVE_KV_REQUIRED'};
  if(!credentials.token||!credentials.chatId)return{ok:true,notified:false,skipped:'PRIVATE_TELEGRAM_NOT_CONFIGURED'};
  const signature=pickLaneOperationalSignature(current),previousRaw=await store.get(base.PICK_LANE_TELEGRAM_STATUS_KEY);
  if(previousRaw){try{if(JSON.parse(previousRaw)?.signature===signature)return{ok:true,notified:false,idempotent:true};}catch{}}
  try{
    const response=await fetchImpl(`https://api.telegram.org/bot${credentials.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:credentials.chatId,text:buildPickLaneOperationalTelegramMessage(current),disable_web_page_preview:true})});
    let payload=null;try{payload=await response.json();}catch{}
    if(!response.ok||payload?.ok!==true)return{ok:false,notified:false,error:'PICK_LANE_TELEGRAM_STATUS_FAILED',httpStatus:number(response.status)};
    const receipt={signature,at:current.at||new Date().toISOString(),messageId:payload?.result?.message_id??null,chatId:String(payload?.result?.chat?.id??credentials.chatId)};
    await store.put(base.PICK_LANE_TELEGRAM_STATUS_KEY,JSON.stringify(receipt),{expirationTtl:60*60*24*90});
    return{ok:true,notified:true,messageId:receipt.messageId,chatId:receipt.chatId};
  }catch(error){return{ok:false,notified:false,error:'PICK_LANE_TELEGRAM_STATUS_FAILED',detail:text(error?.message||error).slice(0,160)};}
}
export async function reportPickLaneOperationalCycle(env={},input={},options={}){
  const status=await attachManualPrematchAudit(env,buildPickLaneOperationalStatus(input));
  let persistence={ok:false,persisted:false,skipped:'NOT_ATTEMPTED'};
  let notification={ok:false,notified:false,skipped:'NOT_ATTEMPTED'};
  try{persistence=await persistPickLaneOperationalStatus(env,status);}catch(error){persistence={ok:false,persisted:false,error:'PICK_LANE_STATUS_PERSIST_FAILED',detail:String(error?.message||error).slice(0,160)};}
  try{notification=await notifyPickLaneOperationalStatus(env,status,options);}catch(error){notification={ok:false,notified:false,error:'PICK_LANE_TELEGRAM_STATUS_FAILED',detail:String(error?.message||error).slice(0,160)};}
  return{status,persistence,notification:{ok:notification.ok,notified:notification.notified===true,idempotent:notification.idempotent===true,skipped:notification.skipped||null,messageReceiptPresent:notification.messageId!==null&&notification.messageId!==undefined,chatReceiptPresent:notification.chatId!==null&&notification.chatId!==undefined,error:notification.error||null}};
}

export{PICK_LANE_STATUS_KEY,PICK_LANE_TELEGRAM_STATUS_KEY,STATUS_VERSION,GENERIC_COMMITTEE_BLOCKERS,REJECTION_ONLY_BLOCKERS,committeeBlockerPriority,prioritizeCommitteeBlockers,actionableBlockers,specificNearestBlocker,diagnosticReason,liveVerificationDiagnostics,refreshed,attachManualPrematchAudit,manualAuditLine,manualAuditSignature,liveLine};
export default{buildPickLaneOperationalStatus,collectPickLaneOperationalStatus,persistPickLaneOperationalStatus,readPickLaneOperationalStatus,notifyPickLaneOperationalStatus,reportPickLaneOperationalCycle};
