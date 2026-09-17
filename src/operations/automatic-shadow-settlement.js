import { requestApiFootballRows } from '../intelligence/api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { normalizeTelegramDestinations, telegramTokenCandidates, publicTelegramChat, recoverPublicTelegramChat } from './live-telegram-fanout.js';
import { publishApprovedXPost } from '../marketing/x-controlled-publisher.js';
import { ingestSeasonFixtures } from '../intelligence/private-football-warehouse.js';
import { motivationalClosing, motivationalIcon } from '../marketing/settlement-motivational-closings.js';
import { readRapidSportsSettledEvent } from './rapid-sports-settled-backfill.js';
import { unitStakePerformance } from './unit-stake-performance.js';
import { outcomeFor as rapidSportsOutcomeFor } from '../intelligence/rapid-sports-derived-market-evidence.js';
import { logicalIdentity as pickLogicalIdentity } from './duplicate-pending-pick-cleanup.js';
import { detectRapidSport, rapidSportEmoji, rapidSportMarketLabel, rapidSportSelectionLabel } from '../editorial/rapid-sports-presentation.js';

const API_BASE='https://v3.football.api-sports.io';
const APPROVED_STATES=new Set(['SHADOW_APPROVED','HUMAN_APPROVED','HUMAN_APPROVED_TELEGRAM_SENT','LIVE_AUTO_TELEGRAM_SENT','SHADOW_APPROVED_FOR_PREMIUM','SHADOW_APPROVED_FOR_FREE','SHADOW_APPROVED_FOR_BOTH']);
const SETTLED_STATE='SETTLED';
const DELIVERY_TTL_SECONDS=60*60*24*365;
const SETTLEMENT_RUN_STATUS_KEY='betpro:settlement:last-run:v1';
function clean(v){return String(v??'').trim();}
function enabled(v){return v===true||clean(v).toLowerCase()==='true';}
function number(v){const n=Number(v);return Number.isFinite(n)?n:null;}
function timeMs(value){const numeric=Number(value);if(Number.isFinite(numeric)&&numeric>0)return numeric;const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:Date.now();}
function keyFor(record){return`betpro:shadow:picks:${record.recordId}`;}
function marketText(record){return`${clean(record.market||record.publication?.market)} ${clean(record.selection||record.publication?.selection)}`.toLowerCase();}
function selectionText(record){return clean(record.selection||record.publication?.selection).toLowerCase();}
function lineValue(record){return number(record.publication?.line??record.line);}
function escapeHtml(value){return clean(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function pickSide(record){const selection=selectionText(record),home=clean(record.publication?.homeTeam).toLowerCase(),away=clean(record.publication?.awayTeam).toLowerCase();if(/^(draw|empate|x)$/.test(selection))return'DRAW';if(/^(home|local|1)$/.test(selection))return'HOME';if(/^(away|visitante|2)$/.test(selection))return'AWAY';if(home&&selection===home)return'HOME';if(away&&selection===away)return'AWAY';return null;}
function sideLabel(side){return side==='HOME'?'victoria local':side==='AWAY'?'victoria visitante':'empate';}
function winner(home,away){return home>away?'HOME':away>home?'AWAY':'DRAW';}
function isCardMarket(record){return /card|tarjet/.test(marketText(record));}
function isGoalTotalMarket(record){const text=marketText(record);return !isCardMarket(record)&&/goal|goals|goles|total_goals|total goals/.test(text);}
function settle(record,home,away){const text=marketText(record),total=home+away,side=pickSide(record),result=winner(home,away),line=lineValue(record);let outcome=null,reason='';
 if(isCardMarket(record))return{ok:false,blocker:'CARD_MARKET_REQUIRES_OFFICIAL_CARD_EVIDENCE'};
 if(/both teams|btts|ambos marcan/.test(text)){const yes=home>0&&away>0,wantsNo=/\bno\b/.test(text);outcome=(wantsNo?!yes:yes)?'WON':'LOST';reason=`Ambos equipos ${yes?'marcaron':'no marcaron'} (${home}-${away}).`;}
 else if(/double chance|doble oportunidad/.test(text)){const wantsHome=/1x|home.*draw|local.*empate/.test(text),wantsAway=/x2|away.*draw|visitante.*empate/.test(text),wantsNoDraw=/12|home.*away|local.*visitante/.test(text);const hit=(wantsHome&&result!=='AWAY')||(wantsAway&&result!=='HOME')||(wantsNoDraw&&result!=='DRAW');outcome=hit?'WON':'LOST';reason=`La doble oportunidad se resolvió con resultado ${home}-${away}.`;}
 else if(/draw no bet|dnb|empate no acción/.test(text)){if(result==='DRAW'){outcome='VOID';reason=`El empate ${home}-${away} anuló la apuesta DNB.`;}else if(side){outcome=result===side?'WON':'LOST';reason=`El ganador oficial fue ${result==='HOME'?'el local':'el visitante'} (${home}-${away}).`;}}
 else if(isGoalTotalMarket(record)&&line!==null){if(total===line){outcome='PUSH';reason=`El total terminó exactamente en la línea ${line} con ${total} goles; la apuesta se reembolsa.`;}else{const wantsUnder=/under|menos de/.test(text),hit=wantsUnder?total<line:total>line;outcome=hit?'WON':'LOST';reason=`El partido terminó con ${total} goles frente a una línea ${line}.`;}}
 else if((/match winner|moneyline|ganador|resultado/.test(text))&&side){outcome=result===side?'WON':'LOST';if(result==='DRAW'&&side!=='DRAW')outcome='LOST';reason=`Resultado final oficial: ${home}-${away}; la selección exigía ${sideLabel(side)}.`;}
 if(!outcome)return{ok:false,blocker:'UNSUPPORTED_AUTOMATIC_SETTLEMENT_MARKET'};
 const opening=outcome==='WON'?'El pick quedó ganado.':outcome==='LOST'?'El pick quedó perdido.':outcome==='PUSH'?'El pick quedó en push/reembolso.':'El pick quedó anulado.';
 const explanation=`${opening} ${reason} La cuota y la evidencia originales quedan preservadas; el veredicto se calcula únicamente con el resultado oficial.`;
 return{ok:true,outcome,reason,explanation,score:{home,away,total},resolver:'deterministic_official_score_v4'};}

function rapidSportFamily(record={}){
  const sporting=record?.publication?.evidence?.sporting||record?.publication?.sportingEvidence||{};
  const sport=clean(sporting.sport).toLowerCase();
  if(sport==='table_tennis'||sport==='table-tennis')return'TABLE_TENNIS';
  if(sport==='esports')return'ESPORTS';
  return null;
}
async function rapidSportsFixtureResult(env,record,options={}){
  const family=rapidSportFamily(record);
  if(!family)return{ok:false,error:'RAPID_SPORTS_FAMILY_REQUIRED'};
  const eventId=clean(record.fixtureId);
  if(!eventId)return{ok:false,error:'FIXTURE_ID_REQUIRED'};
  const raw=await readRapidSportsSettledEvent(env,family,eventId).catch(()=>null);
  const normalized=raw?.normalized;
  if(!normalized)return{ok:false,error:'RAPID_SPORTS_SETTLED_RECORD_NOT_FOUND'};
  if(!normalized.settled)return{ok:false,error:'RAPID_SPORTS_EVENT_NOT_FINISHED'};
  const pub=record.publication||{},market={marketName:pub.market,selection:pub.selection,line:pub.line};
  const won=rapidSportsOutcomeFor(normalized,normalized,market);
  if(won===null)return{ok:false,error:'RAPID_SPORTS_MARKET_OUTCOME_UNRESOLVED',permanent:true};
  return{ok:true,family,outcome:won?'WON':'LOST',home:normalized?.score?.home??null,away:normalized?.score?.away??null,pointHistory:normalized.pointHistory||null,status:normalized.status||'FINISHED',source:'rapid_sports_settled_backfill',observedAt:normalized.capturedAt||new Date().toISOString()};
}
function settleRapidSports(record,official){
  const pub=record.publication||{},market=clean(pub.market),selection=clean(pub.selection),line=pub.line,home=number(official.home),away=number(official.away),total=home!==null&&away!==null?home+away:null;
  const scoreLabel=home!==null&&away!==null?`${home}-${away}`:'resultado registrado';
  const lineLabel=line!==null&&line!==undefined&&line!==''?` línea ${line}`:'';
  const reason=`Resultado oficial ${scoreLabel} registrado en el histórico de liquidación de deportes rápidos (Bet365) para ${market}${lineLabel} · selección ${selection}.`;
  const opening=official.outcome==='WON'?'El pick quedó ganado.':'El pick quedó perdido.';
  const explanation=`${opening} ${reason} La cuota y la evidencia originales quedan preservadas; el veredicto se calcula únicamente con el resultado oficial ya observado y almacenado por el backfill de deportes rápidos, nunca inventado.`;
  return{ok:true,outcome:official.outcome,reason,explanation,score:{home,away,total},resolver:'deterministic_rapid_sports_settled_backfill_v1'};
}

function successfulTelegramDeliveries(record={}){
  const pools=[record?.delivery?.publicFanout,record?.telegram?.publicFanout,record?.telegram?.deliveries,record?.publicationDelivery?.telegram];
  return pools.flatMap(value=>Array.isArray(value)?value:[]).filter(item=>item?.ok===true&&!item?.skipped&&clean(item?.channel));
}
function settlementDestinations(record={}){
  const delivered=successfulTelegramDeliveries(record).map(item=>clean(item.channel)).filter(Boolean);
  if(delivered.length)return normalizeTelegramDestinations(delivered);
  const decided=Array.isArray(record?.humanReviewDecision?.destinations)?record.humanReviewDecision.destinations.filter(value=>['free','premium'].includes(clean(value).toLowerCase())):[];
  return decided.length?normalizeTelegramDestinations(decided):[];
}
function originalTelegramDelivery(record={},channel=''){
  return successfulTelegramDeliveries(record).find(item=>clean(item.channel).toLowerCase()===clean(channel).toLowerCase()&&item?.messageId!==null&&item?.messageId!==undefined)||null;
}
function originalXPublication(record={}){
  const candidates=[record?.publicationDelivery?.x,record?.x,record?.delivery?.x,record?.humanReviewDecision?.x,record?.manualPublication?.x];
  for(const item of candidates){if(item&&typeof item==='object'&&clean(item.postId)&&item.sent!==false&&item.ok!==false)return{postId:clean(item.postId),url:clean(item.url)||null};}
  const postId=clean(record?.xPostId||record?.publication?.xPostId);
  return postId?{postId,url:null}:null;
}
function friendlyMarket(value,sport='FOOTBALL'){
  const rapidLabel=sport!=='FOOTBALL'?rapidSportMarketLabel(sport,value):null;
  if(rapidLabel)return rapidLabel;
  const raw=clean(value),key=raw.toLowerCase().replaceAll('_',' ');if(/match winner|moneyline|h2h|resultado/.test(key))return'Resultado final (1X2)';if(/btts|both teams|ambos/.test(key))return'Ambos equipos marcan';if(/double chance|doble oportunidad/.test(key))return'Doble oportunidad';if(/draw no bet|dnb/.test(key))return'Empate no válido';if(/total|over under|goles/.test(key))return'Total de goles';return raw.replaceAll('_',' ');}
function friendlySelection(record,sport='FOOTBALL'){
  const pub=record.publication||{},selection=clean(pub.selection||record.selection);
  const rapidLabel=sport!=='FOOTBALL'?rapidSportSelectionLabel(selection):null;
  if(rapidLabel)return rapidLabel;
  const key=selection.toLowerCase();if(['home','local','1'].includes(key))return clean(pub.homeTeam)||'Victoria local';if(['away','visitante','2'].includes(key))return clean(pub.awayTeam)||'Victoria visitante';if(['draw','empate','x'].includes(key))return'Empate';if(key==='yes')return'Sí';if(key==='no')return'No';const line=clean(pub.line??record.line);return line&&![line].includes(selection)?`${selection} ${line}`.trim():selection;}
function outcomePresentation(outcome=''){const key=clean(outcome).toUpperCase();if(key==='WON')return{icon:'🟢',label:'GANADA',xLabel:'GANADA'};if(key==='LOST')return{icon:'🔴',label:'PERDIDA',xLabel:'PERDIDA'};if(key==='PUSH')return{icon:'🟡',label:'PUSH / REEMBOLSADA',xLabel:'PUSH'};return{icon:'🟡',label:'ANULADA',xLabel:'ANULADA'};}
// 2026-09-15 (real CEO report: "me gustaría que dieses una explicación motivadora en esos
// resultados y las unidades ganadas o perdidas"): the settlement message already carried the
// motivational closing (motivationalClosing()) but never showed the actual units won/lost for
// that specific pick -- reuses unit-stake-performance.js's unitStakePerformance() (the exact same
// flat 1-unit-per-priced-record model the daily digest already shows publicly as "Unidades: +2.73u")
// on a single-record array so this number is never a second, independently-invented calculation.
function pickNetUnitsLabel(outcome,odds){const net=unitStakePerformance([{outcome,odds}]).netProfitEuros;return net===null?null:`${net>=0?'+':''}${net.toFixed(2)}u`;}
function settlementMessage(record={},resolved={}){
  const pub=record.publication||{},sport=detectRapidSport(pub),presentation=outcomePresentation(resolved.outcome),odds=number(record.odds??pub.odds),selection=friendlySelection(record,sport),market=friendlyMarket(pub.market||record.market,sport);
  const closing=motivationalClosing(resolved.outcome,record.recordId),unitsLabel=pickNetUnitsLabel(resolved.outcome,odds);
  return [
    `${presentation.icon} <b>BETPRO AI — ${presentation.label}</b>`,record.pickNumber?`📌 <b>PICK #${escapeHtml(record.pickNumber)} DEL DÍA</b>`:null,'',
    `${rapidSportEmoji(sport)} <b>${escapeHtml(pub.homeTeam||'Local')} ${escapeHtml(resolved?.score?.home)} - ${escapeHtml(resolved?.score?.away)} ${escapeHtml(pub.awayTeam||'Visitante')}</b>`,'',
    `🎯 <b>Pick original:</b> ${escapeHtml(selection)}${market?` · ${escapeHtml(market)}`:''}`,
    odds?`💰 <b>Cuota Bet365 publicada:</b> ${escapeHtml(odds.toFixed(2))}`:null,'',
    `🧾 <b>Veredicto:</b> ${escapeHtml(resolved.reason||resolved.explanation)}`,'',
    unitsLabel?`💰 <b>Unidades:</b> ${escapeHtml(unitsLabel)}`:null,
    `${motivationalIcon(resolved.outcome,record.recordId)} ${escapeHtml(closing)}`,'',
    `🔗 <b>ID:</b> ${escapeHtml(record.recordId)}`
  ].filter(value=>value!==null).join('\n');
}
function settlementXText(record={},resolved={}){
  const pub=record.publication||{},sport=detectRapidSport(pub),presentation=outcomePresentation(resolved.outcome),odds=number(record.odds??pub.odds),selection=friendlySelection(record,sport),score=`${clean(pub.homeTeam||'Local')} ${resolved?.score?.home}-${resolved?.score?.away} ${clean(pub.awayTeam||'Visitante')}`,pick=`${selection}${odds?` @${odds.toFixed(2)}`:''}`,reason=clean(resolved.reason||resolved.explanation).replace(/\s+/g,' ');
  const closing=`${motivationalIcon(resolved.outcome,record.recordId)} ${motivationalClosing(resolved.outcome,record.recordId)}`,unitsLabel=pickNetUnitsLabel(resolved.outcome,odds),unitsLine=unitsLabel?`💰 Unidades: ${unitsLabel}`:null;
  const emoji=rapidSportEmoji(sport);
  const tags=sport==='TABLE_TENNIS'?'#BetProAI #TenisDeMesa #ApuestasDeportivas':sport==='ESPORTS'?'#BetProAI #Esports #ApuestasDeportivas':'#BetProAI #Futbol #ApuestasDeportivas';
  let content=[`${presentation.icon} RESULTADO ${presentation.xLabel} · BETPRO AI${record.pickNumber?` · PICK #${record.pickNumber}`:''}`,`${emoji} ${score}`,`🎯 ${pick}`,`🧾 ${reason}`,unitsLine,closing,tags].filter(Boolean).join('\n');
  if(content.length<=280)return content;
  const compactReason=reason.length>88?`${reason.slice(0,87).trim()}…`:reason;
  // Under space pressure the motivational closing drops first -- units won/lost is the fact the
  // CEO explicitly asked to keep visible, the closing is the part that can be inferred from WON/LOST.
  content=[`${presentation.icon} RESULTADO ${presentation.xLabel} · BETPRO AI${record.pickNumber?` · PICK #${record.pickNumber}`:''}`,`${emoji} ${score}`,`🎯 ${pick}`,`🧾 ${compactReason}`,unitsLine,tags].filter(Boolean).join('\n');
  if(content.length<=280)return content;
  content=[`${presentation.icon} RESULTADO ${presentation.xLabel} · BETPRO AI${record.pickNumber?` · PICK #${record.pickNumber}`:''}`,`${emoji} ${score}`,`🎯 ${pick}`,`🧾 ${compactReason}`,tags].join('\n');
  if(content.length<=280)return content;
  return `${content.slice(0,280-tags.length-1).trimEnd()}\n${tags}`;
}
async function sendSettlementOne(fetchImpl,token,chatId,message,replyToMessageId=null){
  const payload={chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true};
  if(replyToMessageId!==null&&replyToMessageId!==undefined)payload.reply_parameters={message_id:replyToMessageId,allow_sending_without_reply:true};
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
  let body={};try{body=await response.json();}catch{}
  return response?.ok&&body?.ok===true&&body?.result?.message_id!==undefined
    ?{ok:true,messageId:body.result.message_id,chatId:clean(body?.result?.chat?.id||chatId),replyToMessageId:replyToMessageId??null}
    :{ok:false,status:response?.status??0,error:clean(body?.description)||'SETTLEMENT_TELEGRAM_SEND_FAILED',replyToMessageId:replyToMessageId??null};
}
// 2026-09-14 (real CEO report: "has mandado 5 veces ganador de un solo pico y el resto no") --
// pre-existing duplicate shadow records (same real-world fixture+market+selection, minted before
// the recordId dedup fix) each got approved and settled independently, and this function used to
// dedupe delivery only per recordId -- so every duplicate sent its OWN "GANADA/PERDIDA" message
// for what is actually a single real bet. The identity claim below blocks every record after the
// first from notifying again for the same logical pick, without ever deleting or altering that
// record's own settlement outcome (still fully kept for history/training).
async function claimLogicalSettlement(env,identity,recordId,namespace){
  if(!identity)return{claimedByOther:false};
  const key=`betpro:settlement:logical-claim:${namespace}:v1:${identity}`,existing=await env.LIVE_KV.get(key);
  if(existing){let claim={};try{claim=JSON.parse(existing);}catch{}if(clean(claim.recordId)&&clean(claim.recordId)!==clean(recordId))return{claimedByOther:true,claimedBy:clean(claim.recordId)};}
  return{claimedByOther:false,key};
}
export async function publishSettlementToTelegram(env={},record={},resolved={},options={}){
  const destinations=settlementDestinations(record);
  if(!destinations.length)return{ok:true,skipped:true,reason:'NO_ORIGINAL_PUBLIC_DESTINATION',results:[],completed:true};
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return{ok:false,blockers:['LIVE_KV_REQUIRED'],results:[],completed:false};
  const identity=pickLogicalIdentity(record),claim=await claimLogicalSettlement(env,identity,record.recordId,'telegram');
  if(claim.claimedByOther)return{ok:true,skipped:true,duplicate:true,reason:'DUPLICATE_LOGICAL_SETTLEMENT_ALREADY_DELIVERED',claimedBy:claim.claimedBy,results:[],completed:true,externalEffectsExecuted:false};
  const fetchImpl=options.fetchImpl||fetch,message=settlementMessage(record,resolved),results=[];
  for(const channel of destinations){
    const original=originalTelegramDelivery(record,channel),resolvedChat=publicTelegramChat(env,channel),recoveredChat=!original?.chatId&&!resolvedChat?.chatId?await recoverPublicTelegramChat(env,channel):null,chatId=clean(original?.chatId||resolvedChat?.chatId||recoveredChat?.chatId),key=`betpro:telegram:settlement-published:${channel}:${clean(record.recordId)}`;
    if(!chatId){results.push({channel,ok:false,error:channel==='free'?'FREE_TELEGRAM_CHAT_REQUIRED':'PREMIUM_TELEGRAM_CHAT_REQUIRED'});continue;}
    const credentials=telegramTokenCandidates(env,channel);
    if(!credentials.length){results.push({channel,chatId,ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED'});continue;}
    const existing=await env.LIVE_KV.get(key);
    if(existing){let saved={};try{saved=JSON.parse(existing);}catch{}results.push({channel,chatId,ok:true,duplicate:true,idempotent:true,messageId:saved.messageId??null,replyToMessageId:saved.replyToMessageId??original?.messageId??null});continue;}
    let sent=null,attempts=[];
    for(const credential of credentials){
      sent=await sendSettlementOne(fetchImpl,credential.token,chatId,message,original?.messageId??null);
      attempts.push({tokenSource:credential.source,ok:sent.ok,status:sent.status??null,error:sent.error??null});
      if(sent.ok){sent={...sent,tokenSource:credential.source,credentialAttempts:attempts};break;}
    }
    const result=sent?.ok?{channel,...sent,duplicate:false}:{channel,chatId,ok:false,error:sent?.error||'SETTLEMENT_TELEGRAM_SEND_FAILED',status:sent?.status??0,credentialAttempts:attempts,duplicate:false,replyToMessageId:original?.messageId??null};
    results.push(result);
    if(result.ok)await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId,channel,chatId,messageId:result.messageId,replyToMessageId:result.replyToMessageId,tokenSource:result.tokenSource,publishedAt:new Date(options.at??Date.now()).toISOString()}),{expirationTtl:DELIVERY_TTL_SECONDS});
  }
  const ok=results.length===destinations.length&&results.every(item=>item.ok===true);
  if(identity&&claim.key&&results.some(item=>item.ok===true&&!item.duplicate))await env.LIVE_KV.put(claim.key,JSON.stringify({recordId:record.recordId,at:new Date(options.at??Date.now()).toISOString()}),{expirationTtl:DELIVERY_TTL_SECONDS});
  return{ok,skipped:false,destinations,results,completed:ok,blockers:ok?[]:['SETTLEMENT_TELEGRAM_DELIVERY_INCOMPLETE'],externalEffectsExecuted:results.some(item=>item.ok&&!item.duplicate)};
}
export async function publishSettlementToX(env={},record={},resolved={},options={}){
  const original=originalXPublication(record);
  if(!original)return{ok:true,skipped:true,reason:'NO_ORIGINAL_X_PUBLICATION',completed:true,externalEffectsExecuted:false};
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return{ok:false,completed:false,blockers:['LIVE_KV_REQUIRED'],externalEffectsExecuted:false};
  const identity=pickLogicalIdentity(record),claim=await claimLogicalSettlement(env,identity,record.recordId,'x');
  if(claim.claimedByOther)return{ok:true,skipped:true,duplicate:true,reason:'DUPLICATE_LOGICAL_SETTLEMENT_ALREADY_DELIVERED',claimedBy:claim.claimedBy,completed:true,externalEffectsExecuted:false};
  const key=`betpro:x:settlement-published:${clean(record.recordId)}`,existing=await env.LIVE_KV.get(key);
  if(existing){let saved={};try{saved=JSON.parse(existing);}catch{}return{ok:true,duplicate:true,idempotent:true,completed:true,postId:saved.postId??null,replyToPostId:saved.replyToPostId??original.postId,url:saved.url??null,externalEffectsExecuted:false};}
  const content=settlementXText(record,resolved),result=await publishApprovedXPost({state:'CEO_MANUAL_OVERRIDE',humanReviewApproved:true,approvedBy:'CEO_MANUAL_OVERRIDE',approvalReference:`settlement:${record.recordId}:${original.postId}`,evidenceReference:`shadow:${record.recordId}:official-settlement`,content,replyToPostId:original.postId,externalEffectsExecuted:false},env,{fetchImpl:options.fetchImpl||fetch});
  if(!result.ok)return{...result,completed:false,content,replyToPostId:original.postId};
  const publishedAt=new Date(options.at??Date.now()).toISOString(),url=`https://x.com/i/web/status/${result.postId}`;
  await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId,postId:result.postId,replyToPostId:original.postId,url,publishedAt}),{expirationTtl:DELIVERY_TTL_SECONDS});
  if(identity&&claim.key)await env.LIVE_KV.put(claim.key,JSON.stringify({recordId:record.recordId,at:publishedAt}),{expirationTtl:DELIVERY_TTL_SECONDS});
  return{...result,ok:true,completed:true,content,url,publishedAt,replyToPostId:original.postId};
}

function normalizedTeam(value){return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function teamIdOf(row){return number(row?.team?.id);}
function playerIds(items=[]){return (Array.isArray(items)?items:[]).map(item=>number(item?.player?.id)).filter(id=>id!==null);}
function elapsedMinute(event={}){const elapsed=number(event?.time?.elapsed),extra=number(event?.time?.extra)||0;return elapsed===null?null:elapsed+Math.max(0,extra)/100;}
async function officialCardEvidence(env={},official={},record={},options={}){
 const fixtureId=number(official?.fixtureRow?.fixture?.id);if(fixtureId===null)return{ok:false,error:'OFFICIAL_CARD_FIXTURE_ID_REQUIRED'};
 const key=clean(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);if(!key)return{ok:false,error:'API_FOOTBALL_KEY_REQUIRED'};
 const requestRows=options.requestRows||requestApiFootballRows,headers={'x-apisports-key':key},fetchImpl=options.fetchImpl||fetch,store=env?.LIVE_KV,base=resolveApiFootballBaseUrl(env,clean(env.BETPRO_API_FOOTBALL_BASE_URL)||API_BASE);
 let events,lineups;try{[events,lineups]=await Promise.all([requestRows({url:`${base}/fixtures/events?fixture=${encodeURIComponent(fixtureId)}`,headers,fetchImpl,store,lane:'settlement'}),requestRows({url:`${base}/fixtures/lineups?fixture=${encodeURIComponent(fixtureId)}`,headers,fetchImpl,store,lane:'settlement'})]);}catch(error){return{ok:false,error:'OFFICIAL_CARD_EVIDENCE_UNAVAILABLE',detail:clean(error?.message||error)};}
 if(!Array.isArray(events)||!Array.isArray(lineups)||lineups.length<2)return{ok:false,error:'OFFICIAL_CARD_PARTICIPATION_EVIDENCE_REQUIRED'};
 const homeId=number(official?.fixtureRow?.teams?.home?.id),awayId=number(official?.fixtureRow?.teams?.away?.id);if(homeId===null||awayId===null)return{ok:false,error:'OFFICIAL_CARD_TEAM_ID_REQUIRED'};
 const starters=new Set(),entered=new Set(),exitAt=new Map();
 for(const row of lineups)for(const id of playerIds(row?.startXI))starters.add(id);
 for(const event of events){const type=clean(event?.type).toLowerCase();if(type==='subst'||type==='substitution'){const minute=elapsedMinute(event),outId=number(event?.player?.id),inId=number(event?.assist?.id);if(outId!==null&&minute!==null)exitAt.set(outId,minute);if(inId!==null)entered.add(inId);}}
 const participants=new Set([...starters,...entered]);if(!participants.size)return{ok:false,error:'OFFICIAL_CARD_PARTICIPATION_EVIDENCE_REQUIRED'};
 const counts={home:0,away:0,total:0},included=[],excluded=[];
 for(const event of events){if(clean(event?.type).toLowerCase()!=='card')continue;const minute=elapsedMinute(event);if(minute===null)return{ok:false,error:'OFFICIAL_CARD_EVENT_TIME_REQUIRED'};if(minute>90.99){excluded.push({reason:'AFTER_90_MINUTES',minute});continue;}const playerId=number(event?.player?.id),teamId=number(event?.team?.id),detail=clean(event?.detail).toLowerCase();if(playerId===null||teamId===null)return{ok:false,error:'OFFICIAL_CARD_EVENT_IDENTITY_REQUIRED'};if(!participants.has(playerId)){excluded.push({reason:'NON_PARTICIPANT',playerId,teamId,minute,detail});continue;}const exit=exitAt.get(playerId);if(Number.isFinite(exit)&&minute>exit){excluded.push({reason:'AFTER_PLAYER_SUBSTITUTED',playerId,teamId,minute,detail});continue;}let value;if(/second yellow|2nd yellow|yellow red|second-yellow/.test(detail)){excluded.push({reason:'SECOND_YELLOW_EXCLUDED_BY_BET365',playerId,teamId,minute,detail});continue;}else if(/yellow/.test(detail))value=1;else if(/red/.test(detail))value=2;else return{ok:false,error:'OFFICIAL_CARD_DETAIL_UNSUPPORTED',detail};const side=teamId===homeId?'home':teamId===awayId?'away':null;if(!side)return{ok:false,error:'OFFICIAL_CARD_TEAM_MISMATCH'};counts[side]+=value;counts.total+=value;included.push({playerId,teamId,side,minute,detail,value});}
 return{ok:true,fixtureId,counts,included,excluded,source:'api-football-events-plus-lineups-bet365-card-rules-v1',observedAt:new Date().toISOString(),rules:{yellow:1,red:2,secondYellowIgnored:true,scheduled90MinutesOnly:true,nonParticipantsIgnored:true}};
}
function cardTargetSide(record={}){const team=normalizedTeam(record?.marketEvidence?.team||record?.proposal?.marketEvidence?.team||record?.publication?.evidence?.market?.team||record?.evidence?.market?.team||record?.sportingEvidence?.market?.team||record?.publication?.team||record?.team),home=normalizedTeam(record?.publication?.homeTeam||record?.homeTeam),away=normalizedTeam(record?.publication?.awayTeam||record?.awayTeam);if(team&&team===home)return'home';if(team&&team===away)return'away';return null;}
function settleCardMarket(record={},evidence={},official={}){if(!evidence?.ok)return{ok:false,blocker:evidence?.error||'OFFICIAL_CARD_EVIDENCE_REQUIRED'};const market=clean(record.market||record.publication?.market).toLowerCase(),line=lineValue(record),selection=selectionText(record);if(line===null)return{ok:false,blocker:'MARKET_LINE_REQUIRED'};let observed,label;if(/team_cards|team cards|tarjetas del equipo/.test(market)){const side=cardTargetSide(record);if(!side)return{ok:false,blocker:'TEAM_CARD_TARGET_REQUIRED'};observed=number(evidence?.counts?.[side]);label=clean(record?.marketEvidence?.team||record?.proposal?.marketEvidence?.team||record?.publication?.team)||(side==='home'?clean(record?.publication?.homeTeam):clean(record?.publication?.awayTeam));}else if(/total_cards|total cards|número de tarjetas|numero de tarjetas/.test(market)){observed=number(evidence?.counts?.total);label='El partido';}else return{ok:false,blocker:'UNSUPPORTED_AUTOMATIC_CARD_MARKET'};if(observed===null)return{ok:false,blocker:'OFFICIAL_CARD_COUNT_REQUIRED'};const wantsUnder=/under|menos de/.test(selection),wantsOver=/over|más de|mas de/.test(selection);if(!wantsUnder&&!wantsOver)return{ok:false,blocker:'UNSUPPORTED_CARD_SELECTION'};let outcome;if(observed===line)outcome='PUSH';else outcome=(wantsUnder?observed<line:observed>line)?'WON':'LOST';const reason=`${label} terminó con ${observed} tarjetas computables según reglas Bet365 frente a la línea ${line} (amarilla=1, roja=2 y segunda amarilla excluida).`;const opening=outcome==='WON'?'El pick quedó ganado.':outcome==='LOST'?'El pick quedó perdido.':'El pick quedó en push/reembolso.';return{ok:true,outcome,reason,explanation:`${opening} ${reason} El veredicto usa eventos oficiales y reglas de liquidación Bet365; si la participación o el tipo de tarjeta fueran ambiguos, el sistema falla cerrado.`,score:{home:official.home,away:official.away,total:official.home+official.away},cardCounts:evidence.counts,cardEvidenceSource:evidence.source,resolver:'deterministic_bet365_card_rules_v1'};}

async function fixtureResult(env,fixtureId,options={}){const key=clean(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);if(!key)return{ok:false,error:'API_FOOTBALL_KEY_REQUIRED'};const requestRows=options.requestRows||requestApiFootballRows,headers={'x-apisports-key':key},fetchImpl=options.fetchImpl||fetch,store=env?.LIVE_KV;const base=resolveApiFootballBaseUrl(env,clean(env.BETPRO_API_FOOTBALL_BASE_URL)||API_BASE);let rows=[],primaryError=null,fixture=null,source='api-football';if(clean(fixtureId)){try{rows=await requestRows({url:`${base}/fixtures?id=${encodeURIComponent(fixtureId)}`,headers,fetchImpl,store,lane:'settlement'});}catch(error){primaryError=clean(error?.message||error);}fixture=rows?.[0]||null;}if(!fixture){
  // 2026-09-13 (explicit CEO report: "todos los picks sin resultados ni nada"): a record missing
  // fixtureId used to fail closed here immediately as permanently unrecoverable, even though this
  // same date+team-name recovery lookup below never needed fixtureId in the first place -- it only
  // needs kickoff/homeTeam/awayTeam, which most records still have. Attempt it before giving up.
  // 2026-09-15 (real CEO report: "asegúrate que todos los picks tienen su respuesta... nada más
  // terminen los eventos"): a LIVE pick's record never carries `kickoff` -- the match was already
  // underway when it was picked, so there was never a future kickoff to record -- so any LIVE
  // record that also lacked a usable fixtureId hit this same block with an empty `date` and was
  // marked `permanent:true` (see runAutomaticShadowSettlement below), meaning it would NEVER settle
  // or get a verdict, ever. `observedAt`/`createdAt` fall back to the real calendar day the record
  // was created, which for a LIVE pick is the same day the match was played -- the lookup below
  // still requires an EXACT team-name match on that specific day and still fails closed
  // (OFFICIAL_FIXTURE_IDENTITY_AMBIGUOUS / OFFICIAL_FIXTURE_EXACT_MATCH_NOT_FOUND) if it isn't, so
  // this only recovers cases the exactness bar already accepts, never loosens it.
  const record=options.record||{},kickoff=clean(record?.publication?.kickoff||record?.kickoff),dateSource=Number.isFinite(Date.parse(kickoff))?kickoff:clean(record?.observedAt||record?.publication?.observedAt||record?.createdAt),date=Number.isFinite(Date.parse(dateSource))?new Date(dateSource).toISOString().slice(0,10):'',home=normalizedTeam(record?.publication?.homeTeam||record?.homeTeam),away=normalizedTeam(record?.publication?.awayTeam||record?.awayTeam);if(!date||!home||!away)return{ok:false,error:clean(fixtureId)?'OFFICIAL_FIXTURE_RECOVERY_METADATA_REQUIRED':'FIXTURE_ID_REQUIRED',primaryError};let dayRows=[];try{dayRows=await requestRows({url:`${base}/fixtures?date=${encodeURIComponent(date)}`,headers,fetchImpl,store,lane:'settlement'});}catch(error){return{ok:false,error:'OFFICIAL_FIXTURE_RESULT_UNAVAILABLE',detail:clean(error?.message||error)};}const exact=(dayRows||[]).filter(row=>normalizedTeam(row?.teams?.home?.name)===home&&normalizedTeam(row?.teams?.away?.name)===away);if(exact.length===1){fixture=exact[0];source='api-football-exact-team-date-recovery';}else if(exact.length>1)return{ok:false,error:'OFFICIAL_FIXTURE_IDENTITY_AMBIGUOUS'};else return{ok:false,error:'OFFICIAL_FIXTURE_EXACT_MATCH_NOT_FOUND'};}if(!fixture)return{ok:false,error:'OFFICIAL_FIXTURE_RESULT_UNAVAILABLE'};const status=clean(fixture?.fixture?.status?.short).toUpperCase();if(!['FT','AET','PEN'].includes(status))return{ok:false,error:'EVENT_NOT_FINISHED',status};const home=number(fixture?.goals?.home),away=number(fixture?.goals?.away);if(home===null||away===null)return{ok:false,error:'FINAL_SCORE_REQUIRED'};return{ok:true,home,away,status,source,observedAt:new Date().toISOString(),fixtureRow:fixture};}
async function archiveOfficialFixture(env={},official={},options={}){const row=official?.fixtureRow,atMs=timeMs(options.at),attemptedAt=new Date(atMs).toISOString(),nextRetryAt=new Date(atMs+60*60*1000).toISOString();if(!row?.fixture?.id)return{archived:false,attemptedAt,nextRetryAt,blocker:'OFFICIAL_FIXTURE_ARCHIVE_ROW_REQUIRED'};try{const result=await ingestSeasonFixtures(env,[row],{leagueId:row?.league?.id,season:row?.league?.season,source:'shadow-settlement-official-result-v1'});return result?.ok===true&&Number(result?.count)>0?{archived:true,attemptedAt,archivedAt:attemptedAt,fixtureId:String(row.fixture.id),competitionId:result.competitionId||null,season:result.season||null}:{archived:false,attemptedAt,nextRetryAt,blocker:result?.reason||'OFFICIAL_FIXTURE_ARCHIVE_EMPTY'};}catch(error){return{archived:false,attemptedAt,nextRetryAt,blocker:'OFFICIAL_FIXTURE_ARCHIVE_FAILED',detail:clean(error?.message||error)};}}
function deliveryComplete(record={}){const publication=record?.settlement?.publication;if(!publication)return false;return publication.telegram?.completed===true&&publication.x?.completed===true;}
const SETTLEMENT_SCAN_BATCH_SIZE=50;
// 2026-09-15 (real CEO report, confirmed by direct production evidence after PR #1567 deployed:
// recordId 74684338:totals:under-79-5:79-5 still had settlementResolution===null -- never even
// attempted once -- while three far-older legacy records (asian_handicap picks from 2026-09-13,
// keyed by a hash-style fixtureId with no numeric api-football id) kept winning every available
// slot under the new strict oldest-first priority, hour after hour, because their blocker
// (OFFICIAL_FIXTURE_EXACT_MATCH_NOT_FOUND) isn't in the permanent list -- it's meant to allow a
// genuinely pending official result to be retried later -- so they re-qualify on a 1-hour cooldown
// and, being drastically older than anything else, always re-take the front of the age-sorted
// queue. A same-day exact team-name lookup against api-football's already-finished fixture list
// does not change on retry, so once it has failed the same way several times in a row it will
// never succeed no matter how many more times it's retried -- continuing to retry it is pure
// starvation of every genuinely newer, resolvable record, not real progress. Escalating to
// permanent after repeated identical failures closes this without touching the matching logic
// itself or shortening the retry window for a blocker that has only failed once or twice so far.
const STARVATION_QUARANTINE_THRESHOLD=3;
// 2026-09-17 (real CEO report: "sigo sin recibir a Telegram los resultados de todos los picks"):
// the 3-strike escalation above used to apply identically to every blocker, including ones that
// are genuinely time-dependent and WILL resolve with more waiting -- EVENT_NOT_FINISHED (a
// postponed match, a slow official-status update), OFFICIAL_FIXTURE_EXACT_MATCH_NOT_FOUND /
// OFFICIAL_FIXTURE_RESULT_UNAVAILABLE (the 2026-09-15 comment above already says this one is
// "meant to allow a genuinely pending official result to be retried later"), and the rapid-sports
// equivalents. A record hitting one of these 3 times in ~3h (the 1h cooldown) got permanently
// abandoned even if the real-world event simply hadn't finished yet -- its result then never
// reaches Telegram, silently, forever. Only escalate these specific blockers once the record is
// old enough (24h past kickoff, or since observedAt/createdAt for LIVE picks which never carry a
// kickoff) that continuing to wait is genuinely hopeless -- not just "failed 3 times".
const TIME_DEPENDENT_BLOCKERS=new Set(['EVENT_NOT_FINISHED','OFFICIAL_FIXTURE_EXACT_MATCH_NOT_FOUND','OFFICIAL_FIXTURE_RESULT_UNAVAILABLE','RAPID_SPORTS_EVENT_NOT_FINISHED','RAPID_SPORTS_SETTLED_RECORD_NOT_FOUND']);
const TIME_DEPENDENT_QUARANTINE_AGE_MS=24*60*60*1000;
function blockerAgeMs(record={},nowMs=Date.now()){
  const kickoff=Date.parse(record?.publication?.kickoff||'');
  if(Number.isFinite(kickoff))return Math.max(0,nowMs-kickoff);
  const observed=Date.parse(record?.observedAt||record?.publication?.observedAt||record?.createdAt||'');
  // Age unknown (no kickoff/observedAt/createdAt at all) must default to "old enough" -- the real
  // legacy records that motivated the original 3-strike fix are exactly this shape, and treating
  // unknown age as "brand new" would let them re-qualify forever, reopening the starvation bug.
  return Number.isFinite(observed)?Math.max(0,nowMs-observed):null;
}
function blockedResolution(record={},blocker,attemptedAt,basePermanent=false){
  const previous=record?.settlementResolution,consecutiveBlockCount=previous?.blocker===blocker?(Number(previous?.consecutiveBlockCount)||1)+1:1;
  const streakExhausted=consecutiveBlockCount>=STARVATION_QUARANTINE_THRESHOLD;
  const age=blockerAgeMs(record,Date.parse(attemptedAt));
  const oldEnough=!TIME_DEPENDENT_BLOCKERS.has(blocker)||age===null||age>=TIME_DEPENDENT_QUARANTINE_AGE_MS;
  const permanent=basePermanent===true||(streakExhausted&&oldEnough);
  const nextRetryAt=permanent?null:new Date(Date.parse(attemptedAt)+60*60*1000).toISOString();
  return{status:'BLOCKED',blocker,attemptedAt,permanent,nextRetryAt,consecutiveBlockCount};
}
// 2026-09-15 (real CEO report, confirmed by direct production evidence: recordIds
// 74684338:totals:under-79-5:79-5 and 74686330:totals:under-92-5:92-5, approved and published at
// 09:07/09:17 UTC, STILL had settlementResolution===null after 30+ real minutes and multiple
// confirmed real cron ticks past the time-bucket rotation fix (rotatedScanOrder, same-day, earlier
// commit) that was meant to fix exactly this). A time-based rotation only probabilistically visits
// a different slice of the key space each tick -- it never guarantees the two oldest, most overdue
// records specifically get picked, so a backlog of other approved records that keep re-qualifying
// every tick can still crowd them out indefinitely if they happen to land in the rotated window
// more often. This scan now reads every eligible candidate in one pass (already one bounded
// KV list() call; the batching below is concurrency, not a stopping point) and always prioritizes
// the longest-waiting unsettled approvals first -- deterministically, not by luck of key order or
// timing. Nothing can be starved forever: the oldest record always wins the next available slot.
function ageMs(record={},nowMs=Date.now()){const t=Date.parse(record?.observedAt||record?.publication?.observedAt||record?.createdAt||'');return Number.isFinite(t)?Math.max(0,nowMs-t):0;}
async function recordsToSettle(env,limit=5,nowMs=Date.now()){
  if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get)return[];
  const listed=await env.LIVE_KV.list({prefix:'betpro:shadow:picks:',limit:1000}),keys=(listed?.keys||[]).filter(item=>!item.name.endsWith(':latest'));
  const approvedCandidates=[],settledCandidates=[];
  for(let index=0;index<keys.length;index+=SETTLEMENT_SCAN_BATCH_SIZE){
    const batch=await Promise.all(keys.slice(index,index+SETTLEMENT_SCAN_BATCH_SIZE).map(async item=>{try{const raw=await env.LIVE_KV.get(item.name);return raw?JSON.parse(raw):null;}catch{return null;}}));
    for(const record of batch){
      if(!record)continue;
      const alreadySettled=record?.settlement?.settled===true||clean(record.state)===SETTLED_STATE;
      if(alreadySettled){
        const learning=record?.settlement?.historicalLearning,retryAt=Date.parse(learning?.nextRetryAt||''),learningDue=learning?.archived!==true&&(!Number.isFinite(retryAt)||Date.now()>=retryAt);
        if(!deliveryComplete(record)||learningDue)settledCandidates.push(record);
      }else if(APPROVED_STATES.has(clean(record.state))){
        const resolution=record?.settlementResolution,retryAt=Date.parse(resolution?.nextRetryAt||'');
        if(resolution?.permanent===true)continue;
        if(Number.isFinite(retryAt)&&Date.now()<retryAt)continue;
        const kickoff=Date.parse(record.publication?.kickoff||'');
        if(!Number.isFinite(kickoff)||Date.now()>=kickoff+90*60*1000)approvedCandidates.push(record);
      }
    }
  }
  approvedCandidates.sort((a,b)=>ageMs(b,nowMs)-ageMs(a,nowMs));
  return[...approvedCandidates,...settledCandidates].slice(0,limit);
}
function resolvedFromSettlement(record={}){const settlement=record?.settlement||{};const score=settlement?.score||settlement?.resolvedScore||settlement?.officialResult&&{home:settlement.officialResult.home,away:settlement.officialResult.away,total:number(settlement.officialResult.home)+number(settlement.officialResult.away)};if(!settlement.settled||!clean(settlement.outcome)||score?.home===null||score?.home===undefined||score?.away===null||score?.away===undefined)return null;return{ok:true,outcome:settlement.outcome,reason:clean(settlement.reason||record.resultReason||settlement.explanation),explanation:clean(settlement.explanation||record.resultExplanation),score:{home:number(score.home),away:number(score.away),total:number(score.total)??(number(score.home)+number(score.away))},resolver:settlement.resolver||'persisted_official_settlement'};}
async function persistRecord(env,record){await env.LIVE_KV.put(keyFor(record),JSON.stringify(record));await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key:keyFor(record),recordId:record.recordId,createdAt:record.createdAt,state:record.state,settledAt:record?.settlement?.settledAt||null,outcome:record?.settlement?.outcome||record.outcome||null}));}
export async function runAutomaticShadowSettlement(env={},options={}){
 if(!enabled(env.BETPRO_AUTO_SETTLEMENT_ENABLED))return{ok:true,skipped:true,reason:'AUTO_SETTLEMENT_DISABLED'};
 if(!env?.LIVE_KV?.put)return{ok:false,skipped:true,reason:'LIVE_KV_REQUIRED'};
 const records=await recordsToSettle(env,Math.max(1,Math.min(10,Number(env.BETPRO_AUTO_SETTLEMENT_LIMIT||5))),options.at??Date.now()),results=[];
 for(const initialRecord of records){
  let record=initialRecord,resolved=resolvedFromSettlement(record),newlySettled=false,official=null;
  const rapidFamily=rapidSportFamily(record);
  if(!resolved){
    official=rapidFamily?await rapidSportsFixtureResult(env,record,{...options,record}):await fixtureResult(env,record.fixtureId,{...options,record});if(!official.ok){const attemptedAt=new Date(options.at??Date.now()).toISOString(),basePermanent=official.permanent===true||['FIXTURE_ID_REQUIRED','OFFICIAL_FIXTURE_RECOVERY_METADATA_REQUIRED','OFFICIAL_FIXTURE_IDENTITY_AMBIGUOUS','RAPID_SPORTS_FAMILY_REQUIRED'].includes(official.error),settlementResolution=blockedResolution(record,official.error,attemptedAt,basePermanent);record={...record,settlementResolution};await persistRecord(env,record);results.push({recordId:record.recordId,settled:false,blocker:official.error,permanent:settlementResolution.permanent,nextRetryAt:settlementResolution.nextRetryAt});continue;}
    if(rapidFamily)resolved=settleRapidSports(record,official);else if(isCardMarket(record)){const cardEvidence=await officialCardEvidence(env,official,record,options);resolved=cardEvidence.ok?settleCardMarket(record,cardEvidence,official):{ok:false,blocker:cardEvidence.error||'OFFICIAL_CARD_EVIDENCE_REQUIRED'};}else resolved=settle(record,official.home,official.away);if(!resolved.ok){const attemptedAt=new Date(options.at??Date.now()).toISOString(),settlementResolution=blockedResolution(record,resolved.blocker,attemptedAt,false);record={...record,settlementResolution};await persistRecord(env,record);results.push({recordId:record.recordId,settled:false,blocker:resolved.blocker,permanent:settlementResolution.permanent,nextRetryAt:settlementResolution.nextRetryAt});continue;}
    const historicalLearning=rapidFamily?{archived:true,attemptedAt:new Date(options.at??Date.now()).toISOString(),archivedAt:new Date(options.at??Date.now()).toISOString(),note:'NOT_APPLICABLE_RAPID_SPORTS_ALREADY_IN_SETTLED_BACKFILL'}:await archiveOfficialFixture(env,official,options),settledAt=new Date(options.at??Date.now()).toISOString(),settlement={settled:true,outcome:resolved.outcome,reason:resolved.reason,score:resolved.score,closingOdds:null,capturedOdds:number(record.odds??record.publication?.odds),clv:null,settledAt,source:rapidFamily?'automatic_rapid_sports_settled_backfill':'automatic_official_result',officialResult:{home:official.home,away:official.away,status:official.status,source:official.source,observedAt:official.observedAt,cardCounts:resolved.cardCounts||null,cardEvidenceSource:resolved.cardEvidenceSource||null},historicalLearning,explanation:resolved.explanation,resolver:resolved.resolver,publication:{telegram:{completed:false},x:{completed:false}}};
    const auditTrail=[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'PICK_AUTOMATICALLY_SETTLED',at:settledAt,outcome:resolved.outcome,score:resolved.score,explanation:resolved.explanation,source:settlement.source,externalEffectsExecuted:false}];
    record={...record,state:SETTLED_STATE,outcome:resolved.outcome,closingOdds:null,clv:null,resultReason:resolved.reason,resultExplanation:resolved.explanation,settlement,auditTrail};
    await persistRecord(env,record);newlySettled=true;
  }
  if(record?.settlement?.historicalLearning?.archived!==true){
    if(rapidFamily){record={...record,settlement:{...record.settlement,historicalLearning:{archived:true,attemptedAt:new Date(timeMs(options.at)).toISOString(),archivedAt:new Date(timeMs(options.at)).toISOString(),note:'NOT_APPLICABLE_RAPID_SPORTS_ALREADY_IN_SETTLED_BACKFILL'}}};await persistRecord(env,record);}
    else{official=official||await fixtureResult(env,record.fixtureId,{...options,record});const historicalLearning=official?.ok?await archiveOfficialFixture(env,official,options):{archived:false,attemptedAt:new Date(timeMs(options.at)).toISOString(),nextRetryAt:new Date(timeMs(options.at)+60*60*1000).toISOString(),blocker:official?.error||'OFFICIAL_FIXTURE_RESULT_UNAVAILABLE'};record={...record,settlement:{...record.settlement,historicalLearning}};await persistRecord(env,record);}
  }
  const telegram=await publishSettlementToTelegram(env,record,resolved,options).catch(error=>({ok:false,completed:false,error:clean(error?.message||error),externalEffectsExecuted:false}));
  const x=await publishSettlementToX(env,record,resolved,options).catch(error=>({ok:false,completed:false,error:clean(error?.message||error),externalEffectsExecuted:false}));
  const publishedAt=new Date(options.at??Date.now()).toISOString(),publication={telegram,x,completed:telegram.completed===true&&x.completed===true,updatedAt:publishedAt};
  const deliveryEvent={event:'SETTLEMENT_PUBLICATION_ATTEMPTED',at:publishedAt,telegramCompleted:telegram.completed===true,xCompleted:x.completed===true,xReplyToPostId:x.replyToPostId||null,externalEffectsExecuted:telegram.externalEffectsExecuted===true||x.externalEffectsExecuted===true};
  record={...record,settlement:{...record.settlement,publication},auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),deliveryEvent]};
  await persistRecord(env,record);
  results.push({recordId:record.recordId,settled:true,newlySettled,outcome:resolved.outcome,score:resolved.score,explanation:resolved.explanation,publication});
 }
 const settledCount=results.filter(r=>r.settled).length,newlySettledCount=results.filter(r=>r.newlySettled).length,blockers={};for(const result of results){const code=clean(result?.blocker||result?.error);if(code)blockers[code]=(blockers[code]||0)+1;}const runStatus={model:'betpro-automatic-settlement-run-v1',at:new Date(options.at??Date.now()).toISOString(),attempted:records.length,settled:settledCount,newlySettled:newlySettledCount,blockers};await env.LIVE_KV.put(SETTLEMENT_RUN_STATUS_KEY,JSON.stringify(runStatus));
 return{ok:true,attempted:records.length,settled:settledCount,newlySettled:newlySettledCount,blockers,results,safety:{automaticBetting:false,payments:false,publication:true,officialResultRequired:true,unsupportedMarketsFailClosed:true,resultPersistedBeforePublication:true,channelRetriesIndependent:true,xRequiresOriginalPublication:true,officialFixtureArchivedForLearning:true,operationalRunStatusPersisted:true}};
}
export{settle as resolveOfficialScoreOutcome,settleCardMarket as resolveOfficialCardOutcome,officialCardEvidence,isCardMarket,fixtureResult,archiveOfficialFixture,settlementMessage,settlementXText,settlementDestinations,originalTelegramDelivery,originalXPublication,outcomePresentation,recordsToSettle,SETTLEMENT_RUN_STATUS_KEY,rapidSportFamily,rapidSportsFixtureResult,settleRapidSports,friendlyMarket,friendlySelection,blockedResolution,STARVATION_QUARANTINE_THRESHOLD};
export default{runAutomaticShadowSettlement,resolveOfficialScoreOutcome:settle,publishSettlementToTelegram,publishSettlementToX};
