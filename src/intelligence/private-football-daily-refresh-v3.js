import { requestApiFootballRows } from './api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { memoryStore } from '../services/memory-service.js';
import { indexFixtureRows } from './private-football-directory.js';
import { ingestSeasonFixtures, ingestRichFixtureRows, PRIVATE_FOOTBALL_WAREHOUSE } from './private-football-warehouse.js';
import { CATALOG_KEY } from './private-football-warehouse-backfill.js';

const MODEL='private-football-daily-refresh-v3';
const STATE_KEY=`${PRIVATE_FOOTBALL_WAREHOUSE.PREFIX}daily-refresh:state:v3`;
const DEFAULT_BUDGET=4;
const MAX_BUDGET=6;
const RECENT_DAYS=3;
const RICH_IDS_PER_REQUEST=20;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function num(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function store(env={}){return memoryStore(env);}
function apiKey(env={}){return text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);}
function budget(env={}){const parsed=Math.floor(Number(env.BETPRO_PRIVATE_WAREHOUSE_DAILY_REFRESH_MAX_REQUESTS||DEFAULT_BUDGET));return Number.isFinite(parsed)?Math.max(1,Math.min(MAX_BUDGET,parsed)):DEFAULT_BUDGET;}
async function readJson(kv,key,fallback=null){if(!kv?.get)return fallback;try{const raw=await kv.get(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(kv,key,value){if(!kv?.put)return false;try{await kv.put(key,JSON.stringify(value));return true;}catch{return false;}}
function dateKey(ms){return new Date(ms).toISOString().slice(0,10);}
function currentTargets(catalog={}){
  const targets=[];
  for(const competition of list(catalog?.competitions)){
    const leagueId=num(competition?.id),seasons=list(competition?.seasons);
    if(leagueId===null)continue;
    const current=seasons.find(season=>season?.current===true)||[...seasons].sort((a,b)=>Number(b?.year||0)-Number(a?.year||0))[0];
    if(!current||num(current.year)===null)continue;
    targets.push({leagueId,leagueName:text(competition?.name)||null,country:text(competition?.country)||null,season:num(current.year),coverage:object(current.coverage)});
  }
  // Equal global breadth: no popularity ranking. Minor leagues receive the same refresh rotation as majors.
  return targets.sort((a,b)=>Number(a.leagueId)-Number(b.leagueId));
}
async function apiCall(env,path,params={},options={}){
  const key=apiKey(env);if(!key){const error=new Error('API_FOOTBALL_KEY_REQUIRED');error.configuration=true;throw error;}
  const url=new URL(path,resolveApiFootballBaseUrl(env));for(const[name,value]of Object.entries(params))if(value!==null&&value!==undefined&&text(value)!=='')url.searchParams.set(name,text(value));
  return (options.requestRows||requestApiFootballRows)({url:url.toString(),headers:{accept:'application/json','x-apisports-key':key},fetchImpl:options.fetchImpl||fetch,store:store(env)});
}
function completedIds(rows=[]){const done=new Set(['FT','AET','PEN']);return list(rows).filter(row=>done.has(text(row?.fixture?.status?.short).toUpperCase())).map(row=>text(row?.fixture?.id)).filter(Boolean).slice(-RICH_IDS_PER_REQUEST);}

export async function runPrivateFootballDailyRefresh(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,skipped:true,reason:'WAREHOUSE_KV_MISSING',requests:0};
  const catalog=await readJson(kv,CATALOG_KEY,null);const targets=currentTargets(catalog||{});if(!targets.length)return{ok:true,skipped:true,reason:'WAREHOUSE_CATALOG_NOT_READY',requests:0};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),maxRequests=budget(env),state=await readJson(kv,STATE_KEY,{cursor:0,totalCycles:0,totalRequests:0}),completed=[];
  let requests=0,cursor=Math.max(0,Math.floor(Number(state?.cursor)||0))%targets.length,lastError=null;
  const from=dateKey(nowMs-RECENT_DAYS*86400000),to=dateKey(nowMs);
  while(requests<maxRequests&&targets.length){
    const target=targets[cursor%targets.length];
    try{
      const rows=await apiCall(env,'/fixtures',{league:target.leagueId,season:target.season,from,to},options);requests+=1;
      const [ingested,directory]=await Promise.all([ingestSeasonFixtures(env,rows,{leagueId:target.leagueId,season:target.season,source:'api-football-daily-refresh-v3'}),indexFixtureRows(env,rows)]);
      const ids=completedIds(rows);let rich=null;
      if(ids.length&&requests<maxRequests){
        const richRows=await apiCall(env,'/fixtures',{ids:ids.join('-')},options);requests+=1;rich=await ingestRichFixtureRows(env,richRows,{source:'api-football-daily-refresh-v3'});
      }
      completed.push({target:{leagueId:target.leagueId,leagueName:target.leagueName,country:target.country,season:target.season},window:{from,to},fixtures:Number(ingested?.count||0),teams:Number(ingested?.teams||0),rich,directory});
      cursor=(cursor+1)%targets.length;lastError=null;
    }catch(error){
      requests+=1;lastError={message:text(error?.message||error),leagueId:target.leagueId,season:target.season,at:new Date().toISOString()};cursor=(cursor+1)%targets.length;
      if(error?.rateLimited||/rate.?limit|quota|cooldown/i.test(lastError.message))break;
    }
  }
  const next={model:MODEL,cursor,totalTargets:targets.length,totalCycles:Number(state?.totalCycles||0)+1,totalRequests:Number(state?.totalRequests||0)+requests,lastRunAt:new Date(nowMs).toISOString(),window:{from,to,days:RECENT_DAYS},lastError};await writeJson(kv,STATE_KEY,next);
  return{ok:true,model:MODEL,requests,budget:maxRequests,targets:targets.length,completed,nextCursor:cursor,lastError,policy:{currentSeasonRefresh:true,minorLeaguesEqualPriority:true,richPlayerMatchStats:true,livePriority:true}};
}

export async function getPrivateFootballDailyRefreshState(env={}){return readJson(store(env),STATE_KEY,{model:MODEL,available:true,cursor:0,totalTargets:0,totalCycles:0,totalRequests:0,lastRunAt:null});}

export{MODEL,STATE_KEY,DEFAULT_BUDGET,MAX_BUDGET,RECENT_DAYS,currentTargets,completedIds,budget};
export default{runPrivateFootballDailyRefresh,getPrivateFootballDailyRefreshState};
