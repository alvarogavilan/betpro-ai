import { memoryStore } from '../services/memory-service.js';
import { getMatchHistoricalProfile } from './football-library.js';
import { readInternalMatchContext } from './private-football-warehouse.js';

const MODEL='live-historical-context-v2';
const CACHE_PREFIX='library:v2:live-context:';
const CACHE_TTL_SECONDS=6*60*60;
const MAX_FIXTURES=100;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function num(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function rawTeamId(value){const input=text(value);return input.includes(':')?input.split(':').pop():input;}
function canonicalTeamId(value){const id=rawTeamId(value);return id?`api-football:team:${id}`:'';}
function pairKey(homeTeamId,awayTeamId){return`${rawTeamId(homeTeamId)}:${rawTeamId(awayTeamId)}`;}
function cacheKey(homeTeamId,awayTeamId){return`${CACHE_PREFIX}${encodeURIComponent(pairKey(homeTeamId,awayTeamId))}`;}
function fixtureTime(row={}){return Date.parse(row?.data?.date||row?.date||row?.observedAt||row?.source?.observedAt||'')||0;}
function score(row={}){
  const goals=row?.data?.goals||row?.goals||{};
  const home=num(goals.home??row?.data?.goalsHome),away=num(goals.away??row?.data?.goalsAway);
  return home===null||away===null?null:{home,away};
}
function fixtureTeamIds(row={}){return{home:text(row?.data?.homeTeamId||row?.homeTeamId),away:text(row?.data?.awayTeamId||row?.awayTeamId)};}
function outcomeFor(row={},teamId=''){
  const ids=fixtureTeamIds(row),result=score(row),target=canonicalTeamId(teamId)||text(teamId);
  if(!result||!target||(ids.home!==target&&ids.away!==target))return null;
  const isHome=ids.home===target,forGoals=isHome?result.home:result.away,againstGoals=isHome?result.away:result.home;
  return{isHome,forGoals,againstGoals,result:forGoals>againstGoals?'W':forGoals<againstGoals?'L':'D',cleanSheet:againstGoals===0,btts:forGoals>0&&againstGoals>0,totalGoals:forGoals+againstGoals};
}
function pct(value,total){return total>0?Math.round((value/total)*1000)/10:null;}
function summarizeTeam(fixtures=[],teamId=''){
  const rows=list(fixtures).slice().sort((a,b)=>fixtureTime(b)-fixtureTime(a)).slice(0,MAX_FIXTURES);
  const outcomes=rows.map(row=>outcomeFor(row,teamId)).filter(Boolean);
  const completed=outcomes.length,wins=outcomes.filter(item=>item.result==='W').length,draws=outcomes.filter(item=>item.result==='D').length,losses=outcomes.filter(item=>item.result==='L').length;
  const goalsFor=outcomes.reduce((sum,item)=>sum+item.forGoals,0),goalsAgainst=outcomes.reduce((sum,item)=>sum+item.againstGoals,0);
  const home=outcomes.filter(item=>item.isHome),away=outcomes.filter(item=>!item.isHome),recent=outcomes.slice(0,10);
  const summarizeSplit=values=>({matches:values.length,wins:values.filter(item=>item.result==='W').length,draws:values.filter(item=>item.result==='D').length,losses:values.filter(item=>item.result==='L').length,goalsFor:values.reduce((sum,item)=>sum+item.forGoals,0),goalsAgainst:values.reduce((sum,item)=>sum+item.againstGoals,0)});
  return{model:MODEL,matches:completed,wins,draws,losses,winPct:pct(wins,completed),drawPct:pct(draws,completed),lossPct:pct(losses,completed),goalsFor,goalsAgainst,goalsForPerMatch:completed?Math.round((goalsFor/completed)*100)/100:null,goalsAgainstPerMatch:completed?Math.round((goalsAgainst/completed)*100)/100:null,cleanSheetPct:pct(outcomes.filter(item=>item.cleanSheet).length,completed),bttsPct:pct(outcomes.filter(item=>item.btts).length,completed),over15Pct:pct(outcomes.filter(item=>item.totalGoals>1.5).length,completed),over25Pct:pct(outcomes.filter(item=>item.totalGoals>2.5).length,completed),home:summarizeSplit(home),away:summarizeSplit(away),recent10:summarizeSplit(recent),scoredFixtures:completed,totalFixtures:rows.length};
}
function summarizeHeadToHead(fixtures=[],homeTeamId='',awayTeamId=''){
  const rows=list(fixtures).slice().sort((a,b)=>fixtureTime(b)-fixtureTime(a)).slice(0,30),home=summarizeTeam(rows,homeTeamId),away=summarizeTeam(rows,awayTeamId);
  return{model:MODEL,matches:Math.max(home.matches,away.matches),homeTeam:home,awayTeam:away};
}
async function readCache(store,key,nowMs){
  if(!store?.get)return null;
  try{const raw=await store.get(key);if(!raw)return null;const parsed=JSON.parse(raw),ageMs=nowMs-Date.parse(parsed.generatedAt||'');return Number.isFinite(ageMs)&&ageMs>=0&&ageMs<=CACHE_TTL_SECONDS*1000?parsed:null;}catch{return null;}
}
async function writeCache(store,key,value){if(store?.put)await store.put(key,JSON.stringify(value),{expirationTtl:CACHE_TTL_SECONDS});}
function internalHistoricalBase(internal={},homeTeamId='',awayTeamId='',limit=MAX_FIXTURES){
  const homeFixtures=list(internal?.home?.history?.items).slice(0,limit),awayFixtures=list(internal?.away?.history?.items).slice(0,limit);
  if(!homeFixtures.length||!awayFixtures.length)return null;
  const awayIds=new Set(awayFixtures.map(item=>text(item?.canonicalId)).filter(Boolean));
  const headToHead=homeFixtures.filter(item=>awayIds.has(text(item?.canonicalId)));
  return{model:MODEL,available:true,homeTeamId,awayTeamId,homeFixtures,awayFixtures,headToHead,coverage:internal.coverage||null,blockers:[],privateWarehouse:true};
}
function localMissBase(homeTeamId='',awayTeamId=''){
  return{model:MODEL,available:false,homeTeamId,awayTeamId,homeFixtures:[],awayFixtures:[],headToHead:[],blockers:['LIVE_HISTORICAL_CONTEXT_LOCAL_MISS'],privateWarehouse:true,targetedFallback:{attempted:false,requests:0,reason:'LIVE_HOT_PATH_PROVIDER_FALLBACK_DISABLED'}};
}

export async function getLiveHistoricalContext(env={},input={},options={}){
  const homeTeamId=text(input.homeTeamId),awayTeamId=text(input.awayTeamId),nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  if(!homeTeamId||!awayTeamId)return{model:MODEL,available:false,blockers:['LIVE_TEAM_IDS_REQUIRED'],homeFixtures:[],awayFixtures:[],headToHead:[]};
  const store=memoryStore(env),key=cacheKey(homeTeamId,awayTeamId),cached=await readCache(store,key,nowMs);
  if(cached)return{...cached,cacheHit:true};
  const limit=Math.min(MAX_FIXTURES,Number(input.limit||MAX_FIXTURES));
  const internalReader=typeof options.internalContextReader==='function'?options.internalContextReader:readInternalMatchContext;
  const profileLoader=typeof options.profileLoader==='function'?options.profileLoader:getMatchHistoricalProfile;
  const internal=await internalReader(env,{homeTeamId,awayTeamId,fixtureId:input.fixtureId,season:input.season});
  let base=internalHistoricalBase(internal,homeTeamId,awayTeamId,limit),source='betpro-private-football-warehouse',hotPathProviderCalls=0;
  if(!base&&options.allowProviderFallback===false){
    base=localMissBase(homeTeamId,awayTeamId);
    source='betpro-private-football-warehouse-local-only';
  }else if(!base){
    base=await profileLoader(env,{homeTeamId,awayTeamId,limit,fetchImpl:options.fetchImpl,nowMs});
    source='betpro-local-football-library';hotPathProviderCalls=base?.targetedFallback?.requests||0;
  }
  const homeFixtures=list(base?.homeFixtures),awayFixtures=list(base?.awayFixtures),headToHead=list(base?.headToHead);
  const result={...base,model:MODEL,generatedAt:new Date(nowMs).toISOString(),cacheHit:false,summaries:{home:summarizeTeam(homeFixtures,homeTeamId),away:summarizeTeam(awayFixtures,awayTeamId),headToHead:summarizeHeadToHead(headToHead,homeTeamId,awayTeamId)},warehouse:{source,private:true,hotPathProviderCalls,providerFallbackAllowed:options.allowProviderFallback!==false,cacheTtlSeconds:CACHE_TTL_SECONDS,maxFixturesPerTeam:MAX_FIXTURES}};
  if(result.available===true&&list(result.blockers).length===0)await writeCache(store,key,result);
  return result;
}

export{MODEL,CACHE_PREFIX,CACHE_TTL_SECONDS,MAX_FIXTURES,cacheKey,score,outcomeFor,summarizeTeam,summarizeHeadToHead,internalHistoricalBase,localMissBase};
export default{getLiveHistoricalContext};