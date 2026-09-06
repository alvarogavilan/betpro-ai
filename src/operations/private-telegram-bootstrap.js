const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const CHAT_KEY='betpro:telegram:private-review-chat-id:v1';
const BOOTSTRAP_KEY='betpro:telegram:private-review-bootstrap:v1';
const BOOTSTRAP_TTL_SECONDS=600;
const TELEGRAM_TOKEN_SOURCES=Object.freeze([
  'TELEGRAM_BOT_TOKEN',
  'BETPRO_ALERT_BOT_TOKEN',
  'BETPRO_PRIVATE_REVIEW_BOT_TOKEN',
  'BETPRO_PRIVATE_TELEGRAM_BOT_TOKEN',
  'BETPRO_TELEGRAM_BOT_TOKEN',
  'PRIVATE_BOT_TOKEN'
]);

function text(value){return String(value??'').trim();}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i+=1)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}
function telegramTokens(env={}){const seen=new Set(),tokens=[];for(const source of TELEGRAM_TOKEN_SOURCES){const token=text(env?.[source]);if(!token||seen.has(token))continue;seen.add(token);tokens.push({token,source});}return tokens;}
function telegramToken(env={}){return telegramTokens(env)[0]?.token||'';}
function publicBase(request,env={}){const configured=text(env.BETPRO_PUBLIC_BASE_URL);if(configured)return configured.replace(/\/$/,'');const url=new URL(request.url);return `${url.protocol}//${url.host}`;}
async function telegramCall(token,method,payload={}){const response=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});let body={};try{body=await response.json();}catch{}return{ok:response.ok&&body?.ok===true,status:response.status,body};}
function nonce(){const bytes=new Uint8Array(18);crypto.getRandomValues(bytes);return [...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');}
function startCommand(value){const raw=text(value);const match=raw.match(/^\/start(?:@[A-Za-z0-9_]+)?\s+([a-f0-9]{36})$/i);return match?match[1].toLowerCase():null;}
function chatFromUpdate(update={}){const message=update?.message||update?.edited_message||update?.callback_query?.message||null;const chat=message?.chat||null;return chat?.type==='private'&&chat?.id!==undefined&&chat?.id!==null?String(chat.id):null;}
function commandFromUpdate(update={}){const message=update?.message||update?.edited_message||null;return startCommand(message?.text);}
async function readStoredChat(env={}){if(!env?.LIVE_KV?.get)return null;const raw=await env.LIVE_KV.get(CHAT_KEY);if(!raw)return null;try{const parsed=JSON.parse(raw);return text(parsed?.chatId);}catch{return text(raw);}}
function hasExplicitPrivateChat(env={}){return Boolean(text(env.BETPRO_PRIVATE_REVIEW_CHAT_ID||env.BETPRO_PRIVATE_TELEGRAM_CHAT_ID||env.BETPRO_TELEGRAM_PRIVATE_CHAT_ID||env.PRIVATE_CHAT_ID||env.TELEGRAM_CHAT_ID));}
function withBootstrapTokenAlias(env={}){
  const fallback=text(env.BETPRO_ALERT_BOT_TOKEN);
  return !text(env.TELEGRAM_BOT_TOKEN)&&fallback?{...env,TELEGRAM_BOT_TOKEN:fallback}:env;
}

export async function withPrivateReviewTelegramEnv(env={}){
  const adapted=withBootstrapTokenAlias(env);
  if(hasExplicitPrivateChat(adapted))return adapted;
  const chatId=await readStoredChat(adapted);
  return chatId?{...adapted,TELEGRAM_CHAT_ID:chatId}:adapted;
}

export async function capturePrivateTelegramBootstrapUpdate(request,env={}){
  if(new URL(request.url).pathname!=='/api/telegram/pick-review-webhook'||request.method!=='POST'||!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return null;
  let update=null;try{update=await request.clone().json();}catch{return null;}
  const chatId=chatFromUpdate(update),providedNonce=commandFromUpdate(update);
  if(!chatId||!providedNonce)return null;
  const raw=await env.LIVE_KV.get(BOOTSTRAP_KEY);if(!raw)return null;
  let session=null;try{session=JSON.parse(raw);}catch{return null;}
  if(text(session?.nonce).toLowerCase()!==providedNonce)return null;
  await env.LIVE_KV.put(CHAT_KEY,JSON.stringify({chatId,linkedAt:new Date().toISOString(),source:'verified_start_nonce'}));
  await env.LIVE_KV.delete?.(BOOTSTRAP_KEY);
  const token=telegramToken(env);
  if(token)await telegramCall(token,'sendMessage',{chat_id:chatId,text:'✅ BetPro AI: Telegram privado vinculado correctamente para revisión humana.'});
  return json({ok:true,linked:true,privateChatConfigured:true},200);
}

export async function handlePrivateTelegramBootstrap(request,env={}){
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return json({ok:false,error:'LIVE_KV_REQUIRED'},424);
  const configuredTokens=telegramTokens(env),storedChat=await readStoredChat(env);
  if(request.method==='GET')return json({ok:true,tokenConfigured:configuredTokens.length>0,configuredBotTokens:configuredTokens.length,privateChatConfigured:Boolean(storedChat),ready:Boolean(configuredTokens.length&&storedChat)});
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(!configuredTokens.length)return json({ok:false,error:'TELEGRAM_BOT_TOKEN_REQUIRED'},424);
  const linkNonce=nonce();
  await env.LIVE_KV.put(BOOTSTRAP_KEY,JSON.stringify({nonce:linkNonce,createdAt:new Date().toISOString()}),{expirationTtl:BOOTSTRAP_TTL_SECONDS});
  const base=publicBase(request,env),webhookUrl=`${base}/api/telegram/pick-review-webhook`,bots=[];
  for(const configured of configuredTokens){
    const identity=await telegramCall(configured.token,'getMe');
    const username=text(identity.body?.result?.username);
    if(!identity.ok||!username){bots.push({source:configured.source,ok:false,username:username||null,error:'TELEGRAM_GET_ME_FAILED',httpStatus:identity.status});continue;}
    const webhook=await telegramCall(configured.token,'setWebhook',{url:webhookUrl,allowed_updates:['callback_query','message','edited_message','channel_post','edited_channel_post']});
    bots.push({source:configured.source,ok:webhook.ok===true,username,error:webhook.ok?null:'TELEGRAM_SET_WEBHOOK_FAILED',httpStatus:webhook.status});
  }
  const readyBots=bots.filter(bot=>bot.ok===true);
  if(!readyBots.length)return json({ok:false,error:'TELEGRAM_SET_WEBHOOK_FAILED_ALL_BOTS',bots},424);
  const primary=readyBots[0];
  return json({ok:true,ready:Boolean(storedChat),privateChatConfigured:Boolean(storedChat),botUsername:primary.username,botUsernames:readyBots.map(bot=>bot.username),configuredBotTokens:configuredTokens.length,webhooksConfigured:readyBots.length,bots,startParameter:linkNonce,startUrl:`https://t.me/${primary.username}?start=${linkNonce}`,expiresInSeconds:BOOTSTRAP_TTL_SECONDS});
}

export const PRIVATE_TELEGRAM_CHAT_KEY=CHAT_KEY;
export{withBootstrapTokenAlias,TELEGRAM_TOKEN_SOURCES,telegramTokens};
export default {withPrivateReviewTelegramEnv,capturePrivateTelegramBootstrapUpdate,handlePrivateTelegramBootstrap};
