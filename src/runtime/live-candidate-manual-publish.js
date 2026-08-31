import { summarizeLiveCandidateSnapshot, SNAPSHOT_KEY } from './live-candidate-preview-page.js';
import { privateReviewTelegramCredentialPairs } from '../operations/private-review-telegram-sender.js';
import { telegramTokenCandidates } from '../operations/live-telegram-fanout.js';
import { publishApprovedXPost } from '../marketing/x-controlled-publisher.js';

const CANDIDATE_KEY_PREFIX='betpro:ceo:manual-live:candidate:v1:';
const AUDIT_KEY_PREFIX='betpro:ceo:manual-live:publish:v1:';
const CANDIDATE_TTL_SECONDS=30*60;
const AUDIT_TTL_SECONDS=60*60*24*365;
const MAX_MANUAL_QUOTE_AGE_SECONDS=60;
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};

function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function esc(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function normalize(value){return text(value).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function stableId(value){const raw=text(value);let h=2166136261;for(let i=0;i<raw.length;i++){h^=raw.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(36).padStart(7,'0').slice(-7);}
async function hmac(secret,payload){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(text(secret)),{name:'HMAC',hash:'SHA-256'},false,['sign']);const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(payload));return[...new Uint8Array(signature)].map(byte=>byte.toString(16).padStart(2,'0')).join('').slice(0,12);}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
async function readJson(store,key){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(store,key,value,ttl){await store.put(key,JSON.stringify(value),{expirationTtl:ttl});}
async function readSnapshot(store){return readJson(store,SNAPSHOT_KEY);}

export function manualCandidateId(fingerprint){return stableId(fingerprint);}
export function manualCandidateKey(id){return `${CANDIDATE_KEY_PREFIX}${id}`;}
export function manualPublicationBaseEligible(data={}){
  const age=finite(data?.bet365?.ageSeconds),price=finite(data?.bet365?.price);
  return Boolean(data.visible&&text(data.fixtureId)&&text(data.market)&&text(data.selection)&&data?.bet365?.verified===true&&price!==null&&price>1&&age!==null&&age>=0&&age<=MAX_MANUAL_QUOTE_AGE_SECONDS);
}
export async function buildManualPublishKeyboard(secret,id){
  const actions=[['g','📣 Gratis'],['p','💎 Premium'],['x','𝕏 X'],['a','🚀 Todos']];
  const buttons=[];
  for(const [action,label] of actions){const sig=await hmac(secret,`${action}:${id}`);buttons.push({text:label,callback_data:`ceopub:${action}:${id}:${sig}`});}
  return{inline_keyboard:[[buttons[0],buttons[1]],[buttons[2],buttons[3]]]};
}
export function isManualLivePublishCallback(payload={}){return text(payload?.callback_query?.data).startsWith('ceopub:');}

function sameMarketIdentity(current={},stored={}){
  return text(current.fixtureId)===text(stored.fixtureId)
    && normalize(current.market)===normalize(stored.market)
    && normalize(current.selection)===normalize(stored.selection)
    && (finite(current.line)===finite(stored.line))
    && normalize(current.period||'live')===normalize(stored.period||'live')
    && finite(current?.bet365?.price)!==null
    && finite(current?.bet365?.price)===finite(stored?.bet365?.price);
}
function destinations(action){return action==='g'?['free']:action==='p'?['premium']:action==='x'?['x']:action==='a'?['free','premium','x']:[];}
function publicTelegramText(data={},stored={}){
  const line=data.line!==null&&data.line!==undefined?` ${data.line}`:'';
  const rows=['🎯 <b>BETPRO AI — PICK LIVE · APROBACIÓN MANUAL CEO</b>','',`⚽ <b>${esc(data.homeTeam)} vs ${esc(data.awayTeam)}</b>`];
  if(data.competition)rows.push(`🏆 ${esc(data.competition)}`);
  rows.push(`⏱ LIVE${data.minute!==null&&data.minute!==undefined?` ${data.minute}'`:''}${data.scoreline?` · ${esc(data.scoreline)}`:''}`,'',`🎯 <b>${esc(data.market)}</b>`,`Selección: <b>${esc(data.selection)}${esc(line)}</b>`,`Cuota Bet365 verificada: <b>${Number(data.bet365.price).toFixed(2)}</b>`,'',`👤 <b>APROBACIÓN MANUAL CEO</b> · el filtro automático completo no había sido superado: <code>${esc(stored.blocker||'NO_INFORMADO')}</code>.`,'⚠️ Decisión humana explícita. Ningún pronóstico garantiza beneficio. Juega con responsabilidad.');
  return rows.join('\n');
}
function xText(data={},stored={}){
  const line=data.line!==null&&data.line!==undefined?` ${data.line}`:'';
  const score=data.scoreline?` · ${data.scoreline}`:'';
  const minute=data.minute!==null&&data.minute!==undefined?` ${data.minute}'`:'';
  const blocker=text(stored.blocker||'filtro automático pendiente').replace(/_/g,' ').toLowerCase();
  return `🎯 BetPro AI LIVE · APROBACIÓN MANUAL CEO\n${data.homeTeam} vs ${data.awayTeam}${minute}${score}\n${data.market}: ${data.selection}${line} · Bet365 ${Number(data.bet365.price).toFixed(2)}\nOverride humano; filtro automático pendiente: ${blocker}. ⚠️ Juego responsable.`.slice(0,280);
}
async function telegramSend(fetchImpl,token,chatId,message){
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
  let body={};try{body=await response.json();}catch{}
  return response.ok&&body?.ok===true?{ok:true,messageId:body?.result?.message_id??null}:{ok:false,httpStatus:response.status,error:text(body?.description)||'TELEGRAM_SEND_FAILED'};
}
async function answerCallback(fetchImpl,credentials,query,message,alert=false){
  if(!credentials?.token||!query?.id)return;
  await fetchImpl(`https://api.telegram.org/bot${credentials.token}/answerCallbackQuery`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({callback_query_id:query.id,text:message.slice(0,190),show_alert:alert})}).catch(()=>null);
}
async function sendPublicTelegram(env,channel,message,fetchImpl){
  const chatId=channel==='free'?text(env.BETPRO_TELEGRAM_FREE_CHAT_ID):text(env.BETPRO_TELEGRAM_PREMIUM_CHAT_ID);
  if(!chatId)return{ok:false,channel,blockers:[channel==='free'?'FREE_TELEGRAM_CHAT_REQUIRED':'PREMIUM_TELEGRAM_CHAT_REQUIRED'],externalEffectsExecuted:false};
  const tokens=telegramTokenCandidates(env);
  if(!tokens.length)return{ok:false,channel,blockers:['TELEGRAM_BOT_TOKEN_REQUIRED'],externalEffectsExecuted:false};
  const attempts=[];
  for(const credential of tokens){const result=await telegramSend(fetchImpl,credential.token,chatId,message);attempts.push({source:credential.source,ok:result.ok===true,httpStatus:result.httpStatus??null});if(result.ok)return{ok:true,channel,messageId:result.messageId,tokenSource:credential.source,externalEffectsExecuted:true,attempts};}
  return{ok:false,channel,blockers:['TELEGRAM_SEND_FAILED'],externalEffectsExecuted:false,attempts};
}

export async function handleManualLivePublishCallback(request,env={},options={}){
  let payload=null;try{payload=await request.clone().json();}catch{return json({ok:false,error:'INVALID_TELEGRAM_CALLBACK'},400);}
  const query=payload?.callback_query,data=text(query?.data),parts=data.split(':');
  if(parts.length!==4||parts[0]!=='ceopub')return json({ok:false,error:'INVALID_CEO_MANUAL_PUBLISH_CALLBACK'},400);
  const[,action,id,signature]=parts,targetDestinations=destinations(action);
  if(!targetDestinations.length)return json({ok:false,error:'INVALID_CEO_MANUAL_PUBLISH_ACTION'},400);
  const credentials=privateReviewTelegramCredentialPairs(env).find(pair=>text(pair.chatId)===text(query?.message?.chat?.id));
  if(!credentials)return json({ok:false,error:'PRIVATE_CEO_CHAT_REQUIRED'},403);
  const expected=await hmac(env.BETPRO_ADMIN_TOKEN,`${action}:${id}`);
  if(!sameText(signature,expected))return json({ok:false,error:'INVALID_CEO_MANUAL_PUBLISH_SIGNATURE'},403);
  const store=env.LIVE_KV;if(!store?.get||!store?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},503);
  const stored=await readJson(store,manualCandidateKey(id));
  if(!stored){await answerCallback(options.fetchImpl||fetch,credentials,query,'Candidato caducado; espera al siguiente LIVE.',true);return json({ok:false,error:'CEO_MANUAL_CANDIDATE_EXPIRED'},410);}
  const snapshot=await readSnapshot(store),current=snapshot?summarizeLiveCandidateSnapshot(snapshot,env,Date.now()):null;
  if(!current||!sameMarketIdentity(current,stored)||!manualPublicationBaseEligible(current)){
    await answerCallback(options.fetchImpl||fetch,credentials,query,'Bloqueado: mercado o cuota Bet365 cambió/caducó. Espera el siguiente aviso; no se publicó.',true);
    return json({ok:false,blocked:true,error:'SAME_FRESH_EXACT_BET365_VIEW_REQUIRED',externalEffectsExecuted:false},409);
  }
  const auditKey=`${AUDIT_KEY_PREFIX}${id}:${action}`,existing=await readJson(store,auditKey);
  if(existing?.status==='completed'){
    await answerCallback(options.fetchImpl||fetch,credentials,query,'Ya ejecutado; no se duplicará.',false);
    return json({ok:true,duplicate:true,audit:existing});
  }
  const clickedAt=new Date().toISOString(),auditBase={status:'in_progress',approvalMode:'CEO_MANUAL_OVERRIDE',clickedAt,id,action,destinations:targetDestinations,callback:{chatId:text(query?.message?.chat?.id),userId:text(query?.from?.id),messageId:query?.message?.message_id??null},automatedGate:{passed:stored.previewGatePassed===true,blocker:stored.blocker||null},fixtureId:current.fixtureId,market:current.market,selection:current.selection,line:current.line,period:current.period,bet365:{price:current.bet365.price,timestamp:current.bet365.timestamp,ageSeconds:current.bet365.ageSeconds}};
  await writeJson(store,auditKey,auditBase,AUDIT_TTL_SECONDS);
  const fetchImpl=options.fetchImpl||fetch,results=[],telegramMessage=publicTelegramText(current,stored);
  if(targetDestinations.includes('free'))results.push(await sendPublicTelegram(env,'free',telegramMessage,fetchImpl));
  if(targetDestinations.includes('premium'))results.push(await sendPublicTelegram(env,'premium',telegramMessage,fetchImpl));
  if(targetDestinations.includes('x')){
    results.push(await publishApprovedXPost({state:'PENDING_HUMAN_REVIEW',humanReviewApproved:true,approvedBy:'CEO_MANUAL_OVERRIDE',approvalReference:`telegram:${query?.id||id}`,evidenceReference:`${SNAPSHOT_KEY}:${current.fixtureId}`,content:xText(current,stored),externalEffectsExecuted:false},env,{fetchImpl}));
  }
  const ok=results.length===targetDestinations.length&&results.every(result=>result?.ok===true),audit={...auditBase,status:ok?'completed':'partial_failure',completedAt:new Date().toISOString(),results};
  await writeJson(store,auditKey,audit,AUDIT_TTL_SECONDS);
  await answerCallback(fetchImpl,credentials,query,ok?'Publicado por decisión manual CEO.':'Publicación incompleta; revisa canales.',!ok);
  return json({ok,approvalMode:'CEO_MANUAL_OVERRIDE',automaticGateOverridden:true,freshExactBet365Revalidated:true,sameDisplayedBet365PriceRevalidated:true,results,auditKey,externalEffectsExecuted:results.some(result=>result?.externalEffectsExecuted===true)} ,ok?200:502);
}

export{CANDIDATE_KEY_PREFIX,AUDIT_KEY_PREFIX,CANDIDATE_TTL_SECONDS,AUDIT_TTL_SECONDS,MAX_MANUAL_QUOTE_AGE_SECONDS};
export default{buildManualPublishKeyboard,handleManualLivePublishCallback,isManualLivePublishCallback,manualPublicationBaseEligible,manualCandidateId,manualCandidateKey};
