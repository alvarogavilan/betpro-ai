import fs from 'node:fs';
function replaceOnce(path,from,to){let s=fs.readFileSync(path,'utf8');if(s.includes(to))return false;if(!s.includes(from))throw new Error(`anchor missing ${path}`);s=s.replace(from,to);fs.writeFileSync(path,s);return true;}

replaceOnce('src/operations/live-telegram-fanout.js',
"async function recoverPublicTelegramChat(env={},channel=''){\n  if(!env?.LIVE_KV?.list||!env?.LIVE_KV?.get)return null;",
"export async function recoverPublicTelegramChat(env={},channel=''){\n  if(!env?.LIVE_KV?.get)return null;\n  const boundKey=`betpro:telegram:public-chat:${channel}:v1`;\n  try{const boundRaw=await env.LIVE_KV.get(boundKey);if(boundRaw){const bound=JSON.parse(boundRaw);if(text(bound?.chatId))return{ok:true,channel,chatId:text(bound.chatId),chatIdSource:'CEO_BOUND_PUBLIC_CHAT'};}}catch{}\n  if(!env?.LIVE_KV?.list)return null;"
);

replaceOnce('src/operations/automatic-shadow-settlement.js',
"import { normalizeTelegramDestinations, telegramTokenCandidates, publicTelegramChat } from './live-telegram-fanout.js';",
"import { normalizeTelegramDestinations, telegramTokenCandidates, publicTelegramChat, recoverPublicTelegramChat } from './live-telegram-fanout.js';"
);
replaceOnce('src/operations/automatic-shadow-settlement.js',
"    const original=originalTelegramDelivery(record,channel),resolvedChat=publicTelegramChat(env,channel),chatId=clean(original?.chatId||resolvedChat?.chatId),key=`betpro:telegram:settlement-published:${channel}:${clean(record.recordId)}`;",
"    const original=originalTelegramDelivery(record,channel),resolvedChat=publicTelegramChat(env,channel),recoveredChat=!original?.chatId&&!resolvedChat?.chatId?await recoverPublicTelegramChat(env,channel):null,chatId=clean(original?.chatId||resolvedChat?.chatId||recoveredChat?.chatId),key=`betpro:telegram:settlement-published:${channel}:${clean(record.recordId)}`;"
);

replaceOnce('src/operations/telegram-review-webhook.js',
"function text(value){return String(value??'').trim();}\n",
"function text(value){return String(value??'').trim();}\nfunction command(value){return text(value).split(/\\s+/)[0].toLowerCase().replace(/@[^\\s]+$/,'');}\nasync function maybeBindPublicChat(body={},env={},fetchImpl=fetch){\n  const message=body?.message||body?.channel_post||null;if(!message||!env?.LIVE_KV?.put)return null;\n  const cmd=command(message?.text||message?.caption),channel=cmd==='/betpro_free'?'free':cmd==='/betpro_premium'?'premium':null;if(!channel)return null;\n  const chatId=text(message?.chat?.id),chatType=text(message?.chat?.type).toLowerCase(),senderId=text(message?.from?.id||message?.sender_chat?.id);\n  if(!chatId||!['group','supergroup','channel'].includes(chatType))return new Response(JSON.stringify({ok:false,error:'PUBLIC_BIND_REQUIRES_GROUP_OR_CHANNEL'}),{status:200,headers:{'content-type':'application/json'}});\n  const pairs=privateReviewTelegramCredentialPairs(env),ceoIds=new Set(pairs.map(pair=>text(pair.chatId)).filter(Boolean));\n  if(chatType!=='channel'&&!ceoIds.has(senderId))return new Response(JSON.stringify({ok:false,error:'CEO_IDENTITY_REQUIRED'}),{status:200,headers:{'content-type':'application/json'}});\n  const token=text(pairs[0]?.token||env.TELEGRAM_BOT_TOKEN||env.BETPRO_ALERT_BOT_TOKEN);if(!token)return new Response(JSON.stringify({ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED'}),{status:200,headers:{'content-type':'application/json'}});\n  const at=new Date().toISOString();await env.LIVE_KV.put(`betpro:telegram:public-chat:${channel}:v1`,JSON.stringify({channel,chatId,title:text(message?.chat?.title)||null,type:chatType,boundBy:chatType==='channel'?'CHANNEL_POST':'CEO_PRIVATE_ID_MATCH',boundAt:at}));\n  try{await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:chatId,text:`✅ BetPro AI: destino ${channel==='free'?'GRATIS':'PREMIUM'} vinculado correctamente. Los próximos picks y resultados podrán publicarse aquí automáticamente.`})});}catch{}\n  return new Response(JSON.stringify({ok:true,bound:true,channel,chatId}),{status:200,headers:{'content-type':'application/json'}});\n}\n"
);
replaceOnce('src/operations/telegram-review-webhook.js',
"  const data=text(body?.callback_query?.data);\n",
"  const bound=await maybeBindPublicChat(body||{},env,options.fetchImpl||fetch);if(bound)return bound;\n  const data=text(body?.callback_query?.data);\n"
);

console.log('PUBLIC_BIND_PATCH_OK');
