const PICK_LANE_STATUS_KEY='scheduler:pick-lanes:last:v1';
const PICK_LANE_TELEGRAM_STATUS_KEY='scheduler:pick-lanes:telegram-status:v3';
const STATUS_VERSION='betpro-pick-lanes-status-v4';

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function number(value,fallback=0){const parsed=Number(value);return Number.isFinite(parsed)?parsed:fallback;}
function unique(values=[]){return [...new Set(values.map(text).filter(Boolean))].slice(0,12);}
function receiptPresent(result={}){return result?.reviewRequested===true&&result?.messageId!==null&&result?.messageId!==undefined&&result?.chatId!==null&&result?.chatId!==undefined;}
function blockersFromResults(entries=[]){return unique(entries.flatMap(entry=>list(entry?.result?.blockers)));}
function privateTelegramCredentials(env={}){const alertToken=text(env.BETPRO_ALERT_BOT_TOKEN),alertChatId=text(env.BETPRO_ALERT_CHAT_ID),canonicalToken=text(env.TELEGRAM_BOT_TOKEN),canonicalChatId=text(env.TELEGRAM_CHAT_ID);if(alertToken&&alertChatId)return{token:alertToken,chatId:alertChatId};if(canonicalToken&&canonicalChatId)return{token:canonicalToken,chatId:canonicalChatId};return{token:alertToken||canonicalToken,chatId:alertChatId||canonicalChatId};}
function providerErrors(live={}){return unique(list(live?.scan?.providerErrors).map(item=>typeof item==='string'?item:item?.error||item?.scope));}
function responseBody(combination={}){return object(combination?.review?.body);}
function persistedCombination(combination={}){return object(responseBody(combination)?.combination);}
function combinationReviewRequested(combination={}){const body=responseBody(combination),stored=persistedCombination(combination);return body?.ok===true&&(stored?.review?.requested===true||stored?.state==='COMBINATION_PENDING_HUMAN_REVIEW');}
function combinationReceipt(combination={}){const stored=persistedCombination(combination),review=object(stored?.review);return review?.messageId!==null&&review?.messageId!==undefined&&review?.chatId!==null&&review?.chatId!==undefined;}
function rejectionEntries(reasons={}){return Object.entries(object(reasons)).map(([reason,count])=>({reason:text(reason),count:number(count)})).filter(item=>item.reason&&item.count>0).sort((a,b)=>b.count-a.count||a.reason.localeCompare(b.reason)).slice(0,8);}
function currentFeedResult(schedulerResult={},feedResult={}){return schedulerResult?.skipped===true?{}:object(feedResult);}
function prematchNearestBlocker({schedulerResult={},feedResult={},candidates=0,blockers=[]}={}){
  const current=currentFeedResult(schedulerResult,feedResult),providerError=text(schedulerResult?.metrics?.providerError||current?.metrics?.providerError),rejections=rejectionEntries(current?.rejectionReasons);
  if(providerError)return providerError;
  if(schedulerResult?.skipped===true)return schedulerResult.liveOnly===true?'PREMATCH_DISABLED_LIVE_ONLY_ISOLATION':text(schedulerResult.reason)||'SCHEDULER_SKIPPED';
  if(number(current?.eventsReceived??schedulerResult?.metrics?.eventsReceived)===0)return'NO_PROVIDER_EVENTS';
  if(number(current?.opportunitiesAccepted??schedulerResult?.metrics?.opportunitiesAccepted)===0)return rejections[0]?.reason||'NO_ACCEPTED_MARKET_QUOTES';
  return unique([...blockers,...list(current?.blockers)])[0]||(candidates===0?'NO_GOVERNED_PREMATCH_PICK':null);
}
function liveNearestBlocker(live={},lane={}){
  if(live?.enabled!==true)return'LIVE_LANE_DISABLED';
  if(live?.attempted!==true)return text(live?.skipped)||'LIVE_NOT_ATTEMPTED';
  if(lane.providerErrors.length)return lane.providerErrors[0];
  if(lane.fixturesReceived===0)return'NO_LIVE_FIXTURES';
  if(lane.verifiedCandidates===0)return lane.blockers[0]||'NO_VERIFIED_LIVE_CANDIDATES';
  if(lane.reviewsRequested===0)return lane.blockers[0]||'NO_GOVERNED_LIVE_PICK';
  return null;
}
function combinationNearestBlocker(combination={},lane={}){
  if(combination?.enabled!==true)return'COMBINATION_LANE_DISABLED';
  if(lane.reviewRequested)return null;
  return lane.blockers[0]||(lane.legCount<2?'TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED':'COMBINATION_REVIEW_NOT_REQUESTED');
}

