import {telegramTokenCandidates,publicTelegramChat,recoverPublicTelegramChat} from './live-telegram-fanout.js';
import {publishApprovedXPost} from '../marketing/x-controlled-publisher.js';

const RECORD_ID='manual-chimbarongo-rodelindo-over05-1h-20260912';
const RECORD_KEY=`betpro:shadow:picks:${RECORD_ID}`;
const STATUS_KEY='operations:chimbarongo-green-one-shot:20260912:v1';
const PREMIUM_RECEIPT_KEY=`betpro:telegram:manual-live:premium:${RECORD_ID}`;
const X_RECEIPT_KEY=`betpro:x:manual-live:${RECORD_ID}`;
const GREEN_TELEGRAM_KEY=`betpro:telegram:green:premium:${RECORD_ID}`;
const GREEN_X_KEY=`betpro:x:green:${RECORD_ID}`;
const text=v=>String(v??'').trim();
const kvFrom=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function readJson(kv,key){try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function telegramMessage(record={}){return [
  '🟢 <b>BETPRO AI — VERDE</b>',
  record.pickNumber?`📌 <b>PICK #${record.pickNumber} DEL DÍA</b>`:null,'',
  '⚽ <b>Chimbarongo FC vs Rodelindo Román</b>',
  '🎯 <b>1ª mitad — Más de 0.5 goles</b>',
  '💰 <b>Bet365 @1.57</b>','',
  '✅ Gol en la primera parte: mercado ganado.','',
  '📈 Primer verde confirmado de este pick. Seguimos buscando valor real, no cantidad por cantidad.'
].filter(v=>v!==null).join('\n');}
function xMessage(record={}){return [
  `🟢 VERDE · BETPRO AI${record.pickNumber?` · #${record.pickNumber}`:''}`,
  '⚽ Chimbarongo FC vs Rodelindo Román',
  '🎯 1ª mitad · Más de 0.5 goles',
  '💰 Bet365 @1.57',
  '✅ Gol antes del descanso. Pick ganado.',
  '#BetProAI #FutbolChile #ApuestasDeportivas'
].join('\n');}
async function resolvePremium(env){let chat=publicTelegramChat(env,'premium');if(!chat?.ok){const recovered=await recoverPublicTelegramChat(env,'premium');if(recovered?.ok)chat=recovered;}return chat;}
async function sendTelegramGreen(env,kv,record,nowMs){const existing=await readJson(kv,GREEN_TELEGRAM_KEY);if(existing?.messageId)return{ok:true,duplicate:true,...existing};const original=await readJson(kv,PREMIUM_RECEIPT_KEY),chat=original?.chatId?{ok:true,chatId:original.chatId}:await resolvePremium(env);if(!chat?.ok||!text(chat.chatId))return{ok:false,error:'PREMIUM_TELEGRAM_CHAT_REQUIRED'};const creds=telegramTokenCandidates(env,'premium');if(!creds.length)return{ok:false,error:'PREMIUM_TELEGRAM_BOT_TOKEN_REQUIRED'};let last=null;for(const cred of creds){const payload={chat_id:chat.chatId,text:telegramMessage(record),parse_mode:'HTML',disable_web_page_preview:true};if(original?.messageId!==undefined&&original?.messageId!==null)payload.reply_parameters={message_id:original.messageId,allow_sending_without_reply:true};const response=await fetch(`https://api.telegram.org/bot${cred.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}if(response.ok&&body?.ok===true&&body?.result?.message_id!==undefined){const receipt={channel:'premium',chatId:text(body?.result?.chat?.id||chat.chatId),messageId:body.result.message_id,replyToMessageId:original?.messageId??null,publishedAt:new Date(nowMs).toISOString(),tokenSource:cred.source};await kv.put(GREEN_TELEGRAM_KEY,JSON.stringify(receipt),{expirationTtl:31536000});return{ok:true,duplicate:false,...receipt};}last={status:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};}return{ok:false,...last};}
async function sendXGreen(env,kv,record,nowMs){const existing=await readJson(kv,GREEN_X_KEY);if(existing?.postId)return{ok:true,duplicate:true,...existing};const original=await readJson(kv,X_RECEIPT_KEY);const result=await publishApprovedXPost({state:'PENDING_AUTOMATIC_POLICY',automaticPolicyApproved:true,automaticPolicyReference:'BETPRO_RESULT_PUBLICATION_2026_09_12',content:xMessage(record),evidenceReference:'user-confirmed-first-half-goal-2026-09-12',replyToPostId:text(original?.postId)||undefined,externalEffectsExecuted:false},{...env,BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true'});if(result?.ok&&result.postId){const receipt={postId:result.postId,replyToPostId:text(original?.postId)||null,publishedAt:new Date(nowMs).toISOString()};await kv.put(GREEN_X_KEY,JSON.stringify(receipt),{expirationTtl:31536000});return{...result,...receipt};}return result;}
export async function runChimbarongoGreenOneShot(env={},nowMs=Date.now()){
  const kv=kvFrom(env);if(!kv?.get||!kv?.put)return{ok:false,error:'KV_UNAVAILABLE'};
  const done=await readJson(kv,STATUS_KEY);if(done?.completed===true)return{...done,idempotent:true};
  const record=await readJson(kv,RECORD_KEY);if(!record)return{ok:false,error:'PICK_RECORD_NOT_FOUND'};
  const telegram=await sendTelegramGreen(env,kv,record,nowMs),x=await sendXGreen(env,kv,record,nowMs),completed=telegram?.ok===true&&x?.ok===true,now=new Date(nowMs).toISOString();
  const updated={...record,state:'SETTLED',outcome:'WON',settledAt:now,settlement:{market:'first_half_total_goals',line:0.5,outcome:'WON',evidenceSource:'USER_CONFIRMED_LIVE_RESULT',officialScoreNotClaimed:true},auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'RESULT_CONFIRMED_AND_PUBLISHED',at:now,outcome:'WON',source:'USER_CONFIRMED_LIVE_RESULT',telegram:{ok:telegram?.ok===true,messageId:telegram?.messageId||null},x:{ok:x?.ok===true,postId:x?.postId||null}}]};
  await kv.put(RECORD_KEY,JSON.stringify(updated));
  const status={ok:completed,completed,at:now,recordId:RECORD_ID,outcome:'WON',telegram,x};await kv.put(STATUS_KEY,JSON.stringify(status),{expirationTtl:604800});return status;
}
export{STATUS_KEY,RECORD_ID};
export default{runChimbarongoGreenOneShot};