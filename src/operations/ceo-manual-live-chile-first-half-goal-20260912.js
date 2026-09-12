import {telegramTokenCandidates,publicTelegramChat,recoverPublicTelegramChat} from './live-telegram-fanout.js';
import {publishApprovedXPost} from '../marketing/x-controlled-publisher.js';

const RECORD_ID='manual-chimbarongo-rodelindo-over05-1h-20260912';
const RECORD_KEY=`betpro:shadow:picks:${RECORD_ID}`;
const STATUS_KEY='operations:ceo-manual-live:chimbarongo-rodelindo-over05-1h-20260912:v3';
const PICK_DAY='2026-09-12';
const PICK_MAP_KEY=`betpro:picks:daily-number:${PICK_DAY}:${RECORD_ID}`;
const PICK_COUNTER_KEY=`betpro:picks:daily-counter:${PICK_DAY}`;
const TELEGRAM_RECEIPT_KEY=`betpro:telegram:manual-live:premium:${RECORD_ID}`;
const TELEGRAM_NORMALIZED_KEY=`${TELEGRAM_RECEIPT_KEY}:normalized:v2`;
const X_RECEIPT_KEY=`betpro:x:manual-live:${RECORD_ID}`;
const ODDS=1.57;
const text=v=>String(v??'').trim();
const kvFrom=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function readJson(kv,key){try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function ensurePickNumber(kv){const mapped=Number(await kv.get(PICK_MAP_KEY));if(Number.isFinite(mapped)&&mapped>0)return mapped;const current=Math.max(0,Number(await kv.get(PICK_COUNTER_KEY))||0),next=current+1;await kv.put(PICK_COUNTER_KEY,String(next),{expirationTtl:172800});await kv.put(PICK_MAP_KEY,String(next),{expirationTtl:172800});return next;}
function telegramMessage(pickNumber){return [
  '🚨 <b>BETPRO AI — PICK LIVE</b>',
  `📌 <b>PICK #${pickNumber} DEL DÍA</b>`,'',
  '⚽ <b>Chimbarongo FC vs Rodelindo Román</b>',
  '🏆 Chile · Tercera División',
  '⏱ <b>LIVE</b> · 0-0 observado alrededor del 12\'','',
  '🎯 <b>1ª mitad — Más de 0.5 goles</b>',
  `<b>Cuota Bet365:</b> ${ODDS.toFixed(2)}`,'',
  '📊 <b>Contexto:</b> los partidos de Chimbarongo promedian 2.62 goles totales esta temporada (21 GF, 34 GC en 21) y los de Rodelindo 2.90 (24 GF, 37 GC en 21). Rodelindo ha encajado en 15 de sus últimos 17 partidos y el H2H de esta temporada acabó 1-1. En directo se observó además córner reciente de Chimbarongo y quedaban más de 30 minutos de primera parte para un único gol.','',
  '⚠️ Ningún pronóstico garantiza el resultado. Juego responsable.'
].join('\n');}
function xMessage(pickNumber){return [
  `🚨 PICK LIVE · BETPRO AI · #${pickNumber}`,
  '⚽ Chimbarongo FC vs Rodelindo Román',
  '🎯 1ª mitad · Más de 0.5 goles',
  `💰 Bet365 @${ODDS.toFixed(2)}`,
  '📊 2.62 y 2.90 goles totales/partido · Rodelindo encajó en 15/17',
  '#FutbolChile #ApuestasDeportivas #BetProAI'
].join('\n');}
async function resolvePremium(env){let chat=publicTelegramChat(env,'premium');if(!chat?.ok){const recovered=await recoverPublicTelegramChat(env,'premium');if(recovered?.ok)chat=recovered;}return chat;}
async function editExistingPremium(env,kv,existing,pickNumber,nowMs){if(!existing?.messageId||!existing?.chatId)return null;if(await kv.get(TELEGRAM_NORMALIZED_KEY))return{ok:true,duplicate:true,normalized:true,...existing};const creds=telegramTokenCandidates(env,'premium');let last=null;for(const cred of creds){const response=await fetch(`https://api.telegram.org/bot${cred.token}/editMessageText`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:existing.chatId,message_id:existing.messageId,text:telegramMessage(pickNumber),parse_mode:'HTML',disable_web_page_preview:true})});let body={};try{body=await response.json();}catch{}if(response.ok&&body?.ok===true){const normalized={...existing,normalized:true,normalizedAt:new Date(nowMs).toISOString(),tokenSource:cred.source};await kv.put(TELEGRAM_NORMALIZED_KEY,JSON.stringify(normalized),{expirationTtl:31536000});return{ok:true,duplicate:true,...normalized};}last={status:response.status,error:text(body?.description)||'TELEGRAM_EDIT_FAILED'};}return{ok:false,...existing,...last};}
async function sendPremium(env,kv,pickNumber,nowMs){const existing=await readJson(kv,TELEGRAM_RECEIPT_KEY);if(existing?.messageId){const edited=await editExistingPremium(env,kv,existing,pickNumber,nowMs);return edited||{ok:true,duplicate:true,...existing};}const chat=await resolvePremium(env);if(!chat?.ok||!text(chat.chatId))return{ok:false,error:'PREMIUM_TELEGRAM_CHAT_REQUIRED'};const creds=telegramTokenCandidates(env,'premium');if(!creds.length)return{ok:false,error:'PREMIUM_TELEGRAM_BOT_TOKEN_REQUIRED'};let last=null;for(const cred of creds){const response=await fetch(`https://api.telegram.org/bot${cred.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chat.chatId,text:telegramMessage(pickNumber),parse_mode:'HTML',disable_web_page_preview:true})});let body={};try{body=await response.json();}catch{}if(response.ok&&body?.ok===true&&body?.result?.message_id!==undefined){const receipt={channel:'premium',chatId:text(body?.result?.chat?.id||chat.chatId),messageId:body.result.message_id,publishedAt:new Date(nowMs).toISOString(),tokenSource:cred.source,normalized:true};await kv.put(TELEGRAM_RECEIPT_KEY,JSON.stringify(receipt),{expirationTtl:31536000});await kv.put(TELEGRAM_NORMALIZED_KEY,JSON.stringify(receipt),{expirationTtl:31536000});return{ok:true,duplicate:false,...receipt};}last={status:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};}return{ok:false,...last};}
async function sendX(env,kv,pickNumber,nowMs){const existing=await readJson(kv,X_RECEIPT_KEY);if(existing?.postId)return{ok:true,duplicate:true,...existing};const result=await publishApprovedXPost({state:'CEO_MANUAL_OVERRIDE',humanReviewApproved:true,approvedBy:'CEO_MANUAL_OVERRIDE',approvalReference:'explicit-chat-approval-2026-09-12-chimbarongo-rodelindo-over05-1h',content:xMessage(pickNumber),evidenceReference:'user-supplied-bet365-live-screenshot-and-current-odds-1.57',externalEffectsExecuted:false},env);if(result?.ok&&result.postId){const receipt={postId:result.postId,publishedAt:new Date(nowMs).toISOString(),approvalMode:result.approvalMode};await kv.put(X_RECEIPT_KEY,JSON.stringify(receipt),{expirationTtl:31536000});return{...result,...receipt};}return result;}
export async function runCeoManualChileFirstHalfGoal(env={},nowMs=Date.now()){
  const kv=kvFrom(env);if(!kv?.get||!kv?.put)return{ok:false,error:'KV_UNAVAILABLE'};
  const done=await readJson(kv,STATUS_KEY);if(done?.completed===true){const existingTelegram=await readJson(kv,TELEGRAM_RECEIPT_KEY);if(existingTelegram?.messageId&&!await kv.get(TELEGRAM_NORMALIZED_KEY))await editExistingPremium(env,kv,existingTelegram,done.pickNumber,nowMs).catch(()=>null);return{...done,idempotent:true};}
  const pickNumber=await ensurePickNumber(kv),now=new Date(nowMs).toISOString();
  let record=await readJson(kv,RECORD_KEY);if(!record){record={recordId:RECORD_ID,fixtureId:'manual-chimbarongo-rodelindo-2026-09-12',state:'HUMAN_APPROVED',createdAt:now,approvedAt:now,pickDay:PICK_DAY,pickNumber,odds:ODDS,market:'first_half_total_goals',selection:'over',line:0.5,humanReviewApproved:true,humanReviewDecision:{decision:'APPROVE',approvedBy:'CEO_ALVARO',approvalReference:'explicit-chat-approval-2026-09-12',destinations:['premium'],x:true},publication:{homeTeam:'Chimbarongo FC',awayTeam:'Rodelindo Román',competition:'Chile - Tercera División',status:'LIVE',live:true,minute:12,score:'0-0',market:'first_half_total_goals',selection:'over',line:0.5,odds:ODDS,bet365Verified:true,bet365VerificationSource:'CEO_REAL_TIME_APP_OBSERVATION',manualOverride:true,committeeApproved:false,modelProbability:null,expectedValue:null,evidenceReference:'user-supplied-bet365-live-screenshot-and-current-odds-1.57',sportsThesis:'Chimbarongo: 21 GF y 34 GC en 21 partidos (2.62 goles totales/partido). Rodelindo: 24 GF y 37 GC en 21 (2.90 totales/partido), encajó en 15 de sus últimos 17 y el H2H de esta temporada terminó 1-1. En directo, 0-0 alrededor del minuto 12 y córner reciente de Chimbarongo.'},delivery:{publicFanout:[]},auditTrail:[{event:'CEO_MANUAL_LIVE_OVERRIDE_CREATED',at:now,externalEffectsExecuted:false}]};await kv.put(RECORD_KEY,JSON.stringify(record));await kv.put('betpro:shadow:picks:latest',JSON.stringify({key:RECORD_KEY,recordId:RECORD_ID,createdAt:now,state:record.state}));}
  const premium=await sendPremium(env,kv,pickNumber,nowMs);const x=await sendX(env,kv,pickNumber,nowMs);const completed=premium?.ok===true&&x?.ok===true;const updated={...record,state:premium?.ok===true?'HUMAN_APPROVED_TELEGRAM_SENT':'HUMAN_APPROVED',delivery:{...(record.delivery||{}),publicFanout:premium?.ok?[{channel:'premium',ok:true,chatId:premium.chatId,messageId:premium.messageId,publishedAt:premium.publishedAt}]:[]},publicationDelivery:{...(record.publicationDelivery||{}),x:x?.ok?{ok:true,sent:true,postId:x.postId,publishedAt:x.publishedAt}:undefined},x:x?.ok?{sent:true,postId:x.postId,publishedAt:x.publishedAt}:undefined,auditTrail:[...(record.auditTrail||[]),{event:'CEO_MANUAL_LIVE_PUBLICATION_ATTEMPT',at:now,premium:{ok:premium?.ok===true,duplicate:premium?.duplicate===true},x:{ok:x?.ok===true,duplicate:x?.duplicate===true,postId:x?.postId||null}}]};await kv.put(RECORD_KEY,JSON.stringify(updated));const status={ok:completed,completed,at:now,recordId:RECORD_ID,pickNumber,odds:ODDS,premium,x,manualOverride:true,publicBrandingNormalized:true,freeChannelPublished:false,settlement:{automatic:false,reason:'FIRST_HALF_TOTAL_REQUIRES_HALF_TIME_SPECIFIC_OFFICIAL_SETTLEMENT'}};await kv.put(STATUS_KEY,JSON.stringify(status),{expirationTtl:604800});return status;}
export{RECORD_ID,RECORD_KEY,STATUS_KEY};
export default{runCeoManualChileFirstHalfGoal};
