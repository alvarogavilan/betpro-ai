import {handleTelegramPickReviewWebhook} from './private-telegram-pick-admin.js';
import {handleCombinationTelegramReviewWebhook} from './combination-review-admin.js';
import {handleCeoLiveFeedbackCallback} from './ceo-live-candidate-feedback.js';
import {privateReviewTelegramCredentialPairs} from './private-review-telegram-sender.js';

function text(value){return String(value??'').trim();}
function command(value){return text(value).split(/\s+/)[0].toLowerCase().replace(/@[^\s]+$/,'');}
async function maybeBindPublicChat(body={},env={},fetchImpl=fetch){
  const message=body?.message||body?.channel_post||null;if(!message||!env?.LIVE_KV?.put)return null;
  const cmd=command(message?.text||message?.caption),channel=cmd==='/betpro_free'?'free':cmd==='/betpro_premium'?'premium':null;if(!channel)return null;
  const chatId=text(message?.chat?.id),chatType=text(message?.chat?.type).toLowerCase(),senderId=text(message?.from?.id||message?.sender_chat?.id);
  if(!chatId||!['group','supergroup','channel'].includes(chatType))return new Response(JSON.stringify({ok:false,error:'PUBLIC_BIND_REQUIRES_GROUP_OR_CHANNEL'}),{status:200,headers:{'content-type':'application/json'}});
  const pairs=privateReviewTelegramCredentialPairs(env),ceoIds=new Set(pairs.map(pair=>text(pair.chatId)).filter(Boolean));
  if(chatType!=='channel'&&!ceoIds.has(senderId))return new Response(JSON.stringify({ok:false,error:'CEO_IDENTITY_REQUIRED'}),{status:200,headers:{'content-type':'application/json'}});
  const token=text(pairs[0]?.token||env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN);if(!token)return new Response(JSON.stringify({ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED'}),{status:200,headers:{'content-type':'application/json'}});
  const at=new Date().toISOString();await env.LIVE_KV.put(`betpro:telegram:public-chat:${channel}:v1`,JSON.stringify({channel,chatId,title:text(message?.chat?.title)||null,type:chatType,boundBy:chatType==='channel'?'CHANNEL_POST':'CEO_PRIVATE_ID_MATCH',boundAt:at}));
  try{await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:`✅ BetPro AI: destino ${channel==='free'?'GRATIS':'PREMIUM'} vinculado correctamente. Los próximos picks y resultados podrán publicarse aquí automáticamente.`})});}catch{}
  return new Response(JSON.stringify({ok:true,bound:true,channel,chatId}),{status:200,headers:{'content-type':'application/json'}});
}
function privateCallbackEnvironment(env={},body={}){
  const chatId=text(body?.callback_query?.message?.chat?.id),pairs=privateReviewTelegramCredentialPairs(env),matched=pairs.find(pair=>text(pair.chatId)===chatId);
  if(!matched)return env;
  return{...env,BETPRO_ALERT_BOT_TOKEN:matched.token,BETPRO_ALERT_CHAT_ID:matched.chatId};
}
export async function handleTelegramReviewWebhook(request,env={},options={}){
  let body=null;try{body=await request.clone().json();}catch{}
  const bound=await maybeBindPublicChat(body||{},env,options.fetchImpl||fetch);if(bound)return bound;
  const data=text(body?.callback_query?.data);
  if(data.startsWith('ceo:'))return handleCeoLiveFeedbackCallback(request,env,options);
  if(data.startsWith('combo:'))return handleCombinationTelegramReviewWebhook(request,env,options);
  return handleTelegramPickReviewWebhook(request,privateCallbackEnvironment(env,body));
}

export{privateCallbackEnvironment};
export default{handleTelegramReviewWebhook};
