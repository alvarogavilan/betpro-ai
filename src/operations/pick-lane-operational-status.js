const PICK_LANE_STATUS_KEY='scheduler:pick-lanes:last:v1';
const PICK_LANE_TELEGRAM_STATUS_KEY='scheduler:pick-lanes:telegram-status:v1';
const STATUS_VERSION='betpro-pick-lanes-status-v1';

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function unique(values=[]){return [...new Set(values.map(text).filter(Boolean))].slice(0,12);}
function receiptPresent(result={}){return result?.reviewRequested===true&&result?.messageId!==null&&result?.messageId!==undefined&&result?.chatId!==null&&result?.chatId!==undefined;}
function blockersFromResults(entries=[]){return unique(entries.flatMap(entry=>list(entry?.result?.blockers)));}
function privateTelegramCredentials(env={}){const alertToken=text(env.BETPRO_ALERT_BOT_TOKEN),alertChatId=text(env.BETPRO_ALERT_CHAT_ID),canonicalToken=text(env.TELEGRAM_BOT_TOKEN),canonicalChatId=text(env.TELEGRAM_CHAT_ID);if(alertToken&&alertChatId)return{token:alertToken,chatId:alertChatId};if(canonicalToken&&canonicalChatId)return{token:canonicalToken,chatId:canonicalChatId};return{token:alertToken||canonicalToken,chatId:alertChatId||canonicalChatId};}
function providerErrors(live={}){return unique(list(live?.scan?.providerErrors).map(item=>typeof item==='string'?item:item?.error||item?.scope));}
function combinationReceipt(combination={}){const body=combination?.review?.body||{};return body?.messageId!==null&&body?.messageId!==undefined&&body?.chatId!==null&&body?.chatId!==undefined;}

export function buildPickLaneOperationalStatus({schedulerResult={},governedCycle={},privateReviewSummary={},nowMs=Date.now()}={}){
  const prematch=list(governedCycle?.prematch),live=governedCycle?.live||{},liveResults=list(live.results),combination=governedCycle?.combination||{};
  const prematchReceipts=prematch.filter(entry=>receiptPresent(entry?.result)).length;
  const liveReceipts=liveResults.filter(entry=>receiptPresent(entry?.result)).length;
  const combinationReviewRequested=combination?.review?.body?.ok===true;
  return{
    ok:true,
    version:STATUS_VERSION,
    at:new Date(nowMs).toISOString(),
    scheduler:{skipped:schedulerResult?.skipped===true,reason:text(schedulerResult?.reason)||null,source:text(schedulerResult?.source)||null,status:text(schedulerResult?.status)||null,providerError:text(schedulerResult?.metrics?.providerError)||null},
    prematch:{candidates:Number(governedCycle?.metrics?.prematchCandidates??prematch.length??0),reviewsRequested:Number(governedCycle?.metrics?.prematchReviewsRequested??prematch.filter(entry=>entry?.result?.reviewRequested===true).length),verifiedReceipts:prematchReceipts,failed:prematch.filter(entry=>entry?.result?.ok===false).length,blockers:blockersFromResults(prematch)},
    live:{enabled:live?.enabled===true,attempted:live?.attempted===true,fixturesReceived:Number(live?.scan?.liveFixturesReceived||0),eventsAnalyzed:Number(live?.scan?.eventsAnalyzed||0),verifiedCandidates:Number(live?.scan?.verifiedCandidates||0),picksReady:Number(live?.scan?.picksReady||0),reviewsRequested:Number(governedCycle?.metrics?.liveReviewsRequested??liveResults.filter(entry=>entry?.result?.reviewRequested===true).length),verifiedReceipts:liveReceipts,blocked:Number(governedCycle?.metrics?.liveBlocked??list(live.blocked).length),blockers:unique(list(live.blocked).flatMap(item=>list(item?.blockers))),providerErrors:providerErrors(live)},
    combination:{enabled:combination?.enabled===true,attempted:combination?.attempted===true,reviewRequested:combinationReviewRequested,verifiedReceipt:combinationReceipt(combination),blockers:unique(combination?.blockers),legCount:Array.isArray(combination?.recordIds)?combination.recordIds.length:0},
    overall:{reviewRequested:Number(privateReviewSummary?.reviewRequested||0),verifiedReceipts:Number(privateReviewSummary?.verifiedReceipts||0),failed:Number(privateReviewSummary?.failed||0)},
    safety:{readOnly:true,candidateDetailsExposed:false,telegramIdsExposed:false,oddsExposed:false,publishes:false,automaticBetting:false,payments:false,humanReviewRequired:true}
  };
}

