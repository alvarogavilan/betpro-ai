import {sendPendingReviewTelegram as sendCanonicalPendingReview} from './private-telegram-pick-admin.js';
import {confirmPrivateReviewNotification,privateReviewNotificationKeyFromFingerprint,readPrivateReviewNotificationReceipt} from './private-review-delivery-policy.js';

function text(value){return String(value??'').trim();}
function hasReceipt(value={}){return value.messageId!==null&&value.messageId!==undefined&&Boolean(text(value.chatId));}
function html(value){return text(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

const CREDENTIAL_PAIRS=Object.freeze([
  {token:'BETPRO_PRIVATE_REVIEW_BOT_TOKEN',chat:'BETPRO_PRIVATE_REVIEW_CHAT_ID',privateDestination:true},
  {token:'BETPRO_PRIVATE_TELEGRAM_BOT_TOKEN',chat:'BETPRO_PRIVATE_TELEGRAM_CHAT_ID',privateDestination:true},
  {token:'BETPRO_TELEGRAM_BOT_TOKEN',chat:'BETPRO_TELEGRAM_PRIVATE_CHAT_ID',privateDestination:true},
  {token:'PRIVATE_BOT_TOKEN',chat:'PRIVATE_CHAT_ID',privateDestination:true},
  {token:'BETPRO_TELEGRAM_BOT_TOKEN',chat:'BETPRO_TELEGRAM_CHAT_ID',privateDestination:true},
  {token:'TELEGRAM_BOT_TOKEN',chat:'TELEGRAM_CHAT_ID',privateDestination:true},
  {token:'BETPRO_ALERT_BOT_TOKEN',chat:'BETPRO_ALERT_CHAT_ID',privateDestination:false}
]);
const RETRYABLE_CREDENTIAL_ERRORS=new Set(['TELEGRAM_SEND_FAILED','TELEGRAM_REVIEW_SEND_FAILED','TELEGRAM_BOT_TOKEN_REQUIRED','TELEGRAM_CHAT_ID_REQUIRED','TELEGRAM_REVIEW_NOT_CONFIGURED','PRIVATE_REVIEW_DESTINATION_REQUIRED']);
const ALERT_COPY_KEY_PREFIX='betpro:telegram:validated-pick-alert-copy:v1:';

export function privateReviewTelegramCredentialPairs(env={},options={}){
  const allowAlertFallback=options.allowAlertFallback===true,seen=new Set(),pairs=[];
  for(const pair of CREDENTIAL_PAIRS){
    if(!pair.privateDestination&&!allowAlertFallback)continue;
    const token=text(env?.[pair.token]),chatId=text(env?.[pair.chat]);if(!token||!chatId)continue;
    const identity=`${token}\u0000${chatId}`;if(seen.has(identity))continue;seen.add(identity);
    pairs.push({token,chatId,tokenSource:pair.token,chatIdSource:pair.chat,privateDestination:pair.privateDestination});
  }
  return pairs;
}
export function privateReviewTelegramCredentials(env={},options={}){return privateReviewTelegramCredentialPairs(env,options)[0]||{token:'',chatId:'',tokenSource:null,chatIdSource:null,privateDestination:false};}
export async function reconcilePrivateReviewReceipt(env={},result={}){
  if(result?.ok!==true||!text(result?.fingerprint))return result;
  if(result.duplicate===true&&!hasReceipt(result)){const stored=await readPrivateReviewNotificationReceipt(env,result.fingerprint);return stored?{...result,...stored,deliveryConfirmed:true}:result;}
  if(result.duplicate!==true&&hasReceipt(result)){const confirmation=await confirmPrivateReviewNotification(env,{key:privateReviewNotificationKeyFromFingerprint(result.fingerprint),fingerprint:result.fingerprint,ttlSeconds:86400},result);return{...result,receiptConfirmation:confirmation.ok===true,receiptConfirmationError:confirmation.ok===true?null:confirmation.error};}
  return result;
}
function retryableCredentialFailure(result={}){return result?.ok!==true&&!result?.inProgress&&!result?.duplicate&&RETRYABLE_CREDENTIAL_ERRORS.has(text(result?.error));}
function attemptSummary(credentials,result={}){return{tokenSource:credentials.tokenSource,chatIdSource:credentials.chatIdSource,privateDestination:credentials.privateDestination,ok:result?.ok===true,error:result?.error||null,httpStatus:result?.httpStatus??null,errorCode:Number.isFinite(result?.errorCode)?result.errorCode:null,description:text(result?.detail).slice(0,200)||null};}
function alertCredentials(env={}){const token=text(env.BETPRO_ALERT_BOT_TOKEN),chatId=text(env.BETPRO_ALERT_CHAT_ID);return{token,chatId,configured:Boolean(token&&chatId)};}
function pickIdentity(record={},key=''){return text(record.recordId||record.id||record.pickId||key||record?.publication?.recordId);}
function alertCopyMessage(record={}){
  const pub=record?.publication&&typeof record.publication==='object'?record.publication:{};
  const home=text(pub.homeTeam||record.homeTeam)||'Local';
  const away=text(pub.awayTeam||record.awayTeam)||'Visitante';
  const market=text(record.market||pub.market)||'Mercado validado';
  const selection=text(record.selection||pub.selection)||'Selección validada';
  const odds=Number(record.odds??pub.odds);
  const oddText=Number.isFinite(odds)&&odds>1?odds.toFixed(2):'ver revisión privada';
  return `📌 <b>BETPRO AI — PICK VALIDADO EN REVISIÓN</b>\n\n⚽ <b>${html(home)} — ${html(away)}</b>\n🎯 ${html(market)} · ${html(selection)}\n💰 Bet365: ${html(oddText)}\n✅ Filtros BetPro superados; pendiente de revisión humana.\n\nℹ️ La aprobación se realiza únicamente en el Telegram privado de revisión.`;
}
async function telegramSend(token,chatId,message,fetchImpl=fetch){
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
  let body={};try{body=await response.json();}catch{}
  const errorCode=Number(body?.error_code);
  return response.ok&&body?.ok===true?{ok:true,messageId:body?.result?.message_id??null,chatId:String(body?.result?.chat?.id??chatId)}:{ok:false,error:'ALERT_COPY_SEND_FAILED',httpStatus:response.status,errorCode:Number.isFinite(errorCode)?errorCode:null,detail:text(body?.description)};
}
function chatIdMatches(expected,returned){return text(expected)===text(returned);}
// A safe, non-destructive proof of real Telegram delivery: sends a clearly-labeled TEST
// message through the exact same credential-resolution path as a real pending-review
// notification, but never touches Shadow Ledger, LIVE_KV, or any pick/review state -- so it
// can be run at any time (including with zero real candidates) to confirm the bot can
// actually reach the private chat before waiting on the first real pick.
export async function sendPrivateReviewTestMessage(env={},fetchImpl=fetch){
  const pairs=privateReviewTelegramCredentialPairs(env);
  if(!pairs.length)return{ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED',attempts:[]};
  const message='🧪 <b>BETPRO AI — PRUEBA DE TRANSPORTE TELEGRAM</b>\n\nEste es un mensaje de PRUEBA de conectividad del sistema de revisión privada.\nNO es un pick real. No requiere ninguna acción ni aprobación.';
  const attempts=[];
  for(const credentials of pairs){
    const result=await telegramSend(credentials.token,credentials.chatId,message,fetchImpl);
    attempts.push({tokenSource:credentials.tokenSource,chatIdSource:credentials.chatIdSource,ok:result.ok===true,httpStatus:result.httpStatus??null,errorCode:Number.isFinite(result.errorCode)?result.errorCode:null,description:text(result.detail).slice(0,200)||null});
    if(result.ok===true)return{ok:true,messageId:result.messageId,tokenSource:credentials.tokenSource,chatIdSource:credentials.chatIdSource,chatIdMatch:chatIdMatches(credentials.chatId,result.chatId),attempts};
  }
  return{ok:false,error:'ALL_CREDENTIAL_PAIRS_FAILED',attempts};
}
export async function sendValidatedPickAlertCopy(env={},record={},key='',privateCredentials={},options={}){
  const alert=alertCredentials(env);if(!alert.configured)return{ok:true,skipped:true,reason:'ALERT_DESTINATION_NOT_CONFIGURED'};
  if(alert.token===privateCredentials.token&&alert.chatId===privateCredentials.chatId)return{ok:true,skipped:true,reason:'ALERT_DESTINATION_EQUALS_PRIVATE_REVIEW'};
  const identity=pickIdentity(record,key);if(!identity)return{ok:true,skipped:true,reason:'PICK_IDENTITY_REQUIRED'};
  const kv=env?.LIVE_KV,keyName=`${ALERT_COPY_KEY_PREFIX}${identity}`;
  if(kv?.get){try{if(await kv.get(keyName))return{ok:true,skipped:true,duplicate:true,reason:'ALERT_COPY_ALREADY_SENT'};}catch{}}
  const result=await telegramSend(alert.token,alert.chatId,alertCopyMessage(record),options.fetchImpl||fetch);
  if(result.ok&&kv?.put){try{await kv.put(keyName,JSON.stringify({sentAt:new Date().toISOString(),messageId:result.messageId,chatId:result.chatId}),{expirationTtl:86400});}catch{}}
  return result;
}
export async function sendPendingReviewTelegram(env={},record,key,options={}){
  const pairs=privateReviewTelegramCredentialPairs(env);
  if(!pairs.length)return{ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED',blockers:['PRIVATE_TELEGRAM_BOT_AND_CHAT_REQUIRED']};
  const canonicalSender=options.sendCanonicalPendingReview||sendCanonicalPendingReview,reconcile=options.reconcilePrivateReviewReceipt||reconcilePrivateReviewReceipt,attempts=[];
  let last={ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED'};
  for(const credentials of pairs){
    const adapted={...env,BETPRO_ALERT_BOT_TOKEN:credentials.token,BETPRO_ALERT_CHAT_ID:credentials.chatId};
    const canonical=await canonicalSender(adapted,record,key),result=await reconcile(env,canonical);attempts.push(attemptSummary(credentials,result));last={...result,credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource},privateDestination:true,credentialAttempts:attempts};
    if(result?.ok===true){
      const alertCopy=await sendValidatedPickAlertCopy(env,record,key,credentials,{fetchImpl:options.fetchImpl});
      return{...last,alertCopy};
    }
    if(!retryableCredentialFailure(result))return last;
  }
  return last;
}

export{CREDENTIAL_PAIRS,RETRYABLE_CREDENTIAL_ERRORS,ALERT_COPY_KEY_PREFIX,retryableCredentialFailure,alertCopyMessage};
export default{privateReviewTelegramCredentialPairs,privateReviewTelegramCredentials,reconcilePrivateReviewReceipt,sendValidatedPickAlertCopy,sendPendingReviewTelegram,sendPrivateReviewTestMessage};
