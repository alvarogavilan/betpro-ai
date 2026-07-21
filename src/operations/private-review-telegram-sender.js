import { sendPendingReviewTelegram as sendCanonicalPendingReview } from './private-telegram-pick-admin.js';

function text(value){return String(value??'').trim();}
function firstConfigured(env,names){for(const name of names){const value=text(env?.[name]);if(value)return{name,value};}return{name:null,value:''};}

export function privateReviewTelegramCredentials(env={}){
  const token=firstConfigured(env,['BETPRO_PRIVATE_REVIEW_BOT_TOKEN','BETPRO_TELEGRAM_BOT_TOKEN','PRIVATE_BOT_TOKEN','TELEGRAM_BOT_TOKEN','BETPRO_ALERT_BOT_TOKEN']);
  const chat=firstConfigured(env,['BETPRO_PRIVATE_REVIEW_CHAT_ID','BETPRO_TELEGRAM_PRIVATE_CHAT_ID','PRIVATE_CHAT_ID','BETPRO_TELEGRAM_CHAT_ID','TELEGRAM_CHAT_ID','BETPRO_ALERT_CHAT_ID']);
  return{token:token.value,chatId:chat.value,tokenSource:token.name,chatIdSource:chat.name,privateDestination:Boolean(chat.name&&chat.name!=='BETPRO_ALERT_CHAT_ID')};
}

export async function sendPendingReviewTelegram(env={},record,key){
  const credentials=privateReviewTelegramCredentials(env);
  if(!credentials.token||!credentials.chatId)return{ok:false,error:'TELEGRAM_REVIEW_NOT_CONFIGURED'};
  const adapted={...env,BETPRO_ALERT_BOT_TOKEN:credentials.token,BETPRO_ALERT_CHAT_ID:credentials.chatId};
  const result=await sendCanonicalPendingReview(adapted,record,key);
  return{...result,credentialSources:{token:credentials.tokenSource,chatId:credentials.chatIdSource},privateDestination:credentials.privateDestination};
}

export default{privateReviewTelegramCredentials,sendPendingReviewTelegram};
