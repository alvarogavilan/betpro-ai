import { listMarketingQueue } from './x-marketing-os.js';
import { listFollowRecommendations } from './x-discovery.js';

export const X_DISCOVERY_NOTIFICATION_KEY='betpro:marketing:x:discovery:last-opportunity-notification:v1';
const text=v=>String(v??'').trim();
const store=env=>env?.MARKETING_KV||env?.LIVE_KV||null;
function telegram(env={}){return{token:text(env.BETPRO_ALERT_BOT_TOKEN)||text(env.TELEGRAM_BOT_TOKEN),chatId:text(env.BETPRO_ALERT_CHAT_ID)||text(env.TELEGRAM_CHAT_ID)};}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeJson(kv,key,value){await kv.put(key,JSON.stringify(value),{expirationTtl:60*60*24*30});}
function signatureFor(replies=[],follows=[]){return JSON.stringify({replies:replies.map(x=>x.replyToPostId).filter(Boolean).sort(),follows:follows.map(x=>x.authorId).filter(Boolean).sort()});}
export async function notifyXDiscoveryOpportunities(env={},options={}){
 const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,blockers:['MARKETING_KV_REQUIRED']};
 const t=telegram(env);if(!t.token||!t.chatId)return{ok:true,notified:false,skipped:'PRIVATE_TELEGRAM_NOT_CONFIGURED'};
 const queueResult=await listMarketingQueue(env),followRaw=await listFollowRecommendations(env);
 const replies=(queueResult.queue||[]).filter(p=>p?.kind==='REPLY'&&p?.state==='PENDING_HUMAN_REVIEW'&&p?.sourcePostUrl).slice(-3).reverse();
 const follows=(Array.isArray(followRaw)?followRaw:(followRaw?.recommendations||[])).filter(x=>x?.sourcePostUrl).slice(0,3);
 if(!replies.length&&!follows.length)return{ok:true,notified:false,skipped:'NO_ACTIONABLE_DISCOVERY_OPPORTUNITIES'};
 const signature=signatureFor(replies,follows),previous=await readJson(kv,X_DISCOVERY_NOTIFICATION_KEY);if(previous?.signature===signature)return{ok:true,notified:false,idempotent:true};
 const lines=['🎯 BETPRO AI — OPORTUNIDADES REALES EN X'];
 if(replies.length){lines.push('',`Replies pendientes: ${replies.length}`);for(const r of replies){lines.push(`• @${text(r.sourceAuthor)||'cuenta'} — ${text(r.content)}`,text(r.sourcePostUrl));}}
 if(follows.length){lines.push('',`Cuentas relevantes detectadas: ${follows.length}`);for(const f of follows){lines.push(`• @${text(f.username)||text(f.authorId)} · relevancia ${Number(f.relevanceScore||0).toFixed(1)}`,text(f.sourcePostUrl));}}
 lines.push('','Discovery automático: activo · replies/follows automáticos: NO (protección anti-spam).');
 const response=await(options.fetchImpl||globalThis.fetch)(`https://api.telegram.org/bot${t.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:t.chatId,text:lines.join('\n'),disable_web_page_preview:true})});let payload={};try{payload=await response.json();}catch{}
 if(!response.ok||payload?.ok!==true)return{ok:false,notified:false,error:'X_DISCOVERY_TELEGRAM_FAILED',httpStatus:Number(response.status||0)};
 const status={ok:true,notified:true,signature,at:new Date(Number.isFinite(options.nowMs)?options.nowMs:Date.now()).toISOString(),replyCount:replies.length,followCount:follows.length,messageId:payload?.result?.message_id??null};await writeJson(kv,X_DISCOVERY_NOTIFICATION_KEY,status);return status;
}
export async function readXDiscoveryOpportunityNotification(env={}){return readJson(store(env),X_DISCOVERY_NOTIFICATION_KEY);}
export default{notifyXDiscoveryOpportunities,readXDiscoveryOpportunityNotification,X_DISCOVERY_NOTIFICATION_KEY};