export function buildPickLaneOperationalStatus({schedulerResult={},feedResult={},governedCycle={},privateReviewSummary={},nowMs=Date.now()}={}){
  const currentFeed=currentFeedResult(schedulerResult,feedResult),prematch=list(governedCycle?.prematch),live=object(governedCycle?.live),liveResults=list(live.results),combination=object(governedCycle?.combination);
  const prematchReceipts=prematch.filter(entry=>receiptPresent(entry?.result)).length;
  const liveReceipts=liveResults.filter(entry=>receiptPresent(entry?.result)).length;
  const feedRejections=rejectionEntries(currentFeed?.rejectionReasons);
  const scheduler={
    skipped:schedulerResult?.skipped===true,
    reason:text(schedulerResult?.reason)||null,
    source:text(currentFeed?.source||schedulerResult?.source)||null,
    status:text(schedulerResult?.status)||(schedulerResult?.skipped===true?'skipped':schedulerResult?.ok===false?'completed_with_provider_error':'completed'),
    selectedProvider:text(currentFeed?.selectedProvider)||null,
    eventsReceived:number(currentFeed?.eventsReceived??schedulerResult?.metrics?.eventsReceived),
    opportunitiesAccepted:number(currentFeed?.opportunitiesAccepted??schedulerResult?.metrics?.opportunitiesAccepted),
    opportunitiesRejected:number(currentFeed?.opportunitiesRejected??schedulerResult?.metrics?.opportunitiesRejected),
    providerError:text(schedulerResult?.metrics?.providerError||currentFeed?.metrics?.providerError)||null,
    rejectionReasons:feedRejections
  };
  const prematchBlockers=unique([...blockersFromResults(prematch),...list(currentFeed?.blockers)]);
  const prematchCandidates=number(governedCycle?.metrics?.prematchCandidates,prematch.length);
  const prematchLane={
    attempted:schedulerResult?.skipped!==true,
    candidates:prematchCandidates,
    reviewsRequested:number(governedCycle?.metrics?.prematchReviewsRequested,prematch.filter(entry=>entry?.result?.reviewRequested===true).length),
    verifiedReceipts:prematchReceipts,
    failed:prematch.filter(entry=>entry?.result?.ok===false).length,
    eventsReceived:scheduler.eventsReceived,
    opportunitiesAccepted:scheduler.opportunitiesAccepted,
    opportunitiesRejected:scheduler.opportunitiesRejected,
    blockers:prematchBlockers,
    nearestBlocker:null
  };
  prematchLane.nearestBlocker=prematchNearestBlocker({schedulerResult,feedResult:currentFeed,candidates:prematchCandidates,blockers:prematchBlockers});

  const historicalCoverage=object(live?.scan?.liveHistoricalCoverage);
  const liveBlockers=unique([...list(live.blocked).flatMap(item=>list(item?.blockers)),...list(historicalCoverage.blockers)]);
  const liveProviderErrors=providerErrors(live);
  const liveLane={
    enabled:live?.enabled===true,
    attempted:live?.attempted===true,
    fixturesReceived:number(live?.scan?.liveFixturesReceived),
    eventsAnalyzed:number(live?.scan?.eventsAnalyzed),
    verifiedCandidates:number(live?.scan?.verifiedCandidates),
    picksReady:number(live?.scan?.picksReady),
    historicalContextEligible:number(historicalCoverage.eligibleCandidates),
    historicalContextAttached:number(historicalCoverage.attached),
    historicalContextAvailable:number(historicalCoverage.available),
    historicalEvidenceComplete:number(historicalCoverage.canonicalPickEvidenceReady),
    warehouseIdentityExact:number(historicalCoverage.exactIdentityHits),
    warehouseIdentityRejectedRows:number(historicalCoverage.identityRejectedRows),
    warehouseIdentityStrategy:text(historicalCoverage.identityStrategy)||null,
    warehouseHotPathProviderCalls:number(historicalCoverage.hotPathProviderCalls),
    reviewsRequested:number(governedCycle?.metrics?.liveReviewsRequested,liveResults.filter(entry=>entry?.result?.reviewRequested===true).length),
    verifiedReceipts:liveReceipts,
    blocked:number(governedCycle?.metrics?.liveBlocked,list(live.blocked).length),
    blockers:liveBlockers,
    providerErrors:liveProviderErrors,
    nearestBlocker:null
  };
  liveLane.nearestBlocker=liveNearestBlocker(live,liveLane);

  const combinationLane={
    enabled:combination?.enabled===true,
    attempted:combination?.attempted===true,
    reviewRequested:combinationReviewRequested(combination),
    verifiedReceipt:combinationReceipt(combination),
    blockers:unique(combination?.blockers),
    legCount:Array.isArray(combination?.recordIds)?combination.recordIds.length:0,
    nearestBlocker:null
  };
  combinationLane.nearestBlocker=combinationNearestBlocker(combination,combinationLane);
  const currentReceipts=prematchReceipts+liveReceipts+(combinationLane.verifiedReceipt?1:0);
  const currentReviews=prematchLane.reviewsRequested+liveLane.reviewsRequested+(combinationLane.reviewRequested?1:0);
  return{
    ok:true,
    version:STATUS_VERSION,
    at:new Date(nowMs).toISOString(),
    scheduler,
    prematch:prematchLane,
    live:liveLane,
    combination:combinationLane,
    overall:{reviewRequested:currentReviews,verifiedReceipts:currentReceipts,failed:number(privateReviewSummary?.failed)+prematchLane.failed},
    safety:{readOnly:true,candidateDetailsExposed:false,telegramIdsExposed:false,oddsExposed:false,publishes:false,automaticBetting:false,payments:false,humanReviewRequired:true}
  };
}

