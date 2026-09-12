import {recoverPublicTelegramChat,resolvePublicTelegramDestination,telegramTokenCandidates} from './live-telegram-fanout.js';

const STATUS_KEY='operations:ceo-one-shot-broadcast:osasuna-espanyol-over45-cards-20260912:v3';
const BASE_KEY='operations:ceo-one-shot-broadcast:osasuna-espanyol-over45-cards-20260912';
const TELEGRAM_TEXT=`🔥 PICK PREMATCH BETPRO AI\n\n🇪🇸 CA Osasuna vs RCD Espanyol\n🏆 LaLiga\n🟨 Más de 4.5 tarjetas\n💰 Cuota Bet365: 1.50\n\n📊 Por qué nos gusta:\n• Osasuna suma 10 amarillas en 4 jornadas (2.5 por partido).\n• Espanyol suma 14 en 4 (3.5 por partido).\n• Árbitro: Luis Bestard Servera, perfil disciplinario elevado.\n• Ambos equipos están acumulando una carga alta de faltas y tarjetas en este inicio de temporada.\n\n⚠️ Muestra aún corta: stake responsable y sin vender certezas.\n\n✅ PICK: Over 4.5 tarjetas @1.50 Bet365\n#Osasuna #Espanyol #LaLiga #BetProAI`;
const X_TEXT=`🔥 PICK PREMATCH | #Osasuna vs #Espanyol\n🏆 #LaLiga\n🟨 Más de 4.5 tarjetas @1.50 Bet365\n\nOsasuna: 10 amarillas/4 PJ · Espanyol: 14/4. Árbitro Bestard Servera: perfil disciplinario alto.\n\nValor, no certeza. #ApuestasDeportivas #BetProAI`;
function text(v){return String(v??'').trim();}
function pct(v){return encodeURIComponent(String(v)).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());}
function base64(bytes){let s='';for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b);return btoa(s);}
async function hmacSha1(key,message){const cryptoKey=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-1'},false,['sign']);return base64(await crypto.subtle.sign('HMAC',cryptoKey,new TextEncoder().encode(message)));}
async function readReceipt(kv,key){try{const raw=await kv.get(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeReceipt(kv,key,value){await kv.put(key,JSON.stringify(value),{expirationTtl:604800});}
async function postX(env,kv){
  const receiptKey=`${BASE_KEY}:receipt:x:v3`,existing=await readReceipt(kv,receiptKey);if(existing?.ok)return{...existing,duplicate:true,idempotent:true};
  const consumerKey=text(env.BETPRO_X_CONSUMER_KEY),consumerSecret=text(env.BETPRO_X_CONSUMER_SECRET),accessToken=text(env.BETPRO_X_ACCESS_TOKEN),accessSecret=text(env.BETPRO_X_ACCESS_TOKEN_SECRET);
  if(!consumerKey||!consumerSecret||!accessToken||!accessSecret)return{ok:false,channel:'X',blockers:['X_OAUTH_CREDENTIALS_REQUIRED']};
  const url='https://api.x.com/2/tweets',method='POST',nonce=crypto.randomUUID().replace(/-/g,''),timestamp=String(Math.floor(Date.now()/1000));
  const oauth={oauth_consumer_key:consumerKey,oauth_nonce:nonce,oauth_signature_method:'HMAC-SHA1',oauth_timestamp:timestamp,oauth_token:accessToken,oauth_version:'1.0'};
  const parameterString=Object.entries(oauth).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${pct(k)}=${pct(v)}`).join('&');
  const baseString=`${method}&${pct(url)}&${pct(parameterString)}`;
  const signature=await hmacSha1(`${pct(consumerSecret)}&${pct(accessSecret)}`,baseString);
  const auth='OAuth '+Object.entries({...oauth,oauth_signature:signature}).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${pct(k)}=\"${pct(v)}\"`).join(', ');
  const response=await fetch(url,{method,headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify({text:X_TEXT})});
  let body=null;try{body=await response.json();}catch{}
  const result={ok:response.ok,channel:'X',status:response.status,tweetId:body?.data?.id||null,error:body?.detail||body?.title||body?.errors?.[0]?.message||null};
  if(result.ok)await writeReceipt(kv,receiptKey,result);return result;
}
async function resolveBoundDestination(env,channel){
  let destination=resolvePublicTelegramDestination(env,channel);
  if(destination.ok&&destination.chatIdSource!=='CEO_BOUND_PUBLIC_CHAT')destination={...destination,ok:false,reason:'EXPLICIT_PUBLIC_BIND_REQUIRED'};
  if(!destination.ok){
    const recovered=await recoverPublicTelegramChat(env,channel);
    if(recovered?.ok&&recovered.chatIdSource==='CEO_BOUND_PUBLIC_CHAT'){
      const credentials=telegramTokenCandidates(env,channel);
      destination=credentials.length?{...recovered,ok:true,credentials}:{...recovered,ok:false,reason:'TELEGRAM_BOT_TOKEN_REQUIRED',credentials:[]};
    }
  }
  return destination;
}
async function postTelegram(env,kv,channel){
  const receiptKey=`${BASE_KEY}:receipt:telegram:${channel}:v3`,existing=await readReceipt(kv,receiptKey);if(existing?.ok)return{...existing,duplicate:true,idempotent:true};
  const destination=await resolveBoundDestination(env,channel);
  if(!destination?.ok)return{ok:false,channel:`TELEGRAM_${channel.toUpperCase()}`,blockers:[destination?.reason||'PUBLIC_TELEGRAM_DESTINATION_REQUIRED']};
  const credential=destination.credentials?.[0];if(!credential?.token)return{ok:false,channel:`TELEGRAM_${channel.toUpperCase()}`,blockers:['TELEGRAM_BOT_TOKEN_REQUIRED']};
  const response=await fetch(`https://api.telegram.org/bot${credential.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:destination.chatId,text:TELEGRAM_TEXT,disable_web_page_preview:true})});
  let body=null;try{body=await response.json();}catch{}
  const result={ok:response.ok&&body?.ok===true,channel:`TELEGRAM_${channel.toUpperCase()}`,status:response.status,chatId:destination.chatId,chatIdSource:destination.chatIdSource,messageId:body?.result?.message_id||null,error:body?.description||null};
  if(result.ok)await writeReceipt(kv,receiptKey,result);return result;
}
export async function runCeoOneShotBroadcast(env={},nowMs=Date.now()){
  const kv=env?.LIVE_KV||env?.BETPRO_MEMORY;if(!kv?.get||!kv?.put)return{ok:false,error:'KV_UNAVAILABLE'};
  const results=[];results.push(await postTelegram(env,kv,'free'));results.push(await postTelegram(env,kv,'premium'));results.push(await postX(env,kv));
  const status={ok:results.every(r=>r.ok===true),at:new Date(nowMs).toISOString(),event:'CA Osasuna vs RCD Espanyol',competition:'LaLiga',market:'Over 4.5 cards',bookmaker:'Bet365',odds:1.50,approval:{humanReviewApproved:true,approvedBy:'CEO_ALVARO',source:'explicit_chat_instruction_2026-09-12'},results,safety:{noAutoBetting:true,manualHumanApproval:true,responsibleGamblingNote:true,explicitPublicTelegramBindRequired:true,perChannelIdempotency:true}};
  await kv.put(STATUS_KEY,JSON.stringify(status),{expirationTtl:604800});return status;
}
export {STATUS_KEY,TELEGRAM_TEXT,X_TEXT};
export default {runCeoOneShotBroadcast};