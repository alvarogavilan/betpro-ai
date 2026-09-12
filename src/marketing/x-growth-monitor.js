import { buildOAuth1Authorization, requiredOAuthSecrets, safeXApiError } from './x-controlled-publisher.js';

export const X_GROWTH_MONITOR_KEY='betpro:marketing:x:growth-monitor:last:v1';
export const X_GROWTH_HISTORY_KEY='betpro:marketing:x:growth-monitor:history:v1';
const ME_URL='https://api.x.com/2/users/me';
const text=v=>String(v??'').trim();
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const store=env=>env?.MARKETING_KV||env?.LIVE_KV||null;
const qs=params=>Object.entries(params).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&');
async function readJson(kv,key,fallback){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(kv,key,value){await kv.put(key,JSON.stringify(value));}
function creds(env={}){const c=requiredOAuthSecrets(env);return c.consumerKey&&c.consumerSecret&&c.accessToken&&c.accessTokenSecret?c:null;}
function delta(current={},previous={}){const out={};for(const key of Object.keys(current))out[key]=num(current[key])-num(previous?.[key]);return out;}

async function signedGet(urlBase,params,credentials,fetchImpl){
 const authorization=buildOAuth1Authorization('GET',urlBase,credentials,{queryParams:params});
 const response=await fetchImpl(`${urlBase}?${qs(params)}`,{method:'GET',headers:{authorization}});
 let payload={};try{payload=await response.json();}catch{}
 if(!response.ok)return{ok:false,httpStatus:response.status,error:safeXApiError(payload)};
 return{ok:true,payload};
}

export async function fetchOwnXGrowthSnapshot(env={},options={}){
 const credentials=creds(env),kv=store(env),fetchImpl=options.fetchImpl||globalThis.fetch;
 if(!credentials)return{ok:false,blockers:['X_OAUTH_NOT_READY']};
 if(!kv?.get||!kv?.put)return{ok:false,blockers:['MARKETING_KV_REQUIRED']};
 const now=text(options.now)||new Date().toISOString(),nowMs=Date.parse(now)||Date.now();
 const previous=await readJson(kv,X_GROWTH_MONITOR_KEY,null);
 const minIntervalMs=Math.max(15,num(env.BETPRO_X_GROWTH_MONITOR_INTERVAL_MINUTES)||60)*60000;
 const previousMs=Date.parse(previous?.capturedAt||'');
 if(!options.force&&Number.isFinite(previousMs)&&nowMs-previousMs<minIntervalMs)return{ok:true,skipped:'MONITOR_INTERVAL_NOT_DUE',snapshot:previous};

 const me=await signedGet(ME_URL,{'user.fields':'public_metrics,created_at'},credentials,fetchImpl);
 if(!me.ok)return{ok:false,blockers:['X_API_ME_REJECTED'],httpStatus:me.httpStatus,apiError:me.error};
 const user=me.payload?.data||{},userId=text(user.id);
 if(!userId)return{ok:false,blockers:['X_ACCOUNT_ID_MISSING']};
 const tweetsBase=`https://api.x.com/2/users/${encodeURIComponent(userId)}/tweets`;
 const tweets=await signedGet(tweetsBase,{max_results:'10','tweet.fields':'public_metrics,created_at'},credentials,fetchImpl);
 if(!tweets.ok)return{ok:false,blockers:['X_API_TWEETS_REJECTED'],httpStatus:tweets.httpStatus,apiError:tweets.error};
 const recent=Array.isArray(tweets.payload?.data)?tweets.payload.data:[];
 const engagement=recent.reduce((acc,tweet)=>{const m=tweet?.public_metrics||{};acc.likes+=num(m.like_count);acc.replies+=num(m.reply_count);acc.retweets+=num(m.retweet_count);acc.quotes+=num(m.quote_count);acc.impressions+=num(m.impression_count);return acc;},{likes:0,replies:0,retweets:0,quotes:0,impressions:0});
 const pm=user.public_metrics||{};
 const account={followers:num(pm.followers_count),following:num(pm.following_count),tweets:num(pm.tweet_count),listed:num(pm.listed_count)};
 const snapshot={ok:true,capturedAt:now,account:{id:userId,username:text(user.username)||null,...account},recentPosts:{count:recent.length,...engagement},delta:previous?{account:delta(account,previous.account||{}),recentPosts:delta(engagement,previous.recentPosts||{})}:null};
 await writeJson(kv,X_GROWTH_MONITOR_KEY,snapshot);
 const history=await readJson(kv,X_GROWTH_HISTORY_KEY,[]);
 await writeJson(kv,X_GROWTH_HISTORY_KEY,[snapshot,...history].slice(0,168));
 return snapshot;
}

export async function readXGrowthSnapshot(env={}){return readJson(store(env),X_GROWTH_MONITOR_KEY,null);}

export default{fetchOwnXGrowthSnapshot,readXGrowthSnapshot,X_GROWTH_MONITOR_KEY,X_GROWTH_HISTORY_KEY};