export * from './pick-lane-operational-status-telemetry.js';
import * as telemetry from './pick-lane-operational-status-telemetry.js';
import {privateReviewTelegramCredentials} from './private-review-telegram-sender.js';

const STATUS_NOTIFICATION_DISABLED_REASON='CEO_STATUS_TELEGRAM_DISABLED';
const STATUS_NOTIFICATION_KEY_PREFIX='scheduler:pick-lanes:prematch-status-notified:v1:';
const FORENSIC_NOTIFICATION_KEY_PREFIX='scheduler:pick-lanes:prematch-forensic-notified:v1:';
const DURABLE_PREMATCH_FORENSIC_LATEST_KEY='feed:ingestion:prematch-forensic:latest:v1';
const DURABLE_PREMATCH_FORENSIC_KEY_PREFIX='feed:ingestion:prematch-forensic:v1:';

function safeNumber(value){
  if(value===null||value===undefined||value==='')return null;
  const parsed=Number(value);
  return Number.isFinite(parsed)?parsed:null;
}
function safeText(value,max=120){const text=String(value??'').trim();return text?text.slice(0,max):null;}
function safeAggregate(row={},identityFields=[]){
  const out={};
  for(const field of identityFields){const value=safeText(row[field]);if(value!==null)out[field]=value;}
  if(Object.prototype.hasOwnProperty.call(row,'line'))out.line=safeNumber(row.line);
  if(Object.prototype.hasOwnProperty.call(row,'sampleSize'))out.sampleSize=safeNumber(row.sampleSize)??0;
  for(const field of ['avgBetProProbabilityPct','avgBet365BreakEvenProbabilityPct','avgEdgePct','avgExpectedValuePct'])out[field]=safeNumber(row[field]);
  for(const field of ['positiveEvCount','nonPositiveEvCount','modelNotEvaluatedInsufficientDataCount','modelNotEvaluatedInsufficientDataWithFetchErrorsCount','modelNotEvaluatedUnsupportedMarketCount','modelEvaluatedMarketDisagreementCount','modelEvaluatedNonPositiveCount'])out[field]=safeNumber(row[field])??0;
  out.valueLanes=Array.isArray(row.valueLanes)?row.valueLanes.map(value=>safeText(value,80)).filter(Boolean).slice(0,8):[];
  out.distinctHistoricalFetchErrors=Array.isArray(row.distinctHistoricalFetchErrors)?row.distinctHistoricalFetchErrors.map(value=>safeText(value,120)).filter(Boolean).slice(0,8):[];
  return out;
}
function safeExpectedValueDecomposition(input={}){
  const source=input?.feedResult?.expectedValueDecomposition;
  if(!source||typeof source!=='object')return null;
  const byFamily=Array.isArray(source.byFamily)?source.byFamily.slice(0,40).map(row=>safeAggregate(row,['family'])):[];
  const byLeague=Array.isArray(source.byLeague)?source.byLeague.slice(0,40).map(row=>safeAggregate(row,['league'])):[];
  const byMarketSelection=Array.isArray(source.byMarketSelection)?source.byMarketSelection.slice(0,120).map(row=>safeAggregate(row,['family','selection','period'])):[];
  if(!byFamily.length&&!byLeague.length&&!byMarketSelection.length)return null;
  return{byFamily,byLeague,byMarketSelection,selectionLevelAggregateNoCandidateIdentity:true,rawOddsExcluded:true};
}
function html(value){return String(value??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function signed(value){const n=safeNumber(value);return n===null?'N/D':`${n>0?'+':''}${n}%`;}
function pct(value){const n=safeNumber(value);return n===null?'N/D':`${n}%`;}
function prematchRunIdentity(status={}){return safeText(status?.prematch?.lastRealRunAt)||safeText(status?.lastRealPrematchRunAt)||null;}
function notificationKey(runIdentity){return runIdentity?`${STATUS_NOTIFICATION_KEY_PREFIX}${encodeURIComponent(runIdentity)}`:null;}
function forensicNotificationKey(runIdentity){return runIdentity?`${FORENSIC_NOTIFICATION_KEY_PREFIX}${encodeURIComponent(runIdentity)}`:null;}
function durablePrematchForensicKey(runIdentity){return runIdentity?`${DURABLE_PREMATCH_FORENSIC_KEY_PREFIX}${encodeURIComponent(runIdentity)}`:null;}
function reviewsReady(status={}){return safeNumber(status?.prematch?.reviewsRequested)??safeNumber(status?.prematch?.candidates)??0;}
function shouldPushRoutinePrematchNotification(status={}){return reviewsReady(status)>0;}
function positiveSelectionRows(status={}){
  const rows=Array.isArray(status?.prematch?.expectedValueDecomposition?.byMarketSelection)?status.prematch.expectedValueDecomposition.byMarketSelection:[];
  return rows.filter(row=>(safeNumber(row.positiveEvCount)??0)>0||(safeNumber(row.avgExpectedValuePct)??0)>0)
    .sort((left,right)=>(safeNumber(right.positiveEvCount)??0)-(safeNumber(left.positiveEvCount)??0)||(safeNumber(right.avgExpectedValuePct)??-Infinity)-(safeNumber(left.avgExpectedValuePct)??-Infinity))
    .slice(0,5);
}
function closestSelectionRows(status={},limit=12){
  const rows=Array.isArray(status?.prematch?.expectedValueDecomposition?.byMarketSelection)?status.prematch.expectedValueDecomposition.byMarketSelection:[];
  return rows.filter(row=>safeNumber(row.avgExpectedValuePct)!==null||safeNumber(row.avgEdgePct)!==null)
    .map(row=>safeAggregate(row,['family','selection','period']))
    .sort((left,right)=>(safeNumber(right.avgExpectedValuePct)??-Infinity)-(safeNumber(left.avgExpectedValuePct)??-Infinity)||(safeNumber(right.avgEdgePct)??-Infinity)-(safeNumber(left.avgEdgePct)??-Infinity))
    .slice(0,Math.max(1,Math.min(20,Number(limit)||12)));
}
function statusMessage(status={}){
  const prematch=status?.prematch||{},rows=positiveSelectionRows(status),run=prematchRunIdentity(status),parts=[
    '🎯 <b>BETPRO AI · REVISIÓN HUMANA PREMATCH</b>',
    '',
    `Run: <code>${html(run||'sin timestamp')}</code>`,
    `Eventos: <b>${safeNumber(prematch.eventsReceived)??0}</b> · oportunidades: <b>${safeNumber(prematch.opportunitiesAccepted)??0}</b>`,
    `Revisión humana lista: <b>${reviewsReady(status)}</b>`,
    `Bloqueo más cercano: <code>${html(safeText(prematch.nearestBlocker)||'NINGUNO')}</code>`
  ];
  if(rows.length){parts.push('','<b>Value positivo por selección/línea</b>');for(const row of rows){const line=row.line===null||row.line===undefined?'—':row.line;parts.push(`• ${html(row.family||'mercado')} · ${html(row.selection||'selección')} · línea ${html(line)} · ${html(row.period||'full_match')} · BetPro ${pct(row.avgBetProProbabilityPct)} · BE365 ${pct(row.avgBet365BreakEvenProbabilityPct)} · edge ${signed(row.avgEdgePct)} · EV ${signed(row.avgExpectedValuePct)} · n+ ${safeNumber(row.positiveEvCount)??0}`);}}
  else parts.push('','Sin filas agregadas con EV positivo en este ciclo.');
  parts.push('','Diagnóstico privado y agregado. No es una apuesta ni una publicación pública.');
  return parts.join('\n').slice(0,3900);
}
function forensicStatusMessage(status={}){
  const prematch=status?.prematch||{},run=prematchRunIdentity(status),rows=closestSelectionRows(status,12),parts=[
    '🔬 <b>BETPRO AI · FORENSE PREMATCH</b>',
    '',
    `Run: <code>${html(run||'sin timestamp')}</code>`,
    `Oportunidades vivas: <b>${safeNumber(prematch.opportunitiesAccepted)??0}</b>`,
    `Bloqueo final: <code>${html(safeText(prematch.nearestBlocker)||'NINGUNO')}</code>`,
    '',
    '<b>Más cerca de superar Value</b>'
  ];
  if(!rows.length)parts.push('No hay filas de selección/línea persistidas para este run.');
  for(const row of rows){
    const line=row.line===null||row.line===undefined?'—':row.line;
    const evaluated=safeNumber(row.modelEvaluatedNonPositiveCount)??0;
    const disagreement=safeNumber(row.modelEvaluatedMarketDisagreementCount)??0;
    const insufficient=safeNumber(row.modelNotEvaluatedInsufficientDataCount)??0;
    const unsupported=safeNumber(row.modelNotEvaluatedUnsupportedMarketCount)??0;
    parts.push(`• ${html(row.family||'mercado')} · ${html(row.selection||'selección')} · línea ${html(line)} · ${html(row.period||'full_match')} · n ${safeNumber(row.sampleSize)??0} · BetPro ${pct(row.avgBetProProbabilityPct)} · BE365 ${pct(row.avgBet365BreakEvenProbabilityPct)} · edge ${signed(row.avgEdgePct)} · EV ${signed(row.avgExpectedValuePct)} · eval− ${evaluated} · desacuerdo ${disagreement} · sin datos ${insufficient} · unsupported ${unsupported}`);
  }
  parts.push('','Lectura agregada y privada del run persistido. No expone equipos, eventId ni cuota individual; no es un pick.');
  return parts.join('\n').slice(0,3900);
}
function sensitiveKey(key){return/(?:^|_)(?:token|secret|password|authorization|api[_-]?key|credential)(?:$|_)/i.test(String(key||''));}
function sanitizeForensicValue(value,depth=0){
  if(depth>16)return'[MAX_DEPTH]';
  if(value===null||value===undefined||typeof value==='number'||typeof value==='boolean')return value;
  if(typeof value==='string')return value.length>4000?`${value.slice(0,4000)}…`:value;
  if(Array.isArray(value))return value.slice(0,1000).map(item=>sanitizeForensicValue(item,depth+1));
  if(typeof value==='object'){
    const out={};
    for(const[key,item]of Object.entries(value)){out[key]=sensitiveKey(key)?'[REDACTED]':sanitizeForensicValue(item,depth+1);}
    return out;
  }
  return String(value);
}
function durablePrematchForensicSnapshot(input={},status={}){
  const feedResult=input?.feedResult;
  if(!feedResult||typeof feedResult!=='object')return null;
  const runIdentity=prematchRunIdentity(status),feedRun=safeText(feedResult.startedAt)||safeText(feedResult.fetchedAt);
  if(!runIdentity||!feedRun||runIdentity!==feedRun)return null;
  return{version:'betpro-prematch-forensic-v1',runAt:runIdentity,persistedAt:new Date().toISOString(),private:true,noPublicDistribution:true,feedResult:sanitizeForensicValue(feedResult)};
}
async function persistDurablePrematchForensic(env={},input={},status={}){
  if(!env?.LIVE_KV?.put)return{ok:true,persisted:false,skipped:'LIVE_KV_NOT_CONFIGURED'};
  const snapshot=durablePrematchForensicSnapshot(input,status);
  if(!snapshot)return{ok:true,persisted:false,skipped:'NO_CURRENT_PREMATCH_FORENSIC_RESULT'};
  const key=durablePrematchForensicKey(snapshot.runAt),payload=JSON.stringify(snapshot);
  try{
    await env.LIVE_KV.put(key,payload);
    await env.LIVE_KV.put(DURABLE_PREMATCH_FORENSIC_LATEST_KEY,payload);
    return{ok:true,persisted:true,key,latestKey:DURABLE_PREMATCH_FORENSIC_LATEST_KEY,bytes:payload.length,runAt:snapshot.runAt};
  }catch(error){return{ok:false,persisted:false,error:'PREMATCH_DURABLE_FORENSIC_PERSIST_FAILED',detail:String(error?.message||error).slice(0,160)};}
}
async function alreadyNotified(env,key){if(!key||!env?.LIVE_KV?.get)return false;try{return Boolean(await env.LIVE_KV.get(key));}catch{return false;}}
async function markNotified(env,key){if(!key||!env?.LIVE_KV?.put)return;try{await env.LIVE_KV.put(key,'1',{expirationTtl:60*60*24*7});}catch{}}
async function sendPrivateStatus(env,message,fetchImpl=fetch){
  const credentials=privateReviewTelegramCredentials(env);
  if(!credentials?.privateDestination||!credentials.token||!credentials.chatId)return{ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED'};
  const response=await fetchImpl(`https://api.telegram.org/bot${credentials.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:credentials.chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
  let body={};try{body=await response.json();}catch{}
  return response.ok&&body?.ok===true?{ok:true,messageReceiptPresent:body?.result?.message_id!==null&&body?.result?.message_id!==undefined,chatReceiptPresent:body?.result?.chat?.id!==null&&body?.result?.chat?.id!==undefined}:{ok:false,error:'TELEGRAM_STATUS_SEND_FAILED',httpStatus:response.status,detail:safeText(body?.description,160)};
}

export async function notifyPickLaneOperationalStatus(env={},status={},options={}){
  if(options.disableStatusNotification===true)return{ok:true,notified:false,idempotent:true,skipped:STATUS_NOTIFICATION_DISABLED_REASON,privateDestination:true};
  const runIdentity=prematchRunIdentity(status),statusAt=safeText(status?.at),key=notificationKey(runIdentity);
  if(!runIdentity)return{ok:true,notified:false,idempotent:true,skipped:'NO_REAL_PREMATCH_RUN_YET',privateDestination:true};
  if(!statusAt||runIdentity!==statusAt)return{ok:true,notified:false,idempotent:true,skipped:'PREMATCH_STATUS_NOT_CURRENT_CYCLE',privateDestination:true};
  if(await alreadyNotified(env,key))return{ok:true,notified:false,idempotent:true,skipped:'PREMATCH_STATUS_ALREADY_NOTIFIED',privateDestination:true};
  const result=await sendPrivateStatus(env,statusMessage(status),options.fetchImpl||fetch);
  if(result.ok===true){await markNotified(env,key);return{...result,notified:true,idempotent:false,skipped:null,privateDestination:true};}
  return{...result,notified:false,idempotent:false,skipped:null,privateDestination:true};
}
export async function notifyLatestPrematchForensicOnce(env={},status={},options={}){
  if(options.disableStatusNotification===true)return{ok:true,notified:false,idempotent:true,skipped:STATUS_NOTIFICATION_DISABLED_REASON,privateDestination:true};
  const runIdentity=prematchRunIdentity(status),key=forensicNotificationKey(runIdentity),rows=closestSelectionRows(status,12);
  if(!runIdentity)return{ok:true,notified:false,idempotent:true,skipped:'NO_REAL_PREMATCH_RUN_YET',privateDestination:true};
  if(!rows.length)return{ok:true,notified:false,idempotent:true,skipped:'NO_PREMATCH_FORENSIC_ROWS',privateDestination:true};
  if(await alreadyNotified(env,key))return{ok:true,notified:false,idempotent:true,skipped:'PREMATCH_FORENSIC_ALREADY_NOTIFIED',privateDestination:true};
  const result=await sendPrivateStatus(env,forensicStatusMessage(status),options.fetchImpl||fetch);
  if(result.ok===true){await markNotified(env,key);return{...result,notified:true,idempotent:false,skipped:null,privateDestination:true};}
  return{...result,notified:false,idempotent:false,skipped:null,privateDestination:true};
}

export async function reportPickLaneOperationalCycle(env={},input={},options={}){
  const status=await telemetry.attachManualPrematchAudit(env,telemetry.buildPickLaneOperationalStatus(input));
  const expectedValueDecomposition=safeExpectedValueDecomposition(input);
  if(expectedValueDecomposition)status.prematch={...status.prematch,expectedValueDecomposition};
  const durableForensic=await persistDurablePrematchForensic(env,input,status);
  let persistence={ok:false,persisted:false,skipped:'NOT_ATTEMPTED'},notificationStatus=status;
  try{
    persistence=await telemetry.persistPickLaneOperationalStatus(env,status);
    if(persistence?.persisted===true){
      const merged=await telemetry.readPickLaneOperationalStatus(env);
      if(merged)notificationStatus=merged;
    }
  }catch(error){
    persistence={ok:false,persisted:false,error:'PICK_LANE_STATUS_PERSIST_FAILED',detail:String(error?.message||error).slice(0,160)};
  }
  const notification=shouldPushRoutinePrematchNotification(notificationStatus)
    ?await notifyPickLaneOperationalStatus(env,notificationStatus,options)
    :{ok:true,notified:false,idempotent:true,skipped:'PREMATCH_NO_HUMAN_REVIEW_ACTION',privateDestination:true};
  const forensic={ok:true,notified:false,idempotent:true,skipped:'PREMATCH_FORENSIC_PUSH_DISABLED',privateDestination:true};
  return{status:notificationStatus,persistence,durableForensic,notification:{ok:notification.ok===true,notified:notification.notified===true,idempotent:notification.idempotent===true,skipped:notification.skipped||null,privateDestination:true,messageReceiptPresent:notification.messageReceiptPresent===true,chatReceiptPresent:notification.chatReceiptPresent===true,error:notification.error||null},forensic:{ok:forensic.ok===true,notified:forensic.notified===true,idempotent:forensic.idempotent===true,skipped:forensic.skipped||null,privateDestination:true,messageReceiptPresent:false,chatReceiptPresent:false,error:null}};
}

export{STATUS_NOTIFICATION_DISABLED_REASON,STATUS_NOTIFICATION_KEY_PREFIX,FORENSIC_NOTIFICATION_KEY_PREFIX,DURABLE_PREMATCH_FORENSIC_LATEST_KEY,DURABLE_PREMATCH_FORENSIC_KEY_PREFIX,safeExpectedValueDecomposition,positiveSelectionRows,closestSelectionRows,statusMessage,forensicStatusMessage,prematchRunIdentity,notificationKey,forensicNotificationKey,durablePrematchForensicKey,durablePrematchForensicSnapshot,persistDurablePrematchForensic,shouldPushRoutinePrematchNotification};
export default{...telemetry.default,notifyPickLaneOperationalStatus,notifyLatestPrematchForensicOnce,reportPickLaneOperationalCycle};
