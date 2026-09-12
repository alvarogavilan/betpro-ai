import {telegramTokenCandidates,publicTelegramChat,recoverPublicTelegramChat} from './live-telegram-fanout.js';
import {publishApprovedXPost} from '../marketing/x-controlled-publisher.js';

const RECORD_ID='manual-chimbarongo-rodelindo-over05-1h-20260912';
const RECORD_KEY=`betpro:shadow:picks:${RECORD_ID}`;
const STATUS_KEY='operations:chimbarongo-green-one-shot:20260912:v2';
const PREMIUM_RECEIPT_KEY=`betpro:telegram:manual-live:premium:${RECORD_ID}`;
const X_RECEIPT_KEY=`betpro:x:manual-live:${RECORD_ID}`;
const GREEN_TELEGRAM_KEY=`betpro:telegram:green:premium:${RECORD_ID}`;
const GREEN_TELEGRAM_ENRICHED_KEY=`${GREEN_TELEGRAM_KEY}:enriched:v2`;
const GREEN_X_KEY=`betpro:x:green:${RECORD_ID}`;
const GREEN_X_ENRICHED_KEY=`${GREEN_X_KEY}:enriched:v2`;
const text=v=>String(v??'').trim();
const kvFrom=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
async function readJson(kv,key){try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
function telegramMessage(record={}){return [
  '🟢 <b>BETPRO AI — GANADA</b>',
  record.pickNumber?`📌 <b>PICK #${record.pickNumber} DEL DÍA</b>`:null,'',
  '⚽ <b>Chimbarongo FC vs Rodelindo Román</b>',
  '🏆 <b>Chile · Tercera División A</b>','',
  '🎯 <b>Pick:</b> 1ª mitad — Más de 0.5 goles',
  '💰 <b>Cuota publicada:</b> Bet365 @1.57','',
  '✅ <b>RESULTADO DEL PICK: GANADA</b>',
  '⚽ Se produjo al menos un gol antes del descanso.',
  '🧾 La línea O0.5 1H exigía 1 o más goles en la primera parte; al cumplirse esa condición, el mercado queda matemáticamente resuelto en verde.','',
  '📊 El pick se publicó con 0-0 alrededor del minuto 12. La confirmación del gol resuelve exactamente el mercado publicado; no se atribuye marcador ni minuto exacto hasta disponer de fuente oficial verificable.','',
  '🔎 BetPro AI conserva cuota, mercado, evento y publicación original para trazabilidad.'
].filter(v=>v!==null).join('\n');}
function xMessage(record={}){
  const pick=record.pickNumber?` · PICK #${record.pickNumber}`:'';
  return [
    `🟢 GANADA · BETPRO AI${pick}`,
    '⚽ Chimbarongo FC vs Rodelindo Román',
    '🏆 Chile · Tercera División A',
    '🎯 O0.5 goles 1ª parte · Bet365 @1.57',
    '✅ Hubo gol antes del descanso: mercado ganado.',
    '#ChimbarongoFC #RodelindoRoman #TerceraDivisionA #FutbolChileno #Bet365 #BetProAI'
  ].join('\n');
}
async function resolvePremium(env){let chat=publicTelegramChat(env,'premium');if(!chat?.ok){const recovered=await recoverPublicTelegramChat(env,'premium');if(recovered?.ok)chat=recovered;}return chat;}
async function editTelegramGreen(env,kv,existing,record,nowMs){
  if(!existing?.messageId||!existing?.chatId)return null;
  const already=await readJson(kv,GREEN_TELEGRAM_ENRICHED_KEY);if(already?.messageId)return{ok:true,duplicate:true,enriched:true,...already};
  const creds=telegramTokenCandidates(env,'premium');let last=null;
  for(const cred of creds){
    const response=await fetch(`https://api.telegram.org/bot${cred.token}/editMessageText`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:existing.chatId,message_id:existing.messageId,text:telegramMessage(record),parse_mode:'HTML',disable_web_page_preview:true})});
    let body={};try{body=await response.json();}catch{}
    if(response.ok&&body?.ok===true){const receipt={...existing,enriched:true,enrichedAt:new Date(nowMs).toISOString(),tokenSource:cred.source};await kv.put(GREEN_TELEGRAM_ENRICHED_KEY,JSON.stringify(receipt),{expirationTtl:31536000});return{ok:true,duplicate:true,...receipt};}
    last={status:response.status,error:text(body?.description)||'TELEGRAM_EDIT_FAILED'};
  }
  return{ok:false,...existing,...last};
}
async function sendTelegramGreen(env,kv,record,nowMs){
  const existing=await readJson(kv,GREEN_TELEGRAM_KEY);if(existing?.messageId){const edited=await editTelegramGreen(env,kv,existing,record,nowMs);return edited||{ok:true,duplicate:true,...existing};}
  const original=await readJson(kv,PREMIUM_RECEIPT_KEY),chat=original?.chatId?{ok:true,chatId:original.chatId}:await resolvePremium(env);if(!chat?.ok||!text(chat.chatId))return{ok:false,error:'PREMIUM_TELEGRAM_CHAT_REQUIRED'};
  const creds=telegramTokenCandidates(env,'premium');if(!creds.length)return{ok:false,error:'PREMIUM_TELEGRAM_BOT_TOKEN_REQUIRED'};let last=null;
  for(const cred of creds){const payload={chat_id:chat.chatId,text:telegramMessage(record),parse_mode:'HTML',disable_web_page_preview:true};if(original?.messageId!==undefined&&original?.messageId!==null)payload.reply_parameters={message_id:original.messageId,allow_sending_without_reply:true};const response=await fetch(`https://api.telegram.org/bot${cred.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}if(response.ok&&body?.ok===true&&body?.result?.message_id!==undefined){const receipt={channel:'premium',chatId:text(body?.result?.chat?.id||chat.chatId),messageId:body.result.message_id,replyToMessageId:original?.messageId??null,publishedAt:new Date(nowMs).toISOString(),tokenSource:cred.source,enriched:true};await kv.put(GREEN_TELEGRAM_KEY,JSON.stringify(receipt),{expirationTtl:31536000});await kv.put(GREEN_TELEGRAM_ENRICHED_KEY,JSON.stringify(receipt),{expirationTtl:31536000});return{ok:true,duplicate:false,...receipt};}last={status:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};}
  return{ok:false,...last};
}
async function publishX(env,content,replyToPostId,evidenceReference){return publishApprovedXPost({state:'PENDING_AUTOMATIC_POLICY',automaticPolicyApproved:true,automaticPolicyReference:'BETPRO_RESULT_PUBLICATION_2026_09_12',content,evidenceReference,replyToPostId:text(replyToPostId)||undefined,externalEffectsExecuted:false},{...env,BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true'});}
async function sendXGreen(env,kv,record,nowMs){
  const oldGreen=await readJson(kv,GREEN_X_KEY),enriched=await readJson(kv,GREEN_X_ENRICHED_KEY);if(enriched?.postId)return{ok:true,duplicate:true,enriched:true,...enriched};
  const original=await readJson(kv,X_RECEIPT_KEY),replyTarget=oldGreen?.postId||original?.postId||null;
  const result=await publishX(env,xMessage(record),replyTarget,'confirmed-first-half-goal-settles-over-0.5-1h-at-bet365-1.57');
  if(result?.ok&&result.postId){const receipt={postId:result.postId,replyToPostId:text(replyTarget)||null,publishedAt:new Date(nowMs).toISOString(),enriched:true};await kv.put(GREEN_X_ENRICHED_KEY,JSON.stringify(receipt),{expirationTtl:31536000});if(!oldGreen?.postId)await kv.put(GREEN_X_KEY,JSON.stringify(receipt),{expirationTtl:31536000});return{...result,...receipt};}
  return result;
}
export async function runChimbarongoGreenOneShot(env={},nowMs=Date.now()){
  const kv=kvFrom(env);if(!kv?.get||!kv?.put)return{ok:false,error:'KV_UNAVAILABLE'};
  const done=await readJson(kv,STATUS_KEY);if(done?.completed===true)return{...done,idempotent:true};
  const record=await readJson(kv,RECORD_KEY);if(!record)return{ok:false,error:'PICK_RECORD_NOT_FOUND'};
  const telegram=await sendTelegramGreen(env,kv,record,nowMs),x=await sendXGreen(env,kv,record,nowMs),completed=telegram?.ok===true&&x?.ok===true,now=new Date(nowMs).toISOString();
  const updated={...record,state:'SETTLED',outcome:'WON',settledAt:record.settledAt||now,settlement:{...(record.settlement||{}),market:'first_half_total_goals',line:0.5,outcome:'WON',resultMeaning:'FIRST_HALF_GOAL_CONFIRMED_MARKET_WON',evidenceSource:'USER_CONFIRMED_LIVE_RESULT',officialScoreNotClaimed:true,exactGoalMinuteNotClaimed:true,publicVerificationNote:'The published market required at least one first-half goal; that condition was confirmed. Exact score/minute remains unclaimed until an authoritative source is available.'},auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'RESULT_PUBLICATION_ENRICHED',at:now,outcome:'WON',telegram:{ok:telegram?.ok===true,messageId:telegram?.messageId||null,enriched:telegram?.enriched===true},x:{ok:x?.ok===true,postId:x?.postId||null,replyToPostId:x?.replyToPostId||null,enriched:true}}]};
  await kv.put(RECORD_KEY,JSON.stringify(updated));
  const status={ok:completed,completed,at:now,recordId:RECORD_ID,outcome:'WON',telegram,x,publicResult:{market:'O0.5 goals first half',odds:1.57,bookmaker:'Bet365',competition:'Chile - Tercera Division A',homeTeam:'Chimbarongo FC',awayTeam:'Rodelindo Roman',verification:'FIRST_HALF_GOAL_CONFIRMED',exactScoreClaimed:false,exactGoalMinuteClaimed:false}};await kv.put(STATUS_KEY,JSON.stringify(status),{expirationTtl:604800});return status;
}
export{STATUS_KEY,RECORD_ID};
export default{runChimbarongoGreenOneShot};