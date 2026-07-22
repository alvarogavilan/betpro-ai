import { sendPendingReviewTelegram as sendCanonicalPendingReview } from './private-telegram-pick-admin.js';
import { confirmPrivateReviewNotification,privateReviewNotificationKeyFromFingerprint,readPrivateReviewNotificationReceipt } from './private-review-delivery-policy.js';

function text(value){return String(value??'').trim();}
function firstConfigured(env,names){for(const name of names){const value=text(env?.[name]);if(value)return{name,value};}return{name:null,value:''};}
function hasReceipt(value={}){return value.messageId!==null&&value.messageId!==undefined&&Boolean(text(value.chatId));}

export function privateReviewTelegramCredentials(env={}){
  const token=firstConfigured(env,['BETPRO_PRIVATE_REVIEW_BOT_TOKEN','BETPRO_TELEGRAM_BOT_TOKEN','PRIVATE_BOT_TOKEN','TELEGRAM_BOT_TOKEN','BETPRO_ALERT_BOT_TOKEN']);
  const chat=firstConfigured(env,['BETPRO_PRIVATE_REVIEW_CHAT_ID','BETPRO_TELEGRAM_PRIVATE_CHAT_ID','PRIVATE_CHAT_ID','BETPRO_TELEGRAM_CHAT_ID','TELEGRAM_CHAT_ID','BETPRO_ALERT_CHAT_ID']);
  return{token:token.value,chatId:chat.value,tokenSource:token.name,chatIdSource:chat.name,privateDestination:Boolean(chat.name&&chat.name!=='BETPRO_ALERT_CHAT_ID')};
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

export default{privateReviewTelegramCredentials,reconcilePrivateReviewReceipt,sendPendingReviewTelegram};