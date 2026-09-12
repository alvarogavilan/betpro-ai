import {recoverPublicTelegramChat,resolvePublicTelegramDestination,telegramTokenCandidates} from './live-telegram-fanout.js';

const STATUS_KEY='operations:ceo-one-shot-broadcast:osasuna-espanyol-over45-cards-20260912:v2';
const DONE_KEY='operations:ceo-one-shot-broadcast:osasuna-espanyol-over45-cards-20260912:done:v2';
const TELEGRAM_TEXT=`🔥 PICK PREMATCH BETPRO AI\n\n🇪🇸 Osasuna vs Espanyol\n🟨 Más de 4.5 tarjetas\n💰 Cuota Bet365: 1.50\n\n📊 Por qué nos gusta:\n• Osasuna suma 10 amarillas en 4 jornadas (2.5 por partido).\n• Espanyol suma 14 en 4 (3.5 por partido), el registro más alto de LaLiga en este arranque.\n• Árbitro: Luis Bestard Servera, perfil de partido con alta carga disciplinaria.\n• El cruce enfrenta dos equipos que están acumulando muchas faltas y tarjetas en este inicio de temporada.\n\n⚠️ Muestra aún corta: stake responsable y sin vender certezas.\n\n✅ PICK: Over 4.5 tarjetas @1.50 Bet365\n#BetProAI`;
const X_TEXT=`🔥 PICK PREMATCH | Osasuna–Espanyol\n🟨 Over 4.5 tarjetas @1.50 Bet365\n\nOsasuna: 10 amarillas/4 PJ. Espanyol: 14/4. Árbitro Bestard Servera: perfil tarjetero.\n\nMuestra inicial corta: valor, no certeza.\n#BetProAI`;
function text(v){return String(v??'').trim();}
function pct(v){return encodeURIComponent(String(v)).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());}
function base64(bytes){let s='';for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b);return btoa(s);}
async function hmacSha1(key,message){const cryptoKey=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-1'},false,['sign']);return base64(await crypto.subtle.sign('HMAC',cryptoKey,new TextEncoder().encode(message)));}
async function postX(env){
  const consumerKey=text(env.BETPRO_X_CONSUMER_KEY),consumerSecret=text(env.BETPRO_X_CONSUMER_SECRET),accessToken=text(env.BETPRO_X_ACCESS_TOKEN),accessSecret=text(env.BETPRO_X_ACCESS_TOKEN_SECRET);
  if(!consumerKey||!consumerSecret||!accessToken||!accessSecret)return{ok:false,channel:'X',blockers:['X_OAUTH_CREDENTIALS_REQUIRED']};
  const url='https://api.twitter.com/2/tweets',method='POST',nonce=crypto.randomUUID().replace(/-/g,''),timestamp=String(Math.floor(Date.now()/1000));
  const oauth={oauth_consumer_key:consumerKey,oauth_nonce:nonce,oauth_signature_method:'HMAC-SHA1',oauth_timestamp:timestamp,oauth_token:accessToken,oauth_version:'1.0'};
  const parameterString=Object.entries(oauth).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${pct(k)}=${pct(v)}`).join('&');
  const baseString=`${method}&${pct(url)}&${pct(parameterString)}`;
  const signature=await hmacSha1(`${pct(consumerSecret)}&${pct(accessSecret)}`,baseString);
  const auth='OAuth '+Object.entries({...oauth,oauth_signature:signature}).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${pct(k)}=\"${pct(v)}\"`).join(', ');
  const response=await fetch(url,{method,headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify({text:X_TEXT})});
  let body=null;try{body=await response.json();}catch{}
  return{ok:response.ok,channel:'X',status:response.status,tweetId:body?.data?.id||null,error:body?.detail||body?.title||body?.errors?.[0]?.message||null};
}
async function resolveBoundDestination(env,channel){
  let destination=resolvePublicTelegramDestination(env,channel);
  if(destination.ok&&destination.chatIdSource!=='CEO_BOUND_PUBLIC_CHAT'){
    destination={...destination,ok:false,reason:'EXPLICIT_PUBLIC_BIND_REQUIRED'};
  }
  if(!destination.ok){
    const recovered=await recoverPublicTelegramChat(env,channel);
    if(recovered?.ok&&recovered.chatIdSource==='CEO_BOUND_PUBLIC_CHAT'){
      const credentials=telegramTokenCandidates(env,channel);
      destination=credentials.length?{...recovered,ok:true,credentials}:{...recovered,ok:false,reason:'TELEGRAM_BOT_TOKEN_REQUIRED',credentials:[]};
    }
  }
  return destination;
}
async function postTelegram(env,channel){
  const destination=await resolveBoundDestination(env,channel);
  if(!destination?.ok)return{ok:false,channel:`TELEGRAM_${channel.toUpperCase()}`,blockers:[destination?.reason||'PUBLIC_TELEGRAM_DESTINATION_REQUIRED']};
  const credential=destination.credentials?.[0];
  if(!credential?.token)return{ok:false,channel:`TELEGRAM_${channel.toUpperCase()}`,blockers:['TELEGRAM_BOT_TOKEN_REQUIRED']};
  const response=await fetch(`https://api.telegram.org/bot${credential.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:destination.chatId,text:TELEGRAM_TEXT,disable_web_page_preview:true})});
  let body=null;try{body=await response.json();}catch{}
  return{ok:response.ok&&body?.ok===true,channel:`TELEGRAM_${channel.toUpperCase()}`,status:response.status,chatId:destination.chatId,chatIdSource:destination.chatIdSource,messageId:body?.result?.message_id||null,error:body?.description||null};
}
export async function runCeoOneShotBroadcast(env={},nowMs=Date.now()){
  const kv=env?.LIVE_KV||env?.BETPRO_MEMORY;if(!kv?.get||!kv?.put)return{ok:false,error:'KV_UNAVAILABLE'};
  if(await kv.get(DONE_KEY)){const raw=await kv.get(STATUS_KEY);try{return raw?JSON.parse(raw):{ok:true,duplicate:true};}catch{return{ok:true,duplicate:true};}}
  const results=[];
  results.push(await postTelegram(env,'free'));
  results.push(await postTelegram(env,'premium'));
  results.push(await postX(env));
  const status={ok:results.every(r=>r.ok===true),at:new Date(nowMs).toISOString(),event:'Osasuna vs Espanyol',market:'Over 4.5 cards',bookmaker:'Bet365',odds:1.50,approval:{humanReviewApproved:true,approvedBy:'CEO_ALVARO',source:'explicit_chat_instruction_2026-09-12'},results,safety:{noAutoBetting:true,manualHumanApproval:true,responsibleGamblingNote:true,explicitPublicTelegramBindRequired:true}};
  await kv.put(STATUS_KEY,JSON.stringify(status),{expirationTtl:604800});
  if(results.every(r=>r.ok===true))await kv.put(DONE_KEY,'1',{expirationTtl:604800});
  return status;
}
export {STATUS_KEY,DONE_KEY,TELEGRAM_TEXT,X_TEXT};
export default {runCeoOneShotBroadcast};
