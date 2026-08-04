import {sendPendingReviewTelegram as sendCanonicalPendingReview} from './private-telegram-pick-admin.js';
import {confirmPrivateReviewNotification,privateReviewNotificationKeyFromFingerprint,readPrivateReviewNotificationReceipt} from './private-review-delivery-policy.js';

function text(value){return String(value??'').trim();}
function hasReceipt(value={}){return value.messageId!==null&&value.messageId!==undefined&&Boolean(text(value.chatId));}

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
function attemptSummary(credentials,result={}){return{tokenSource:credentials.tokenSource,chatIdSource:credentials.chatIdSource,privateDestination:credentials.privateDestination,ok:result?.ok===true,error:result?.error||null,httpStatus:result?.httpStatus??null};}
export async function sendPendingReviewTelegram(env={},record,key,options={}){
  const pairs=privateReviewTelegramCredentialPairs(env);
  if(!pairs.length)return{ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED',blockers:['PRIVATE_TELEGRAM_BOT_AND_CHAT_REQUIRED']};
  const canonicalSender=options.sendCanonicalPendingReview||sendCanonicalPendingReview,reconcile=options.reconcilePrivateReviewReceipt||reconcilePrivateReviewReceipt,attempts=[];
  let last={ok:false,error:'PRIVATE_REVIEW_DESTINATION_REQUIRED'};
  for(const credentials of pairs){
    const adapted={...env,BETPRO_ALERT_BOT_TOKEN:credentials.token,BETPRO_ALERT_CHAT_ID:credentials.chatId};
    const canonical=await canonicalSender(adapted,record,key),result=await reconcile(env,canonical);attempts.push(attemptSummary(credentials,result));last={...result,credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource},privateDestination:true,credentialAttempts:attempts};
    if(result?.ok===true||!retryableCredentialFailure(result))return last;
  }
  return last;
}

export{CREDENTIAL_PAIRS,RETRYABLE_CREDENTIAL_ERRORS,retryableCredentialFailure};
export default{privateReviewTelegramCredentialPairs,privateReviewTelegramCredentials,reconcilePrivateReviewReceipt,sendPendingReviewTelegram};
