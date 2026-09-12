import { buildOAuth1Authorization, publishApprovedXPost, requiredOAuthSecrets, safeXApiError } from './x-controlled-publisher.js';
import { enqueueMarketingPost } from './x-marketing-os.js';

export const X_INBOUND_STATUS_KEY='betpro:marketing:x:inbound:last:v3';
export const X_INBOUND_SEEN_KEY='betpro:marketing:x:inbound:seen:v3';
const ME_URL='https://api.x.com/2/users/me';
const FOLLOWING_URL=userId=>`https://api.x.com/2/users/${encodeURIComponent(userId)}/following`;
const text=v=>String(v??'').trim();
const enabled=v=>v===true||text(v).toLowerCase()==='true';
const num=(v,fallback=0)=>Number.isFinite(Number(v))?Number(v):fallback;
const store=env=>env?.MARKETING_KV||env?.LIVE_KV||null;
const qs=params=>Object.entries(params).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
async function readJson(kv,key,fallback){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(kv,key,value,ttl=60*60*24*30){await kv.put(key,JSON.stringify(value),{expirationTtl:ttl});}
function creds(env={}){const c=requiredOAuthSecrets(env);return c.consumerKey&&c.consumerSecret&&c.accessToken&&c.accessTokenSecret?c:null;}
async function signedGet(urlBase,params,c,fetchImpl){const authorization=buildOAuth1Authorization('GET',urlBase,c,{queryParams:params});const response=await fetchImpl(`${urlBase}?${qs(params)}`,{method:'GET',headers:{authorization}});let payload={};try{payload=await response.json();}catch{}if(!response.ok)return{ok:false,httpStatus:response.status,error:safeXApiError(payload)};return{ok:true,payload};}
function sourceUrl(username,id){return `https://x.com/${username||'i'}/status/${id}`;}
function madridDate(nowMs=Date.now()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(nowMs));const get=t=>parts.find(p=>p.type===t)?.value||'';return `${get('year')}-${get('month')}-${get('day')}`;}
function draftFor(content=''){
 const value=text(content).toLowerCase();
 if(/gracias|bien|buena|verde|acierto|enhorabuena|bravo/.test(value))return '¡Gracias! Seguimos con el mismo criterio: evidencia, precio y transparencia también cuando una selección no sale.';
 if(/\?/.test(value)&&/(f[uú]tbol|partido|gol|corner|c[oó]rner|tarjeta|tiro|cuota|value|bet365|pick|live|directo|cs2|esport|tenis de mesa|table tennis)/i.test(value))return 'Gracias por preguntar. Lo revisamos con datos y contexto antes de sacar una conclusión; si hay señal real, la publicamos con precio y evidencia.';
 return 'Gracias por escribir. En BetPro AI priorizamos contexto, evidencia y precio antes de publicar una conclusión.';
}
function autoSafe(content=''){
 const value=text(content);
 if(!value||value.length>240)return false;
 if(/https?:\/\/|www\.|t\.me\/|telegram|whatsapp|dm\b|casino|crypto|100\s*%|segur[oa]|garantiz|insult|idiota|estafa/i.test(value))return false;
 return /gracias|bien|buena|verde|acierto|enhorabuena|bravo|\?/.test(value.toLowerCase());
}
function privateTelegram(env={}){return{token:text(env.BETPRO_ALERT_BOT_TOKEN)||text(env.TELEGRAM_BOT_TOKEN),chatId:text(env.BETPRO_ALERT_CHAT_ID)||text(env.TELEGRAM_CHAT_ID)};}
async function notify(env,items,fetchImpl){const t=privateTelegram(env);if(!items.length)return{ok:true,notified:false,skipped:'NO_NEW_INBOUND'};if(!t.token||!t.chatId)return{ok:true,notified:false,skipped:'PRIVATE_TELEGRAM_NOT_CONFIGURED'};const lines=['💬 BETPRO AI — NUEVAS INTERACCIONES EN X'];for(const item of items.slice(0,5)){lines.push('',`@${item.username||item.authorId}: ${item.text.slice(0,180)}`,item.url,item.autoPublished?`✅ Reply automático publicado · Post ${item.replyPostId||'confirmado'}`:`📝 Reply a revisión: ${item.reply}`,item.autoFollowed?'➕ Follow-back automático ejecutado':'');}const response=await fetchImpl(`https://api.telegram.org/bot${t.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:t.chatId,text:lines.filter(Boolean).join('\n'),disable_web_page_preview:true})});let payload={};try{payload=await response.json();}catch{}return{ok:response.ok&&payload?.ok===true,notified:response.ok&&payload?.ok===true,messageId:payload?.result?.message_id??null};}
async function autoReply(env,kv,item,options={}){
 if(!enabled(env.BETPRO_X_INBOUND_AUTO_REPLY_ENABLED)||!autoSafe(item.text))return{ok:false,skipped:'NOT_AUTO_SAFE'};
 const date=madridDate(Number.isFinite(options.nowMs)?options.nowMs:Date.now()),counterKey=`betpro:marketing:x:inbound:auto-count:v3:${date}`,count=num(await kv.get(counterKey),0),limit=Math.max(1,Math.min(8,num(env.BETPRO_X_INBOUND_AUTO_REPLY_DAILY_LIMIT,6)));
 if(count>=limit)return{ok:false,skipped:'DAILY_LIMIT_REACHED'};
 const result=await publishApprovedXPost({state:'PENDING_AUTOMATIC_POLICY',automaticPolicyApproved:true,automaticPolicyReference:`betpro-x-inbound-auto:v3:${item.id}`,content:item.reply,replyToPostId:item.id,evidenceReference:'betpro-growth:inbound-interaction:auto:v3',externalEffectsExecuted:false},env,options);
 if(result.ok)await kv.put(counterKey,String(count+1),{expirationTtl:60*60*48});
 return result;
}
async function autoFollowInteractor(env,kv,userId,item,c,options={}){
 if(!enabled(env.BETPRO_X_INBOUND_AUTO_FOLLOW_ENABLED)||!autoSafe(item.text))return{ok:false,skipped:'AUTO_FOLLOW_DISABLED_OR_UNSAFE'};
 if(!item.authorId||item.authorId===userId)return{ok:false,skipped:'INVALID_FOLLOW_TARGET'};
 const seenKey=`betpro:marketing:x:inbound:auto-followed:v1:${item.authorId}`;if(await kv.get(seenKey))return{ok:true,skipped:'ALREADY_FOLLOWED',idempotent:true};
 const date=madridDate(Number.isFinite(options.nowMs)?options.nowMs:Date.now()),counterKey=`betpro:marketing:x:inbound:auto-follow-count:v1:${date}`,count=num(await kv.get(counterKey),0),limit=Math.max(1,Math.min(3,num(env.BETPRO_X_INBOUND_AUTO_FOLLOW_DAILY_LIMIT,3)));
 if(count>=limit)return{ok:false,skipped:'AUTO_FOLLOW_DAILY_LIMIT_REACHED'};
 const url=FOLLOWING_URL(userId),fetchImpl=options.fetchImpl||globalThis.fetch,authorization=buildOAuth1Authorization('POST',url,c,options),response=await fetchImpl(url,{method:'POST',headers:{authorization,'content-type':'application/json'},body:JSON.stringify({target_user_id:item.authorId})});let payload={};try{payload=await response.json();}catch{}
 if(!response.ok)return{ok:false,blockers:['X_API_REJECTED_FOLLOW'],httpStatus:response.status,apiError:safeXApiError(payload)};
 await kv.put(seenKey,JSON.stringify({at:new Date().toISOString(),username:item.username||null}),{expirationTtl:60*60*24*90});await kv.put(counterKey,String(count+1),{expirationTtl:60*60*48});return{ok:true,followed:true,targetUserId:item.authorId};
}

export async function runXInboundMonitor(env={},options={}){
 const kv=store(env),c=creds(env),fetchImpl=options.fetchImpl||globalThis.fetch;if(!c)return{ok:false,blockers:['X_OAUTH_NOT_READY']};if(!kv?.get||!kv?.put)return{ok:false,blockers:['MARKETING_KV_REQUIRED']};
 const me=await signedGet(ME_URL,{'user.fields':'username'},c,fetchImpl);if(!me.ok)return{ok:false,blockers:['X_API_ME_REJECTED'],httpStatus:me.httpStatus,apiError:me.error};const userId=text(me.payload?.data?.id);if(!userId)return{ok:false,blockers:['X_ACCOUNT_ID_MISSING']};
 const mentionsBase=`https://api.x.com/2/users/${encodeURIComponent(userId)}/mentions`;const mentions=await signedGet(mentionsBase,{max_results:'10','tweet.fields':'author_id,created_at,conversation_id','expansions':'author_id','user.fields':'username'},c,fetchImpl);if(!mentions.ok)return{ok:false,blockers:['X_API_MENTIONS_REJECTED'],httpStatus:mentions.httpStatus,apiError:mentions.error};
 const users=new Map((mentions.payload?.includes?.users||[]).map(u=>[text(u.id),u]));const seen=await readJson(kv,X_INBOUND_SEEN_KEY,[]),seenSet=new Set(seen.map(text));const incoming=(mentions.payload?.data||[]).filter(t=>t?.id&&!seenSet.has(text(t.id))).map(t=>{const author=users.get(text(t.author_id));const username=text(author?.username)||null;const reply=draftFor(t.text);return{id:text(t.id),authorId:text(t.author_id),username,text:text(t.text),createdAt:text(t.created_at)||null,url:sourceUrl(username,text(t.id)),reply,autoPublished:false,replyPostId:null,autoFollowed:false};});
 let autoPublished=0,queuedReplies=0,autoFollowed=0;
 for(const item of incoming){const automatic=await autoReply(env,kv,item,{...options,fetchImpl});if(automatic?.ok===true){item.autoPublished=true;item.replyPostId=text(automatic.postId)||null;autoPublished++;}else{await enqueueMarketingPost(env,{kind:'REPLY',content:item.reply,replyToPostId:item.id,sourcePostUrl:item.url,sourceAuthor:item.username||item.authorId,interactionReason:'DIRECT_MENTION_OR_REPLY',evidenceReference:'betpro-growth:inbound-interaction:v3'},options);queuedReplies++;}const followed=await autoFollowInteractor(env,kv,userId,item,c,{...options,fetchImpl});if(followed?.followed===true){item.autoFollowed=true;autoFollowed++;}}
 const merged=[...incoming.map(i=>i.id),...seen].slice(0,500);await writeJson(kv,X_INBOUND_SEEN_KEY,merged,60*60*24*90);const notification=await notify(env,incoming,fetchImpl);const status={ok:true,at:new Date().toISOString(),newInbound:incoming.length,autoPublished,queuedReplies,autoFollowed,notification,items:incoming.slice(0,10)};await writeJson(kv,X_INBOUND_STATUS_KEY,status);return status;
}
export async function readXInboundStatus(env={}){return readJson(store(env),X_INBOUND_STATUS_KEY,null);}
export default{runXInboundMonitor,readXInboundStatus,X_INBOUND_STATUS_KEY};
