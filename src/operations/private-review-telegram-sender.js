import { sendPendingReviewTelegram as sendCanonicalPendingReview } from './private-telegram-pick-admin.js';
import { confirmPrivateReviewNotification,privateReviewNotificationKeyFromFingerprint,readPrivateReviewNotificationReceipt } from './private-review-delivery-policy.js';

function text(value){return String(value??'').trim();}
function hasReceipt(value={}){return value.messageId!==null&&value.messageId!==undefined&&Boolean(text(value.chatId));}

const CREDENTIAL_PAIRS=Object.freeze([
  {token:'BETPRO_PRIVATE_REVIEW_BOT_TOKEN',chat:'BETPRO_PRIVATE_REVIEW_CHAT_ID',privateDestination:true},
  {token:'BETPRO_TELEGRAM_BOT_TOKEN',chat:'BETPRO_TELEGRAM_PRIVATE_CHAT_ID',privateDestination:true},
  {token:'PRIVATE_BOT_TOKEN',chat:'PRIVATE_CHAT_ID',privateDestination:true},
  {token:'BETPRO_TELEGRAM_BOT_TOKEN',chat:'BETPRO_TELEGRAM_CHAT_ID',privateDestination:true},
  {token:'TELEGRAM_BOT_TOKEN',chat:'TELEGRAM_CHAT_ID',privateDestination:true},
  {token:'BETPRO_ALERT_BOT_TOKEN',chat:'BETPRO_ALERT_CHAT_ID',privateDestination:false}
]);

export function privateReviewTelegramCredentials(env={}){
  for(const pair of CREDENTIAL_PAIRS){
    const token=text(env?.[pair.token]),chatId=text(env?.[pair.chat]);
    if(token&&chatId)return{token,chatId,tokenSource:pair.token,chatIdSource:pair.chat,privateDestination:pair.privateDestination};
  }
  return{token:'',chatId:'',tokenSource:null,chatIdSource:null,privateDestination:false};
}

export async function reconcilePrivateReviewReceipt(env={},result={}){
  if(result?.ok!==true||!text(result?.fingerprint))return result;
  if(result.duplicate===true&&!hasReceipt(result)){
    const stored=await readPrivateReviewNotificationReceipt(env,result.fingerprint);
    return stored?{...result,...stored,deliveryConfirmed:true}:result;
  }
  if(result.duplicate!==true&&hasReceipt(result)){
    const confirmation=await confirmPrivateReviewNotification(env,{key:privateReviewNotificationKeyFromFingerprint(result.fingerprint),fingerprint:result.fingerprint,ttlSeconds:86400},result);
    return {...result,receiptConfirmation:confirmation.ok===true,receiptConfirmationError:confirmation.ok===true?null:confirmation.error};
  }
  return result;
}

export async function sendPendingReviewTelegram(env={},record,key){
  const credentials=privateReviewTelegramCredentials(env);
  if(!credentials.token||!credentials.chatId)return{ok:false,error:'TELEGRAM_REVIEW_NOT_CONFIGURED'};
  const adapted={...env,BETPRO_ALERT_BOT_TOKEN:credentials.token,BETPRO_ALERT_CHAT_ID:credentials.chatId};
  const canonical=await sendCanonicalPendingReview(adapted,record,key);
  const result=await reconcilePrivateReviewReceipt(env,canonical);
  return{...result,credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource},privateDestination:credentials.privateDestination};
}

export{CREDENTIAL_PAIRS};
export default{privateReviewTelegramCredentials,reconcilePrivateReviewReceipt,sendPendingReviewTelegram};