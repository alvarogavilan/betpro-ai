import { buildOAuth1Authorization, requiredOAuthSecrets, safeXApiError } from './x-controlled-publisher.js';
import { enqueueMarketingPost } from './x-marketing-os.js';

export const X_INBOUND_STATUS_KEY='betpro:marketing:x:inbound:last:v1';
export const X_INBOUND_SEEN_KEY='betpro:marketing:x:inbound:seen:v1';
const ME_URL='https://api.x.com/2/users/me';
const text=v=>String(v??'').trim();
const store=env=>env?.MARKETING_KV||env?.LIVE_KV||null;
const qs=params=>Object.entries(params).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
async function readJson(kv,key,fallback){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(kv,key,value,ttl=60*60*24*30){await kv.put(key,JSON.stringify(value),{expirationTtl:ttl});}
function creds(env={}){const c=requiredOAuthSecrets(env);return c.consumerKey&&c.consumerSecret&&c.accessToken&&c.accessTokenSecret?c:null;}
async function signedGet(urlBase,params,c,fetchImpl){const authorization=buildOAuth1Authorization('GET',urlBase,c,{queryParams:params});const response=await fetchImpl(`${urlBase}?${qs(params)}`,{method:'GET',headers:{authorization}});let payload={};try{payload=await response.json();}catch{}if(!response.ok)return{ok:false,httpStatus:response.status,error:safeXApiError(payload)};return{ok:true,payload};}
function sourceUrl(username,id){return `https://x.com/${username||'i'}/status/${id}`;}
function draftFor(content=''){
 const value=text(content).toLowerCase();
 if(/\?/.test(value))return 'Gracias por preguntar. Lo revisamos con datos y contexto antes de sacar una conclusión; si hay señal real, la publicamos con precio y evidencia.';
 if(/gracias|bien|buena|verde|acierto/.test(value))return '¡Gracias! Seguimos con el mismo criterio: evidencia, precio y transparencia también cuando una selección no sale.';
 return 'Gracias por escribir. En BetPro AI priorizamos contexto, evidencia y precio antes de publicar una conclusión.';
}
function privateTelegram(env={}){return{token:text(env.BETPRO_ALERT_BOT_TOKEN)||text(env.TELEGRAM_BOT_TOKEN),chatId:text(env.BETPRO_ALERT_CHAT_ID)||text(env.TELEGRAM_CHAT_ID)};}
async function notify(env,items,fetchImpl){const t=privateTelegram(env);if(!items.length)return{ok:true,notified:false,skipped:'NO_NEW_INBOUND'};if(!t.token||!t.chatId)return{ok:true,notified:false,skipped:'PRIVATE_TELEGRAM_NOT_CONFIGURED'};const lines=['💬 BETPRO AI — NUEVAS INTERACCIONES EN X'];for(const item of items.slice(0,5)){lines.push('',`@${item.username||item.authorId}: ${item.text.slice(0,180)}`,item.url,`Reply sugerido: ${item.reply}`);}const response=await fetchImpl(`https://api.telegram.org/bot${t.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:t.chatId,text:lines.join('\n'),disable_web_page_preview:true})});let payload={};try{payload=await response.json();}catch{}return{ok:response.ok&&payload?.ok===true,notified:response.ok&&payload?.ok===true,messageId:payload?.result?.message_id??null};}

export async function runXInboundMonitor(env={},options={}){
 const kv=store(env),c=creds(env),fetchImpl=options.fetchImpl||globalThis.fetch;if(!c)return{ok:false,blockers:['X_OAUTH_NOT_READY']};if(!kv?.get||!kv?.put)return{ok:false,blockers:['MARKETING_KV_REQUIRED']};
 const me=await signedGet(ME_URL,{'user.fields':'username'},c,fetchImpl);if(!me.ok)return{ok:false,blockers:['X_API_ME_REJECTED'],httpStatus:me.httpStatus,apiError:me.error};const userId=text(me.payload?.data?.id);if(!userId)return{ok:false,blockers:['X_ACCOUNT_ID_MISSING']};
 const mentionsBase=`https://api.x.com/2/users/${encodeURIComponent(userId)}/mentions`;const mentions=await signedGet(mentionsBase,{max_results:'10','tweet.fields':'author_id,created_at,conversation_id','expansions':'author_id','user.fields':'username'},c,fetchImpl);if(!mentions.ok)return{ok:false,blockers:['X_API_MENTIONS_REJECTED'],httpStatus:mentions.httpStatus,apiError:mentions.error};
 const users=new Map((mentions.payload?.includes?.users||[]).map(u=>[text(u.id),u]));const seen=await readJson(kv,X_INBOUND_SEEN_KEY,[]),seenSet=new Set(seen.map(text));const incoming=(mentions.payload?.data||[]).filter(t=>t?.id&&!seenSet.has(text(t.id))).map(t=>{const author=users.get(text(t.author_id));const username=text(author?.username)||null;const reply=draftFor(t.text);return{id:text(t.id),authorId:text(t.author_id),username,text:text(t.text),createdAt:text(t.created_at)||null,url:sourceUrl(username,text(t.id)),reply};});
 for(const item of incoming){await enqueueMarketingPost(env,{kind:'REPLY',content:item.reply,replyToPostId:item.id,sourcePostUrl:item.url,sourceAuthor:item.username||item.authorId,interactionReason:'DIRECT_MENTION_OR_REPLY',evidenceReference:'betpro-growth:inbound-interaction:v1'},options);}
 const merged=[...incoming.map(i=>i.id),...seen].slice(0,500);await writeJson(kv,X_INBOUND_SEEN_KEY,merged,60*60*24*90);const notification=await notify(env,incoming,fetchImpl);const status={ok:true,at:new Date().toISOString(),newInbound:incoming.length,queuedReplies:incoming.length,notification,items:incoming.slice(0,10)};await writeJson(kv,X_INBOUND_STATUS_KEY,status);return status;
}
export async function readXInboundStatus(env={}){return readJson(store(env),X_INBOUND_STATUS_KEY,null);}
export default{runXInboundMonitor,readXInboundStatus,X_INBOUND_STATUS_KEY};