import { readXGrowthSnapshot } from './x-growth-monitor.js';

export const X_CONTENT_OPTIMIZER_KEY='betpro:marketing:x:content-optimizer:last:v1';
const THEMES=['LIVE','FOOTBALL','VALUE','ESPORTS','TABLE_TENNIS','RESULT','OTHER'];
const text=v=>String(v??'').trim();
const num=v=>Number.isFinite(Number(v))?Number(v):0;
const store=env=>env?.MARKETING_KV||env?.LIVE_KV||null;
async function readJson(kv,key,fallback){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(kv,key,value){await kv.put(key,JSON.stringify(value));}
function weighted(m={}){return num(m.replies)*5+num(m.retweets)*4+num(m.quotes)*4+num(m.likes)+Math.min(5,num(m.impressions)/100);}
function emptyTheme(theme){return{theme,posts:0,likes:0,replies:0,retweets:0,quotes:0,impressions:0,score:0,scorePerPost:0};}
export function scoreThemes(snapshot={}){
 const map=new Map(THEMES.map(theme=>[theme,emptyTheme(theme)]));
 for(const item of snapshot?.recentPosts?.items||[]){const theme=THEMES.includes(text(item.theme))?text(item.theme):'OTHER',row=map.get(theme);row.posts+=1;for(const k of ['likes','replies','retweets','quotes','impressions'])row[k]+=num(item?.metrics?.[k]);}
 const ranked=[...map.values()].map(row=>{row.score=Number(weighted(row).toFixed(2));row.scorePerPost=row.posts?Number((row.score/row.posts).toFixed(2)):0;return row;}).sort((a,b)=>b.scorePerPost-a.scorePerPost||b.score-a.score);
 return ranked;
}
export async function runXContentOptimizer(env={},options={}){
 const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,blockers:['MARKETING_KV_REQUIRED']};
 const snapshot=options.snapshot||await readXGrowthSnapshot(env);if(!snapshot)return{ok:true,skipped:'NO_GROWTH_SNAPSHOT'};
 const ranked=scoreThemes(snapshot),eligible=ranked.filter(row=>row.posts>=2&&(row.replies+row.retweets+row.quotes+row.likes)>=2&&row.score>0);
 const winner=eligible[0]||null,runnerUp=eligible[1]||null;
 const preferredTheme=winner?.theme||null;
 const confidence=winner?Math.min(1,Number(((winner.scorePerPost/(Math.max(1,runnerUp?.scorePerPost||0)+winner.scorePerPost))*1.25).toFixed(3))):0;
 const result={ok:true,at:text(options.now)||new Date().toISOString(),preferredTheme,confidence,sufficientEvidence:Boolean(winner),ranking:ranked.slice(0,7),basis:{postsAnalyzed:num(snapshot?.recentPosts?.count),followers:num(snapshot?.account?.followers),capturedAt:snapshot?.capturedAt||null}};
 await writeJson(kv,X_CONTENT_OPTIMIZER_KEY,result);return result;
}
export async function readXContentOptimizer(env={}){return readJson(store(env),X_CONTENT_OPTIMIZER_KEY,null);}
export default{runXContentOptimizer,readXContentOptimizer,scoreThemes,X_CONTENT_OPTIMIZER_KEY};