import {handleTelegramPickReviewWebhook} from './private-telegram-pick-admin.js';
import {handleCombinationTelegramReviewWebhook} from './combination-review-admin.js';
import {handleCeoLiveFeedbackCallback} from './ceo-live-candidate-feedback.js';
import {privateReviewTelegramCredentialPairs} from './private-review-telegram-sender.js';

function text(value){return String(value??'').trim();}
function privateCallbackEnvironment(env={},body={}){
  const chatId=text(body?.callback_query?.message?.chat?.id),pairs=privateReviewTelegramCredentialPairs(env),matched=pairs.find(pair=>text(pair.chatId)===chatId);
  if(!matched)return env;
  return{...env,BETPRO_ALERT_BOT_TOKEN:matched.token,BETPRO_ALERT_CHAT_ID:matched.chatId};
}
export async function handleTelegramReviewWebhook(request,env={},options={}){
  let body=null;try{body=await request.clone().json();}catch{}
  const data=text(body?.callback_query?.data);
  if(data.startsWith('ceo:'))return handleCeoLiveFeedbackCallback(request,env,options);
  if(data.startsWith('combo:'))return handleCombinationTelegramReviewWebhook(request,env,options);
  return handleTelegramPickReviewWebhook(request,privateCallbackEnvironment(env,body));
}

export{privateCallbackEnvironment};
export default{handleTelegramReviewWebhook};