async function readJsonKey(store,key){if(!store?.get)return null;try{const raw=await store.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function verifiedReviewStatus(status={}){return status?.reviewRequested===true&&status?.messageReceiptPresent===true&&status?.chatReceiptPresent===true;}
function combinationTelegramReceipt(combination={}){const review=object(combination?.review);return review?.messageId!==null&&review?.messageId!==undefined&&review?.chatId!==null&&review?.chatId!==undefined;}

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
  const syntheticCycle={
    prematch:[],
    live:{enabled:String(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED||'').toLowerCase()==='true',attempted:liveStage&&currentReview?.attempted===true,scan:{liveFixturesReceived:0,eventsAnalyzed:0,verifiedCandidates:0,picksReady:0,providerErrors:[]},results:[],blocked:liveStage&&list(currentReview?.blockers).length?[{blockers:list(currentReview.blockers)}]:[]},
    combination:{enabled:String(env.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED||'').toLowerCase()==='true',attempted:Boolean(combination),recordIds:Array.from({length:number(combination?.legCount)},(_,index)=>String(index+1)),review:{body:{ok:Boolean(combination?.review?.requested),combination}},blockers:[]},
    metrics:{prematchCandidates:Array.isArray(feedCache?.picks)?feedCache.picks.length:number(schedulerState?.metrics?.picksReadyForReview),prematchReviewsRequested:!liveStage&&currentReview?.reviewRequested===true?1:0,liveReviewsRequested:liveStage&&currentReview?.reviewRequested===true?1:0,liveBlocked:liveStage&&list(currentReview?.blockers).length?1:0}
  };
  const status=buildPickLaneOperationalStatus({schedulerResult:{...schedulerState,skipped:Boolean(schedulerState?.deduplication?.skippedUnchanged)},feedResult:feedCache,governedCycle:syntheticCycle,privateReviewSummary:{failed:currentReview?.ok===false?1:0},nowMs:Number.isFinite(options.nowMs)?options.nowMs:Date.now()});
  status.prematch.verifiedReceipts=!liveStage&&currentReceipt?1:0;
  status.live.verifiedReceipts=liveStage&&currentReceipt?1:0;
  status.combination.verifiedReceipt=combinationTelegramReceipt(combination);
  status.overall.verifiedReceipts=status.prematch.verifiedReceipts+status.live.verifiedReceipts+(status.combination.verifiedReceipt?1:0);
  status.proof={verifiedPrivateReceiptEver:verifiedReviewStatus(firstVerified)};
  return status;
}

// Cloudflare's own crons confirm both PREMATCH_CRON ('7 * * * *', 1x/hour) and LIVE_CRON
// ('*/15 * * * *', 4x/hour) fire on schedule and complete -- but every tick, of either kind,
// used to persistPickLaneOperationalStatus() by fully overwriting this single KV key. A LIVE_CRON
// tick deliberately never attempts PREMATCH (see liveRuntimeEnv() in
// src/runtime/live-prematch-schedule-v50.js), so its write clobbered whatever real PREMATCH
// result the last hourly tick had just produced -- the public endpoint kept echoing the LIVE
// tick's "skipped" PREMATCH section 4 times out of every 5 reads. Merge instead: a lane's
// persisted section is only replaced when THIS cycle genuinely attempted that lane; otherwise the
// previously persisted section (and its own lastRealRunAt) survives untouched.
async function previousPickLaneOperationalStatus(env){
  if(!env?.LIVE_KV?.get)return null;
  try{const raw=await env.LIVE_KV.get(PICK_LANE_STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}
}
function mergedLaneSection(current={},previous={},attempted,at){
  if(attempted)return{...current,lastRealRunAt:at};
  return{...object(previous),lastRealRunAt:object(previous).lastRealRunAt||null};
}
export async function persistPickLaneOperationalStatus(env={},status={}){
  if(!env?.LIVE_KV?.put)return{ok:false,persisted:false,skipped:'LIVE_KV_REQUIRED'};
  const previous=await previousPickLaneOperationalStatus(env);
  const at=text(status.at)||new Date().toISOString();
  const prematchAttempted=status?.prematch?.attempted===true;
  const liveAttempted=status?.live?.attempted===true;
  const merged={
    ...status,
    prematch:mergedLaneSection(status.prematch,previous?.prematch,prematchAttempted,at),
    live:mergedLaneSection(status.live,previous?.live,liveAttempted,at),
    lastRealPrematchRunAt:prematchAttempted?at:(object(previous?.prematch).lastRealRunAt||null),
    lastRealLiveRunAt:liveAttempted?at:(object(previous?.live).lastRealRunAt||null)
  };
  await env.LIVE_KV.put(PICK_LANE_STATUS_KEY,JSON.stringify(merged),{expirationTtl:60*60*24*30});
  return{ok:true,persisted:true};
}
export async function readPickLaneOperationalStatus(env={}){if(!env?.LIVE_KV?.get)return null;try{const raw=await env.LIVE_KV.get(PICK_LANE_STATUS_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
export function pickLaneOperationalSignature(status={}){return JSON.stringify({version:status.version,scheduler:status.scheduler,prematch:status.prematch,live:status.live,combination:status.combination,overall:status.overall});}
function blockerText(value){return text(value)||'NINGUNO';}
export function buildPickLaneOperationalTelegramMessage(status={}){
  const verified=number(status?.overall?.verifiedReceipts)>0;
  const scheduler=status?.scheduler||{},prematch=status?.prematch||{},live=status?.live||{},combination=status?.combination||{};
  const title=verified?'✅ BETPRO AI — PICK ENTREGADO':'⚙️ BETPRO AI — ESTADO EXACTO DE PICKS';
  const cycle=`Ciclo: ${text(scheduler.source)||'sin fuente'}${scheduler.selectedProvider?`/${scheduler.selectedProvider}`:''} · ${text(scheduler.status)||'sin estado'}${scheduler.reason?` · ${scheduler.reason}`:''} · ${text(status.version)||'sin versión'}`;
  const feed=`Proveedor: eventos ${number(scheduler.eventsReceived)} · aceptadas ${number(scheduler.opportunitiesAccepted)} · rechazadas ${number(scheduler.opportunitiesRejected)}${scheduler.providerError?` · error ${scheduler.providerError}`:''}`;
  const prematchLine=`Prematch: candidatos ${number(prematch.candidates)} · revisión ${number(prematch.reviewsRequested)} · recibos ${number(prematch.verifiedReceipts)} · bloqueo ${blockerText(prematch.nearestBlocker)}`;
  const liveLine=`LIVE: ejecutado ${live.attempted?'sí':'no'} · partidos ${number(live.fixturesReceived)} · analizados ${number(live.eventsAnalyzed)} · verificados ${number(live.verifiedCandidates)} · revisión ${number(live.reviewsRequested)} · recibos ${number(live.verifiedReceipts)} · bloqueo ${blockerText(live.nearestBlocker)}`;
  const combinationLine=`Combinada: ${combination.reviewRequested?'enviada a revisión':combination.attempted?'intentada':'pendiente'} · patas ${number(combination.legCount)} · recibo ${combination.verifiedReceipt?'sí':'no'} · bloqueo ${blockerText(combination.nearestBlocker)}`;
  return[title,cycle,feed,prematchLine,liveLine,combinationLine,verified?'Existe al menos un recibo privado real en este ciclo.':'No se ha enviado ningún pick que no supere todos los filtros.'].join('\n');
}

export async function notifyPickLaneOperationalStatus(env={},status={},options={}){
  const store=env.LIVE_KV,credentials=privateTelegramCredentials(env),fetchImpl=options.fetchImpl||globalThis.fetch;
  if(!store?.get||!store?.put)return{ok:true,notified:false,skipped:'LIVE_KV_REQUIRED'};
  if(!credentials.token||!credentials.chatId)return{ok:true,notified:false,skipped:'PRIVATE_TELEGRAM_NOT_CONFIGURED'};
  const signature=pickLaneOperationalSignature(status),previousRaw=await store.get(PICK_LANE_TELEGRAM_STATUS_KEY);
  if(previousRaw){try{if(JSON.parse(previousRaw)?.signature===signature)return{ok:true,notified:false,idempotent:true};}catch{}}
  try{
    const response=await fetchImpl(`https://api.telegram.org/bot${credentials.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:credentials.chatId,text:buildPickLaneOperationalTelegramMessage(status),disable_web_page_preview:true})});
    let payload=null;try{payload=await response.json();}catch{}
    if(!response.ok||payload?.ok!==true)return{ok:false,notified:false,error:'PICK_LANE_TELEGRAM_STATUS_FAILED',httpStatus:number(response.status)};
    const receipt={signature,at:status.at||new Date().toISOString(),messageId:payload?.result?.message_id??null,chatId:String(payload?.result?.chat?.id??credentials.chatId)};
    await store.put(PICK_LANE_TELEGRAM_STATUS_KEY,JSON.stringify(receipt),{expirationTtl:60*60*24*90});
    return{ok:true,notified:true,messageId:receipt.messageId,chatId:receipt.chatId};
  }catch(error){return{ok:false,notified:false,error:'PICK_LANE_TELEGRAM_STATUS_FAILED',detail:text(error?.message||error).slice(0,160)};}
}

export async function reportPickLaneOperationalCycle(env={},input={},options={}){
  const status=buildPickLaneOperationalStatus(input);
  let persistence={ok:false,persisted:false,skipped:'NOT_ATTEMPTED'};
  let notification={ok:false,notified:false,skipped:'NOT_ATTEMPTED'};
  try{persistence=await persistPickLaneOperationalStatus(env,status);}catch(error){persistence={ok:false,persisted:false,error:'PICK_LANE_STATUS_PERSIST_FAILED',detail:text(error?.message||error).slice(0,160)};}
  try{notification=await notifyPickLaneOperationalStatus(env,status,options);}catch(error){notification={ok:false,notified:false,error:'PICK_LANE_TELEGRAM_STATUS_FAILED',detail:text(error?.message||error).slice(0,160)};}
  return{status,persistence,notification:{ok:notification.ok,notified:notification.notified===true,idempotent:notification.idempotent===true,skipped:notification.skipped||null,messageReceiptPresent:notification.messageId!==null&&notification.messageId!==undefined,chatReceiptPresent:notification.chatId!==null&&notification.chatId!==undefined,error:notification.error||null}};
}

export {PICK_LANE_STATUS_KEY,PICK_LANE_TELEGRAM_STATUS_KEY,STATUS_VERSION,receiptPresent,rejectionEntries,prematchNearestBlocker,liveNearestBlocker,combinationNearestBlocker};
export default{buildPickLaneOperationalStatus,collectPickLaneOperationalStatus,persistPickLaneOperationalStatus,readPickLaneOperationalStatus,notifyPickLaneOperationalStatus,reportPickLaneOperationalCycle};