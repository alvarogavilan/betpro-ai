import { readXGrowthSnapshot } from './x-growth-monitor.js';

export const X_CONTENT_OPTIMIZER_KEY='betpro:marketing:x:content-optimizer:last:v2';
const THEMES=['LIVE','FOOTBALL','VALUE','ESPORTS','TABLE_TENNIS','RESULT','OTHER'];
const text=v=>String(v??'').trim();
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const store=env=>env?.MARKETING_KV||env?.LIVE_KV||null;
async function readJson(kv,key,fallback){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(kv,key,value){await kv.put(key,JSON.stringify(value));}
function weighted(m={}){return num(m.replies)*5+num(m.retweets)*4+num(m.quotes)*4+num(m.likes)+Math.min(5,num(m.impressions)/100);}
function emptyTheme(theme){return{theme,posts:0,likes:0,replies:0,retweets:0,quotes:0,impressions:0,score:0,scorePerPost:0,reliability:0,adjustedScore:0};}
export function scoreThemes(snapshot={}){
 const map=new Map(THEMES.map(theme=>[theme,emptyTheme(theme)]));
 for(const item of snapshot?.recentPosts?.items||[]){const theme=THEMES.includes(text(item.theme))?text(item.theme):'OTHER',row=map.get(theme);row.posts+=1;for(const k of ['likes','replies','retweets','quotes','impressions'])row[k]+=num(item?.metrics?.[k]);}
 const ranked=[...map.values()].map(row=>{row.score=Number(weighted(row).toFixed(2));row.scorePerPost=row.posts?Number((row.score/row.posts).toFixed(2)):0;row.reliability=Number(Math.min(1,row.posts/5).toFixed(3));row.adjustedScore=Number((row.scorePerPost*row.reliability).toFixed(2));return row;}).sort((a,b)=>b.adjustedScore-a.adjustedScore||b.scorePerPost-a.scorePerPost||b.score-a.score);
 return ranked;
}
export async function runXContentOptimizer(env={},options={}){
 const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,blockers:['MARKETING_KV_REQUIRED']};
 const snapshot=options.snapshot||await readXGrowthSnapshot(env);if(!snapshot)return{ok:true,skipped:'NO_GROWTH_SNAPSHOT'};
 const ranked=scoreThemes(snapshot),eligible=ranked.filter(row=>row.posts>=3&&(row.replies+row.retweets+row.quotes)>=1&&(row.replies+row.retweets+row.quotes+row.likes)>=3&&row.adjustedScore>0);
 const winner=eligible[0]||null,runnerUp=eligible[1]||null;
 const preferredTheme=winner?.theme||null;
 const separation=winner?Math.max(0,winner.adjustedScore-num(runnerUp?.adjustedScore)):0;
 const confidence=winner?Number(Math.min(1,(winner.reliability*0.55)+(Math.min(1,separation/Math.max(1,winner.adjustedScore))*0.45)).toFixed(3)):0;
 const result={ok:true,at:text(options.now)||new Date().toISOString(),preferredTheme,confidence,sufficientEvidence:Boolean(winner&&confidence>=0.5),ranking:ranked.slice(0,7),basis:{postsAnalyzed:num(snapshot?.recentPosts?.count),followers:num(snapshot?.account?.followers),capturedAt:snapshot?.capturedAt||null,minPostsPerWinner:3,requiresConversationSignal:true,rankingMetric:'sample-size-adjusted weighted engagement'}};
 await writeJson(kv,X_CONTENT_OPTIMIZER_KEY,result);return result;
}
export async function readXContentOptimizer(env={}){return readJson(store(env),X_CONTENT_OPTIMIZER_KEY,null);}
export default{runXContentOptimizer,readXContentOptimizer,scoreThemes,X_CONTENT_OPTIMIZER_KEY};