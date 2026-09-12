import { buildOAuth1Authorization, requiredOAuthSecrets, safeXApiError } from './x-controlled-publisher.js';

export const X_GROWTH_MONITOR_KEY='betpro:marketing:x:growth-monitor:last:v3';
export const X_GROWTH_HISTORY_KEY='betpro:marketing:x:growth-monitor:history:v3';
export const X_GROWTH_ALERT_KEY='betpro:marketing:x:growth-monitor:last-alert:v3';
const ME_URL='https://api.x.com/2/users/me';
const text=v=>String(v??'').trim();
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const store=env=>env?.MARKETING_KV||env?.LIVE_KV||null;
const qs=params=>Object.entries(params).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
async function readJson(kv,key,fallback){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(kv,key,value,options){await kv.put(key,JSON.stringify(value),options);}
function creds(env={}){const c=requiredOAuthSecrets(env);return c.consumerKey&&c.consumerSecret&&c.accessToken&&c.accessTokenSecret?c:null;}
function delta(current={},previous={}){const out={};for(const key of Object.keys(current))out[key]=num(current[key])-num(previous?.[key]);return out;}
function metrics(m={}){return{likes:num(m.like_count),replies:num(m.reply_count),retweets:num(m.retweet_count),quotes:num(m.quote_count),impressions:num(m.impression_count)};}
function sumMetrics(items=[]){return items.reduce((a,item)=>{for(const k of ['likes','replies','retweets','quotes','impressions'])a[k]+=num(item?.metrics?.[k]);return a;},{likes:0,replies:0,retweets:0,quotes:0,impressions:0});}
export function classifyXContentTheme(value=''){const c=text(value).toLowerCase();if(/esport|cs2|counter.?strike|valorant|league of legends|\blol\b/.test(c))return'ESPORTS';if(/tenis de mesa|table tennis/.test(c))return'TABLE_TENNIS';if(/✅|green|acertad|ganad|resultado/.test(c))return'RESULT';if(/live|en directo|minuto|ritmo|corner|c[oó]rner|tarjeta|tiro a puerta/.test(c))return'LIVE';if(/value|\bev\b|cuota|precio/.test(c))return'VALUE';if(/f[uú]tbol|football|partido|laliga|champions|europa league/.test(c))return'FOOTBALL';return'OTHER';}
function perPostDelta(current=[],previous=[]){const before=new Map(previous.map(item=>[text(item.id),item]));const totals={likes:0,replies:0,retweets:0,quotes:0,impressions:0,newPosts:0,postsWithGrowth:0};const items=[];for(const item of current){const prior=before.get(text(item.id));const d={};for(const k of ['likes','replies','retweets','quotes','impressions'])d[k]=Math.max(0,num(item.metrics?.[k])-num(prior?.metrics?.[k]));if(!prior)totals.newPosts+=1;const gained=['likes','replies','retweets','quotes','impressions'].some(k=>d[k]>0);if(gained)totals.postsWithGrowth+=1;for(const k of ['likes','replies','retweets','quotes','impressions'])totals[k]+=d[k];items.push({id:item.id,theme:item.theme||'OTHER',delta:d,newPost:!prior,gained});}return{totals,items};}

async function signedGet(urlBase,params,credentials,fetchImpl){
 const authorization=buildOAuth1Authorization('GET',urlBase,credentials,{queryParams:params});
 const response=await fetchImpl(`${urlBase}?${qs(params)}`,{method:'GET',headers:{authorization}});
 let payload={};try{payload=await response.json();}catch{}
 if(!response.ok)return{ok:false,httpStatus:response.status,error:safeXApiError(payload)};
 return{ok:true,payload};
}
function privateTelegram(env={}){const token=text(env.BETPRO_ALERT_BOT_TOKEN)||text(env.TELEGRAM_BOT_TOKEN);const chatId=text(env.BETPRO_ALERT_CHAT_ID)||text(env.TELEGRAM_CHAT_ID);return{token,chatId};}
async function notifyPositiveGrowth(env,snapshot,fetchImpl){const followerDelta=num(snapshot?.delta?.account?.followers),g=snapshot?.delta?.engagement||{},interactionDelta=num(g.likes)+num(g.replies)+num(g.retweets)+num(g.quotes);if(followerDelta<=0&&interactionDelta<=0)return{ok:true,notified:false,skipped:'NO_POSITIVE_GROWTH'};const kv=store(env),telegram=privateTelegram(env);if(!telegram.token||!telegram.chatId)return{ok:true,notified:false,skipped:'PRIVATE_TELEGRAM_NOT_CONFIGURED'};const signature=JSON.stringify({capturedAt:snapshot.capturedAt,followers:snapshot.account.followers,followerDelta,likes:num(g.likes),replies:num(g.replies),retweets:num(g.retweets),quotes:num(g.quotes)});const prior=await readJson(kv,X_GROWTH_ALERT_KEY,null);if(prior?.signature===signature)return{ok:true,notified:false,idempotent:true};const lines=['📈 BETPRO AI — CRECIMIENTO REAL EN X',`Seguidores: ${snapshot.account.followers}${followerDelta?` (${followerDelta>0?'+':''}${followerDelta})`:''}`,`Interacciones nuevas: ❤️ ${num(g.likes)} · 💬 ${num(g.replies)} · 🔁 ${num(g.retweets)} · 💭 ${num(g.quotes)}`,`Posts con crecimiento: ${num(g.postsWithGrowth)}`];const response=await fetchImpl(`https://api.telegram.org/bot${telegram.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:telegram.chatId,text:lines.join('\n'),disable_web_page_preview:true})});let payload={};try{payload=await response.json();}catch{}if(!response.ok||payload?.ok!==true)return{ok:false,notified:false,error:'TELEGRAM_GROWTH_ALERT_FAILED',httpStatus:Number(response.status||0)};await writeJson(kv,X_GROWTH_ALERT_KEY,{signature,at:snapshot.capturedAt,messageId:payload?.result?.message_id??null},{expirationTtl:60*60*24*90});return{ok:true,notified:true,messageId:payload?.result?.message_id??null};}

export async function fetchOwnXGrowthSnapshot(env={},options={}){
 const credentials=creds(env),kv=store(env),fetchImpl=options.fetchImpl||globalThis.fetch;
 if(!credentials)return{ok:false,blockers:['X_OAUTH_NOT_READY']};
 if(!kv?.get||!kv?.put)return{ok:false,blockers:['MARKETING_KV_REQUIRED']};
 const now=text(options.now)||new Date().toISOString(),nowMs=Date.parse(now)||Date.now();
 const previous=await readJson(kv,X_GROWTH_MONITOR_KEY,null);
 const minIntervalMs=Math.max(15,num(env.BETPRO_X_GROWTH_MONITOR_INTERVAL_MINUTES)||60)*60000;
 const previousMs=Date.parse(previous?.capturedAt||'');
 if(!options.force&&Number.isFinite(previousMs)&&nowMs-previousMs<minIntervalMs)return{ok:true,skipped:'MONITOR_INTERVAL_NOT_DUE',snapshot:previous};

 const me=await signedGet(ME_URL,{'user.fields':'public_metrics,created_at,username'},credentials,fetchImpl);
 if(!me.ok)return{ok:false,blockers:['X_API_ME_REJECTED'],httpStatus:me.httpStatus,apiError:me.error};
 const user=me.payload?.data||{},userId=text(user.id);
 if(!userId)return{ok:false,blockers:['X_ACCOUNT_ID_MISSING']};
 const tweetsBase=`https://api.x.com/2/users/${encodeURIComponent(userId)}/tweets`;
 const tweets=await signedGet(tweetsBase,{max_results:'25','tweet.fields':'public_metrics,created_at'},credentials,fetchImpl);
 if(!tweets.ok)return{ok:false,blockers:['X_API_TWEETS_REJECTED'],httpStatus:tweets.httpStatus,apiError:tweets.error};
 const items=(Array.isArray(tweets.payload?.data)?tweets.payload.data:[]).map(tweet=>{const content=text(tweet.text);return{id:text(tweet.id),createdAt:text(tweet.created_at)||null,text:content,theme:classifyXContentTheme(content),metrics:metrics(tweet.public_metrics||{})};}).filter(item=>item.id);
 const engagement=sumMetrics(items),postGrowth=perPostDelta(items,previous?.recentPosts?.items||[]);
 const pm=user.public_metrics||{};
 const account={followers:num(pm.followers_count),following:num(pm.following_count),tweets:num(pm.tweet_count),listed:num(pm.listed_count)};
 const snapshot={ok:true,capturedAt:now,account:{id:userId,username:text(user.username)||null,...account},recentPosts:{count:items.length,...engagement,items},delta:previous?{account:delta(account,previous.account||{}),engagement:postGrowth.totals,posts:postGrowth.items}:null};
 await writeJson(kv,X_GROWTH_MONITOR_KEY,snapshot);
 const history=await readJson(kv,X_GROWTH_HISTORY_KEY,[]);
 await writeJson(kv,X_GROWTH_HISTORY_KEY,[snapshot,...history].slice(0,168));
 const alert=previous?await notifyPositiveGrowth(env,snapshot,fetchImpl):{ok:true,notified:false,skipped:'BASELINE_SNAPSHOT'};
 return{...snapshot,alert};
}

export async function readXGrowthSnapshot(env={}){return readJson(store(env),X_GROWTH_MONITOR_KEY,null);}

export default{fetchOwnXGrowthSnapshot,readXGrowthSnapshot,classifyXContentTheme,X_GROWTH_MONITOR_KEY,X_GROWTH_HISTORY_KEY,X_GROWTH_ALERT_KEY};