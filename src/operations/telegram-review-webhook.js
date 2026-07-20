import { handleTelegramPickReviewWebhook } from './private-telegram-pick-admin.js';
import { handleCombinationTelegramReviewWebhook } from './combination-review-admin.js';

function text(value){return String(value??'').trim();}

export async function handleTelegramReviewWebhook(request,env={},options={}){
  let body=null;
  try{body=await request.clone().json();}catch{}
  const data=text(body?.callback_query?.data);
  if(data.startsWith('combo:'))return handleCombinationTelegramReviewWebhook(request,env,options);
  return handleTelegramPickReviewWebhook(request,env);
}

export default {handleTelegramReviewWebhook};