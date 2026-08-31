import { resolvePublicTelegramDestination } from './live-telegram-fanout.js';
import { privateReviewTelegramCredentialPairs } from './private-review-telegram-sender.js';

const STATE_KEY='betpro:telegram:public-readiness:v1';
const STATE_TTL_SECONDS=60*60*24*30;
const PROBE_INTERVAL_MS=5*60*1000;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function compact(value,max=120){const raw=text(value).replace(/\s+/g,' ');return raw.length<=max?raw:`${raw.slice(0,max-1).trim()}…`;}
async function readJson(store,key){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(store,key,value,ttl=STATE_TTL_SECONDS){if(store?.put)await store.put(key,JSON.stringify(value),{expirationTtl:ttl});}
async function telegramCall(fetchImpl,token,method,payload={}){
  try{
    const response=await fetchImpl(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    let body={};try{body=await response.json();}catch{}
    return{ok:response.ok&&body?.ok===true,httpStatus:response.status,errorCode:Number.isFinite(Number(body?.error_code))?Number(body.error_code):null,description:text(body?.description),result:body?.result||null};
  }catch(error){return{ok:false,httpStatus:null,errorCode:null,description:text(error?.message||error),result:null};}
}
function permissionFrom(chat={},member={}){
  const type=text(chat?.type).toLowerCase(),status=text(member?.status).toLowerCase();
  if(type==='channel')return{canPublish:status==='creator'||(status==='administrator'&&member?.can_post_messages!==false),chatType:type,status};
  if(['group','supergroup'].includes(type))return{canPublish:['creator','administrator','member'].includes(status)&&member?.can_send_messages!==false,chatType:type,status};
  return{canPublish:false,chatType:type||null,status:status||null};
}
function failedProbe(channel,reason,detail='',source={}){return{channel,ready:false,reason:text(reason)||'TELEGRAM_PUBLIC_DESTINATION_NOT_READY',detail:compact(detail),chatIdSource:source.chatIdSource||null,tokenSource:source.tokenSource||null,checkedAt:new Date().toISOString()};}
async function probeCredential(fetchImpl,channel,destination,credential){
  const identity=await telegramCall(fetchImpl,credential.token,'getMe');
  if(!identity.ok)return failedProbe(channel,'TELEGRAM_GET_ME_FAILED',identity.description,{chatIdSource:destination.chatIdSource,tokenSource:credential.source});
  const botId=identity.result?.id;if(botId===undefined||botId===null)return failedProbe(channel,'TELEGRAM_BOT_ID_REQUIRED','getMe no devolvió id',{chatIdSource:destination.chatIdSource,tokenSource:credential.source});
  const chat=await telegramCall(fetchImpl,credential.token,'getChat',{chat_id:destination.chatId});
  if(!chat.ok)return failedProbe(channel,'TELEGRAM_GET_CHAT_FAILED',chat.description,{chatIdSource:destination.chatIdSource,tokenSource:credential.source});
  const member=await telegramCall(fetchImpl,credential.token,'getChatMember',{chat_id:destination.chatId,user_id:botId});
  if(!member.ok)return failedProbe(channel,'TELEGRAM_GET_CHAT_MEMBER_FAILED',member.description,{chatIdSource:destination.chatIdSource,tokenSource:credential.source});
  const permission=permissionFrom(chat.result||{},member.result||{});
  if(!permission.canPublish)return failedProbe(channel,'TELEGRAM_BOT_CANNOT_PUBLISH',`tipo ${permission.chatType||'desconocido'} · estado ${permission.status||'desconocido'} · sin permiso de publicación`,{chatIdSource:destination.chatIdSource,tokenSource:credential.source});
  return{channel,ready:true,reason:null,detail:null,chatType:permission.chatType,status:permission.status,chatIdSource:destination.chatIdSource,tokenSource:credential.source,checkedAt:new Date().toISOString()};
}
export async function probePublicTelegramChannel(env={},channel='',options={}){
  const destination=resolvePublicTelegramDestination(env,channel);
  if(!destination.ok)return failedProbe(channel,destination.reason||'PUBLIC_TELEGRAM_DESTINATION_REQUIRED','No existe una combinación de chat y bot configurada',{chatIdSource:destination.chatIdSource});
  const fetchImpl=options.fetchImpl||fetch,attempts=[];
  for(const credential of destination.credentials){
    const result=await probeCredential(fetchImpl,channel,destination,credential);attempts.push(result);
    if(result.ready)return{...result,attempts:attempts.map(row=>({ready:row.ready,reason:row.reason,detail:row.detail,tokenSource:row.tokenSource,chatIdSource:row.chatIdSource}))};
  }
  const last=attempts[attempts.length-1]||failedProbe(channel,'TELEGRAM_PUBLIC_DESTINATION_NOT_READY');
  return{...last,attempts:attempts.map(row=>({ready:row.ready,reason:row.reason,detail:row.detail,tokenSource:row.tokenSource,chatIdSource:row.chatIdSource}))};
}
function statusSignature(state={}){return['free','premium'].map(channel=>{const row=state[channel]||{};return`${channel}:${row.ready===true?'ok':'fail'}:${text(row.reason)}:${text(row.tokenSource)}:${text(row.chatIdSource)}`;}).join('|');}
function statusLine(label,row={}){if(row.ready===true)return`${label} ✅ LISTO · bot ${row.tokenSource||'configurado'} · destino ${row.chatIdSource||'configurado'}`;return`${label} ❌ ${compact(row.detail||row.reason||'no disponible',95)}`;}
async function notifyPrivate(env,state,options={}){
  const pairs=privateReviewTelegramCredentialPairs(env);if(!pairs.length)return{ok:false,skipped:true,reason:'PRIVATE_REVIEW_DESTINATION_REQUIRED'};
  const message=['🧪 <b>BETPRO AI · CHEQUEO DE PUBLICACIÓN</b>','',statusLine('🆓 Gratis',state.free),statusLine('⭐ Premium',state.premium),'','Este chequeo no publica nada en los canales. Solo verifica identidad, acceso y permisos del bot.'].join('\n');
  const fetchImpl=options.fetchImpl||fetch,attempts=[];
  for(const pair of pairs){const sent=await telegramCall(fetchImpl,pair.token,'sendMessage',{chat_id:pair.chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true});attempts.push({ok:sent.ok,tokenSource:pair.tokenSource,chatIdSource:pair.chatIdSource,httpStatus:sent.httpStatus,errorCode:sent.errorCode,description:compact(sent.description,120)});if(sent.ok)return{ok:true,messageId:sent.result?.message_id??null,tokenSource:pair.tokenSource,chatIdSource:pair.chatIdSource,attempts};}
  return{ok:false,reason:'PRIVATE_READINESS_NOTIFICATION_FAILED',attempts};
}
export async function verifyPublicTelegramReadiness(env={},options={}){
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return{ok:false,reason:'LIVE_KV_REQUIRED'};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),previous=await readJson(store,STATE_KEY),previousAt=Date.parse(text(previous?.checkedAt));
  if(options.forceNotify!==true&&Number.isFinite(previousAt)&&nowMs-previousAt>=0&&nowMs-previousAt<PROBE_INTERVAL_MS)return{...previous,ok:previous?.ok===true,changed:false,cached:true,skipped:true,reason:'READINESS_PROBE_INTERVAL_ACTIVE'};
  const [free,premium]=await Promise.all([probePublicTelegramChannel(env,'free',options),probePublicTelegramChannel(env,'premium',options)]);
  const checkedAt=new Date(nowMs).toISOString(),state={ok:free.ready===true&&premium.ready===true,free,premium,checkedAt};
  const signature=statusSignature(state),previousSignature=text(previous?.signature),changed=signature!==previousSignature;
  await writeJson(store,STATE_KEY,{...state,signature});
  const notification=changed||options.forceNotify===true?await notifyPrivate(env,state,options):{ok:true,skipped:true,reason:'READINESS_UNCHANGED'};
  return{...state,signature,changed,cached:false,notification};
}

export{STATE_KEY,STATE_TTL_SECONDS,PROBE_INTERVAL_MS,permissionFrom,statusSignature,statusLine};
export default{probePublicTelegramChannel,verifyPublicTelegramReadiness};