async function readJsonKey(store,key){if(!store?.get)return null;try{const raw=await store.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function verifiedReviewStatus(status={}){return status?.reviewRequested===true&&status?.messageReceiptPresent===true&&status?.chatReceiptPresent===true;}
function combinationTelegramReceipt(combination={}){const telegram=combination?.telegram||combination?.review||{};return telegram?.reviewMessageId!==null&&telegram?.reviewMessageId!==undefined&&telegram?.reviewChatId!==null&&telegram?.reviewChatId!==undefined;}

export async function collectPickLaneOperationalStatus(env={},options={}){
  const store=env.LIVE_KV;
  if(!store?.get)return null;
  const [schedulerState,currentReview,firstVerified,feedCache,combinationPointer]=await Promise.all([
    readJsonKey(store,'scheduler:state:v1'),
    readJsonKey(store,'scheduler:private-review:last:v1'),
    readJsonKey(store,'scheduler:private-review:first-verified:v1'),
    readJsonKey(store,'feed:ingestion:last-preview:v1'),
    readJsonKey(store,'betpro:shadow:combinations:latest')
  ]);
  let combination=null;
  if(combinationPointer?.key)combination=await readJsonKey(store,combinationPointer.key);
  const liveStage=text(currentReview?.stage)==='live_review_cycle';
  const currentReceipt=verifiedReviewStatus(currentReview);
  const feedCandidates=Array.isArray(feedCache?.picks)?feedCache.picks.length:Number(schedulerState?.metrics?.picksReadyForReview||0);
  return{
    ok:true,
    version:STATUS_VERSION,
    at:new Date(Number.isFinite(options.nowMs)?options.nowMs:Date.now()).toISOString(),
    scheduler:{skipped:Boolean(schedulerState?.deduplication?.skippedUnchanged),reason:null,source:text(schedulerState?.source)||null,status:text(schedulerState?.status)||null,providerError:text(schedulerState?.metrics?.providerError)||null},
    prematch:{candidates:Number(feedCandidates||0),reviewsRequested:!liveStage&&currentReview?.reviewRequested===true?1:0,verifiedReceipts:!liveStage&&currentReceipt?1:0,failed:!liveStage&&currentReview?.ok===false?1:0,blockers:!liveStage?unique(currentReview?.blockers):[]},
    live:{enabled:String(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED||'').toLowerCase()==='true',attempted:liveStage&&currentReview?.attempted===true,fixturesReceived:0,eventsAnalyzed:0,verifiedCandidates:0,picksReady:0,reviewsRequested:liveStage&&currentReview?.reviewRequested===true?1:0,verifiedReceipts:liveStage&&currentReceipt?1:0,blocked:liveStage&&list(currentReview?.blockers).length?1:0,blockers:liveStage?unique(currentReview?.blockers):[],providerErrors:[]},
    combination:{enabled:String(env.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED||'').toLowerCase()==='true',attempted:Boolean(combination),reviewRequested:combination?.state==='COMBINATION_PENDING_HUMAN_REVIEW'||combination?.telegram?.reviewRequested===true,verifiedReceipt:combinationTelegramReceipt(combination),blockers:[],legCount:Number(combination?.legCount||0)},
    overall:{reviewRequested:currentReview?.reviewRequested===true?1:0,verifiedReceipts:currentReceipt?1:0,failed:currentReview?.ok===false?1:0},
    proof:{verifiedPrivateReceiptEver:verifiedReviewStatus(firstVerified)},
    safety:{readOnly:true,candidateDetailsExposed:false,telegramIdsExposed:false,oddsExposed:false,publishes:false,automaticBetting:false,payments:false,humanReviewRequired:true}
  };
}

export async function persistPickLaneOperationalStatus(env={},status={}){if(!env?.LIVE_KV?.put)return{ok:false,persisted:false,skipped:'LIVE_KV_REQUIRED'};await env.LIVE_KV.put(PICK_LANE_STATUS_KEY,JSON.stringify(status),{expirationTtl:60*60*24*30});return{ok:true,persisted:true};}
export async function readPickLaneOperationalStatus(env={}){if(!env?.LIVE_KV?.get)return null;try{const raw=await env.LIVE_KV.get(PICK_LANE_STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
export function pickLaneOperationalSignature(status={}){return JSON.stringify({scheduler:status.scheduler,prematch:status.prematch,live:status.live,combination:status.combination,overall:status.overall});}
function laneLine(label,lane={}){const blockers=unique(lane.blockers);return `${label}: candidatos ${Number(lane.candidates??lane.verifiedCandidates??0)} · revisión ${Number(lane.reviewsRequested||0)} · recibos ${Number(lane.verifiedReceipts||0)}${blockers.length?` · bloqueo ${blockers.slice(0,3).join(', ')}`:''}`;}
export function buildPickLaneOperationalTelegramMessage(status={}){
  const verified=Number(status?.overall?.verifiedReceipts||0)>0||Number(status?.prematch?.verifiedReceipts||0)>0||Number(status?.live?.verifiedReceipts||0)>0||status?.combination?.verifiedReceipt===true;
  const title=verified?'✅ BETPRO AI — PICK ENTREGADO':'⚙️ BETPRO AI — ESTADO REAL DE PICKS';
  const combination=status?.combination||{};
  const combinationLine=`Combinada: ${combination.reviewRequested?'enviada a revisión':combination.attempted?'intentada':'pendiente'}${list(combination.blockers).length?` · bloqueo ${list(combination.blockers).slice(0,3).join(', ')}`:''}`;
  return [title,laneLine('Prematch',status?.prematch||{}),laneLine('LIVE',status?.live||{}),combinationLine,status?.scheduler?.providerError?`Proveedor: ${text(status.scheduler.providerError)}`:'Proveedor: sin error registrado',verified?'Existe al menos un recibo privado real en este ciclo.':'No se ha enviado ningún pick que no supere todos los filtros.'].join('\n');
}

export async function notifyPickLaneOperationalStatus(env={},status={},options={}){
  const store=env.LIVE_KV,credentials=privateTelegramCredentials(env),fetchImpl=options.fetchImpl||globalThis.fetch;
  if(!store?.get||!store?.put)return{ok:true,notified:false,skipped:'LIVE_KV_REQUIRED'};
  if(!credentials.token||!credentials.chatId)return{ok:true,notified:false,skipped:'PRIVATE_TELEGRAM_NOT_CONFIGURED'};
  const signature=pickLaneOperationalSignature(status),previousRaw=await store.get(PICK_LANE_TELEGRAM_STATUS_KEY);
  if(previousRaw){try{if(JSON.parse(previousRaw)?.signature===signature)return{ok:true,notified:false,idempotent:true};}catch{}}
  const response=await fetchImpl(`https://api.telegram.org/bot${credentials.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:credentials.chatId,text:buildPickLaneOperationalTelegramMessage(status),disable_web_page_preview:true})});
  let payload=null;try{payload=await response.json();}catch{}
  if(!response.ok||payload?.ok!==true)return{ok:false,notified:false,error:'PICK_LANE_TELEGRAM_STATUS_FAILED',httpStatus:Number(response.status||0)};
  const receipt={signature,at:status.at||new Date().toISOString(),messageId:payload?.result?.message_id??null,chatId:String(payload?.result?.chat?.id??credentials.chatId)};
  await store.put(PICK_LANE_TELEGRAM_STATUS_KEY,JSON.stringify(receipt),{expirationTtl:60*60*24*90});
  return{ok:true,notified:true,messageId:receipt.messageId,chatId:receipt.chatId};
}

export {PICK_LANE_STATUS_KEY,PICK_LANE_TELEGRAM_STATUS_KEY,STATUS_VERSION,receiptPresent};
export default{buildPickLaneOperationalStatus,collectPickLaneOperationalStatus,persistPickLaneOperationalStatus,readPickLaneOperationalStatus,notifyPickLaneOperationalStatus};