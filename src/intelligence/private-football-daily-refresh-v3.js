import { requestApiFootballRows } from './api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { memoryStore } from '../services/memory-service.js';
import { indexFixtureRows } from './private-football-directory.js';
import { ingestSeasonFixtures, ingestFixtureStatistics, ingestFixtureEvents, ingestFixtureLineups, ingestFixturePlayers, ingestFixtureInjuries, PRIVATE_FOOTBALL_WAREHOUSE } from './private-football-warehouse.js';
import { CATALOG_KEY, DETAIL_FIELDS, DETAIL_FIELD_PATH } from './private-football-warehouse-backfill.js';

const MODEL='private-football-daily-refresh-v4';
const STATE_KEY=`${PRIVATE_FOOTBALL_WAREHOUSE.PREFIX}daily-refresh:state:v3`;
const DEFAULT_BUDGET=4;
const MAX_BUDGET=6;
const RECENT_DAYS=3;
const RICH_IDS_PER_REQUEST=20;
const MAX_DETAIL_QUEUE=500;
// Same real per-fixture endpoint fix as private-football-warehouse-backfill.js's runDetailTask
// (see that file's DETAIL_FIELDS comment for the confirmed real endpoint shapes): this module
// had the identical bug -- a bulk `/fixtures?ids=<batch>` call fed into ingestRichFixtureRows(),
// which cannot return events/lineups/statistics/players because that bulk endpoint's response
// shape never carries those fields. DETAIL_FIELDS/DETAIL_FIELD_PATH are imported from the
// backfill module rather than redefined here, so both real per-fixture consumers stay in sync.
const DETAIL_FIELD_INGEST={statistics:ingestFixtureStatistics,events:ingestFixtureEvents,lineups:ingestFixtureLineups,players:ingestFixturePlayers,injuries:ingestFixtureInjuries};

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
  // 2026-09-04 (P0, real production evidence: the account's real daily quota was observed fully
  // exhausted mid-day): a daily historical-warehouse refresh of already-completed fixtures -- no
  // live/prematch pick ever depends on this lane -- tagged 'backfill' and routed through
  // api-football-backpressure.js's new lane-aware daily reservation.
  return (options.requestRows||requestApiFootballRows)({url:url.toString(),headers:{accept:'application/json','x-apisports-key':key},fetchImpl:options.fetchImpl||fetch,store:store(env),lane:'backfill'});
}
function completedIds(rows=[]){const done=new Set(['FT','AET','PEN']);return list(rows).filter(row=>done.has(text(row?.fixture?.status?.short).toUpperCase())).map(row=>text(row?.fixture?.id)).filter(Boolean).slice(-RICH_IDS_PER_REQUEST);}

