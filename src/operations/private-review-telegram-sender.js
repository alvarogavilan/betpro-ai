import {sendPendingReviewTelegram as sendCanonicalPendingReview} from './private-telegram-pick-admin.js';
import {confirmPrivateReviewNotification,privateReviewNotificationKeyFromFingerprint,readPrivateReviewNotificationReceipt} from './private-review-delivery-policy.js';
import {sendShadowLivePendingReview} from './shadow-live-review-telegram.js';

function text(value){return String(value??'').trim();}
function hasReceipt(value={}){return value.messageId!==null&&value.messageId!==undefined&&Boolean(text(value.chatId));}
function isLiveShadowRecord(record={}){const publication=record?.publication&&typeof record.publication==='object'?record.publication:{};return publication.live===true||text(publication.status).toLowerCase()==='live';}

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
function chatIdMatches(expected,returned){return text(expected)===text(returned);}

async function telegramSend(token,chatId,message,fetchImpl=fetch){
  const response=await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:message,parse_mode:'HTML',disable_web_page_preview:true})});
  let body={};try{body=await response.json();}catch{}
  const errorCode=Number(body?.error_code);
  return response.ok&&body?.ok===true?{ok:true,messageId:body?.result?.message_id??null,chatId:String(body?.result?.chat?.id??chatId)}:{ok:false,error:'TELEGRAM_SEND_FAILED',httpStatus:response.status,errorCode:Number.isFinite(errorCode)?errorCode:null,detail:text(body?.description)};
}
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

export async function sendValidatedPickAlertCopy(){
  return{ok:true,skipped:true,reason:'DUPLICATE_PREAPPROVAL_ALERT_DISABLED'};
}

async function sendLiveShadowReview(env,record,key,pairs,options={}){
  const attempts=[];let last={ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED'};
  for(const credentials of pairs){
    const result=await sendShadowLivePendingReview(env,record,key,credentials,options);
    attempts.push(attemptSummary(credentials,result));
    last={...result,credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource},privateDestination:true,credentialAttempts:attempts,canonicalLiveDossier:true};
    if(result?.ok===true)return last;
    if(text(result?.error)!=='TELEGRAM_SEND_FAILED')return last;
  }
  return last;
}

export async function sendPendingReviewTelegram(env={},record,key,options={}){
  const pairs=privateReviewTelegramCredentialPairs(env);
  if(!pairs.length)return{ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED',blockers:['PRIVATE_TELEGRAM_BOT_AND_CHAT_REQUIRED']};
  if(isLiveShadowRecord(record))return sendLiveShadowReview(env,record,key,pairs,options);
  const canonicalSender=options.sendCanonicalPendingReview||sendCanonicalPendingReview,reconcile=options.reconcilePrivateReviewReceipt||reconcilePrivateReviewReceipt,attempts=[];
  let last={ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED'};
  for(const credentials of pairs){
    const adapted={...env,BETPRO_ALERT_BOT_TOKEN:credentials.token,BETPRO_ALERT_CHAT_ID:credentials.chatId};
    const canonical=await canonicalSender(adapted,record,key),result=await reconcile(env,canonical);attempts.push(attemptSummary(credentials,result));last={...result,credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource},privateDestination:true,credentialAttempts:attempts};
    if(result?.ok===true)return{...last,alertCopy:await sendValidatedPickAlertCopy()};
    if(!retryableCredentialFailure(result))return last;
  }
  return last;
}

export{CREDENTIAL_PAIRS,RETRYABLE_CREDENTIAL_ERRORS,retryableCredentialFailure,isLiveShadowRecord,sendLiveShadowReview};
export default{privateReviewTelegramCredentialPairs,privateReviewTelegramCredentials,reconcilePrivateReviewReceipt,sendValidatedPickAlertCopy,sendPendingReviewTelegram,sendPrivateReviewTestMessage};
