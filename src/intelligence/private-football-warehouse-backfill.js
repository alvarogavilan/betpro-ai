import { requestApiFootballRows } from './api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { memoryStore } from '../services/memory-service.js';
import { ingestSeasonFixtures, PRIVATE_FOOTBALL_WAREHOUSE } from './private-football-warehouse.js';

const MODEL='private-football-warehouse-backfill-v1';
const STATE_KEY=`${PRIVATE_FOOTBALL_WAREHOUSE.PREFIX}backfill:state`;
const CATALOG_KEY=`${PRIVATE_FOOTBALL_WAREHOUSE.PREFIX}catalog:competitions`;
const DEFAULT_MAX_REQUESTS_PER_CYCLE=2;
const MAX_TARGETS=30000;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function num(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function bool(value){return text(value).toLowerCase()==='true';}
function apiKey(env={}){return text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);}
function maxRequests(env={}){const n=Math.floor(Number(env.BETPRO_PRIVATE_WAREHOUSE_BACKFILL_MAX_REQUESTS_PER_CYCLE||DEFAULT_MAX_REQUESTS_PER_CYCLE));return Math.max(1,Math.min(10,Number.isFinite(n)?n:DEFAULT_MAX_REQUESTS_PER_CYCLE));}
function enabled(env={}){return bool(env.BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED);}
async function readJson(store,key,fallback=null){if(!store?.get)return fallback;try{const raw=await store.get(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(store,key,value){if(!store?.put)return false;await store.put(key,JSON.stringify(value));return true;}
function coverageScore(coverage={}){
  const fixtures=object(coverage.fixtures);
  return [fixtures.events,fixtures.lineups,fixtures.statistics_fixtures,fixtures.statistics_players,coverage.standings,coverage.players,coverage.injuries,coverage.odds,coverage.predictions].filter(Boolean).length;
}
function compactCatalog(rows=[]){
  return list(rows).map(row=>{
    const league=object(row.league),country=object(row.country);
    const seasons=list(row.seasons).map(season=>({year:num(season.year),start:text(season.start)||null,end:text(season.end)||null,current:season.current===true,coverage:object(season.coverage),coverageScore:coverageScore(season.coverage)})).filter(season=>season.year!==null);
    return{id:num(league.id),name:text(league.name)||null,type:text(league.type)||null,country:text(country.name)||null,countryCode:text(country.code)||null,seasons};
  }).filter(item=>item.id!==null&&item.seasons.length);
}
function buildTargets(catalog=[]){
  const targets=[];
  for(const competition of list(catalog)){
    for(const season of list(competition.seasons)){
      targets.push({leagueId:competition.id,leagueName:competition.name,country:competition.country,season:season.year,current:season.current===true,coverage:season.coverage,coverageScore:Number(season.coverageScore||0)});
    }
  }
  targets.sort((a,b)=>Number(b.current)-Number(a.current)||Number(b.season)-Number(a.season)||Number(b.coverageScore)-Number(a.coverageScore)||Number(a.leagueId)-Number(b.leagueId));
  return targets.slice(0,MAX_TARGETS);
}
function initialState(targets=[],nowMs=Date.now()){return{model:MODEL,private:true,version:1,cursor:0,targets,totalTargets:targets.length,completedTargets:0,failedTargets:0,requestsExecuted:0,lastRunAt:null,createdAt:new Date(nowMs).toISOString(),lastError:null};}
async function apiRows(env,path,params={},options={}){
  const key=apiKey(env);if(!key){const error=new Error('API_FOOTBALL_KEY_REQUIRED');error.configuration=true;throw error;}
  const url=new URL(path,resolveApiFootballBaseUrl(env));
  for(const [name,value] of Object.entries(params))if(value!==null&&value!==undefined&&text(value)!=='')url.searchParams.set(name,text(value));
  return (options.requestRows||requestApiFootballRows)({url:url.toString(),headers:{accept:'application/json','x-apisports-key':key},fetchImpl:options.fetchImpl||fetch,store:memoryStore(env)});
}
async function ensureCatalog(env,store,state,options,nowMs){
  const existing=await readJson(store,CATALOG_KEY,null);
  if(existing?.competitions?.length&&state?.targets?.length)return{state,catalog:existing,requests:0};
  const rows=await apiRows(env,'/leagues',{},options),competitions=compactCatalog(rows),targets=buildTargets(competitions);
  const catalog={model:MODEL,private:true,source:'api-football',fetchedAt:new Date(nowMs).toISOString(),competitions,count:competitions.length,targetCount:targets.length};
  await writeJson(store,CATALOG_KEY,catalog);
  const next=initialState(targets,nowMs);await writeJson(store,STATE_KEY,next);
  return{state:next,catalog,requests:1};
}

export async function runPrivateWarehouseBackfillStep(env={},options={}){
  if(!enabled(env))return{ok:true,skipped:true,reason:'PRIVATE_WAREHOUSE_BACKFILL_DISABLED',requests:0};
  const store=memoryStore(env);if(!store?.get||!store?.put)return{ok:false,skipped:true,reason:'WAREHOUSE_KV_MISSING',requests:0};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),budget=maxRequests(env);
  let state=await readJson(store,STATE_KEY,null),requests=0;
  try{
    const ensured=await ensureCatalog(env,store,state,options,nowMs);state=ensured.state;requests+=ensured.requests;
    const completed=[];
    while(requests<budget&&state.cursor<state.targets.length){
      const target=state.targets[state.cursor];
      try{
        const rows=await apiRows(env,'/fixtures',{league:target.leagueId,season:target.season},options);requests+=1;
        const ingested=await ingestSeasonFixtures(env,rows,{leagueId:target.leagueId,season:target.season,source:'api-football-world-backfill-v1'});
        completed.push({...target,fixtures:Number(ingested.count||0),teams:Number(ingested.teams||0)});
        state.cursor+=1;state.completedTargets+=1;state.lastError=null;
      }catch(error){
        state.cursor+=1;state.failedTargets+=1;state.lastError={message:text(error?.message||error),target,at:new Date(nowMs).toISOString()};
        if(error?.rateLimited||/rate.?limit|quota|cooldown/i.test(text(error?.message)))break;
      }
    }
    state.requestsExecuted=Number(state.requestsExecuted||0)+requests;state.lastRunAt=new Date(nowMs).toISOString();state.remainingTargets=Math.max(0,state.targets.length-state.cursor);
    await writeJson(store,STATE_KEY,state);
    return{ok:true,model:MODEL,private:true,requests,budget,completed,progress:{completedTargets:state.completedTargets,failedTargets:state.failedTargets,totalTargets:state.totalTargets,remainingTargets:state.remainingTargets,cursor:state.cursor},lastError:state.lastError};
  }catch(error){
    if(state){state.lastRunAt=new Date(nowMs).toISOString();state.lastError={message:text(error?.message||error),at:new Date(nowMs).toISOString()};await writeJson(store,STATE_KEY,state);}
    return{ok:false,model:MODEL,private:true,requests,error:text(error?.message||error),rateLimited:error?.rateLimited===true};
  }
}

export async function getPrivateWarehouseBackfillState(env={}){const store=memoryStore(env);if(!store)return{model:MODEL,available:false};return readJson(store,STATE_KEY,{model:MODEL,available:true,private:true,cursor:0,totalTargets:0,completedTargets:0,failedTargets:0});}
export{MODEL,STATE_KEY,CATALOG_KEY,DEFAULT_MAX_REQUESTS_PER_CYCLE,MAX_TARGETS,enabled,maxRequests,compactCatalog,buildTargets};
export default{runPrivateWarehouseBackfillStep,getPrivateWarehouseBackfillState};