export async function runPrivateFootballDailyRefresh(env={},options={}){
  const kv=store(env);if(!kv?.get||!kv?.put)return{ok:false,skipped:true,reason:'WAREHOUSE_KV_MISSING',requests:0};
  const catalog=await readJson(kv,CATALOG_KEY,null);const targets=currentTargets(catalog||{});if(!targets.length)return{ok:true,skipped:true,reason:'WAREHOUSE_CATALOG_NOT_READY',requests:0};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),maxRequests=budget(env),state=await readJson(kv,STATE_KEY,{cursor:0,totalCycles:0,totalRequests:0,detailQueue:[]}),completed=[];
  let requests=0,cursor=Math.max(0,Math.floor(Number(state?.cursor)||0))%targets.length,lastError=null;
  const detailQueue=list(state?.detailQueue).map(item=>({fixtureId:text(item?.fixtureId),remaining:list(item?.remaining).length?list(item.remaining):[...DETAIL_FIELDS]})).filter(item=>item.fixtureId);
  const from=dateKey(nowMs-RECENT_DAYS*86400000),to=dateKey(nowMs);
  while(requests<maxRequests&&targets.length){
    // Real per-fixture detail work already queued from an earlier cycle is drained first, one
    // real HTTP call (one DETAIL_FIELDS entry) per loop iteration -- the same "one real call ==
    // one budget unit" discipline the season/detail lanes in private-football-warehouse-backfill.js
    // use -- so a fixture discovered by an earlier league window is never starved by new league
    // windows rotating in ahead of it.
    if(detailQueue.length){
      const task=detailQueue[0],field=task.remaining[0];
      try{
        const rows=await apiCall(env,DETAIL_FIELD_PATH[field],{fixture:task.fixtureId},options);requests+=1;
        const ingested=await DETAIL_FIELD_INGEST[field](env,task.fixtureId,rows,{source:'api-football-daily-refresh-v4'});
        const nextRemaining=task.remaining.slice(1);
        if(nextRemaining.length)detailQueue[0]={...task,remaining:nextRemaining};else detailQueue.shift();
        completed.push({detail:{fixtureId:task.fixtureId,field,rows:Array.isArray(rows)?rows.length:0,ingested,fixtureComplete:!nextRemaining.length}});
        lastError=null;
      }catch(error){
        requests+=1;lastError={message:text(error?.message||error),fixtureId:task.fixtureId,field,at:new Date().toISOString()};
        detailQueue.push(detailQueue.shift());
        if(error?.rateLimited||/rate.?limit|quota|cooldown/i.test(lastError.message))break;
      }
      continue;
    }
    const target=targets[cursor%targets.length];
    try{
      const rows=await apiCall(env,'/fixtures',{league:target.leagueId,season:target.season,from,to},options);requests+=1;
      const [ingested,directory]=await Promise.all([ingestSeasonFixtures(env,rows,{leagueId:target.leagueId,season:target.season,source:'api-football-daily-refresh-v4'}),indexFixtureRows(env,rows)]);
      const ids=completedIds(rows);
      if(detailQueue.length<MAX_DETAIL_QUEUE)for(const fixtureId of ids)if(!detailQueue.some(item=>item.fixtureId===fixtureId))detailQueue.push({fixtureId,remaining:[...DETAIL_FIELDS]});
      completed.push({target:{leagueId:target.leagueId,leagueName:target.leagueName,country:target.country,season:target.season},window:{from,to},fixtures:Number(ingested?.count||0),teams:Number(ingested?.teams||0),directory});
      cursor=(cursor+1)%targets.length;lastError=null;
    }catch(error){
      requests+=1;lastError={message:text(error?.message||error),leagueId:target.leagueId,season:target.season,at:new Date().toISOString()};cursor=(cursor+1)%targets.length;
      if(error?.rateLimited||/rate.?limit|quota|cooldown/i.test(lastError.message))break;
    }
  }
  const next={model:MODEL,cursor,totalTargets:targets.length,totalCycles:Number(state?.totalCycles||0)+1,totalRequests:Number(state?.totalRequests||0)+requests,lastRunAt:new Date(nowMs).toISOString(),window:{from,to,days:RECENT_DAYS},lastError,detailQueue};await writeJson(kv,STATE_KEY,next);
  return{ok:true,model:MODEL,requests,budget:maxRequests,targets:targets.length,completed,nextCursor:cursor,pendingDetail:detailQueue.length,lastError,policy:{currentSeasonRefresh:true,minorLeaguesEqualPriority:true,richPlayerMatchStats:true,livePriority:true}};
}

export async function getPrivateFootballDailyRefreshState(env={}){return readJson(store(env),STATE_KEY,{model:MODEL,available:true,cursor:0,totalTargets:0,totalCycles:0,totalRequests:0,lastRunAt:null});}

export{MODEL,STATE_KEY,DEFAULT_BUDGET,MAX_BUDGET,RECENT_DAYS,currentTargets,completedIds,budget};
export default{runPrivateFootballDailyRefresh,getPrivateFootballDailyRefreshState};
