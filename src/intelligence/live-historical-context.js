import { memoryStore } from '../services/memory-service.js';
import { getMatchHistoricalProfile } from './football-library.js';
import { readInternalMatchContext } from './private-football-warehouse.js';
import { getLeagueFirstHalfAggregateContext } from './league-first-half-aggregate-context.js';

const MODEL='live-historical-context-v5';
const CACHE_PREFIX='library:v5:live-context:';
const CACHE_TTL_SECONDS=6*60*60;
// The private warehouse keeps up to 2,500 fixtures per team. LIVE analysis always consumes that
// whole verified archive; legacy callers asking for 20/100 fixtures cannot downsample the cache.
const MAX_FIXTURES=2500;
// 49 sits alongside the pre-existing 10/25/50/100/250/500/1000 windows -- a real, honestly-sampled
// window using the exact same windowSummaries() mechanism as every other size here (populated only
// once >=49 real outcomes exist; null/absent otherwise, never a fabricated 49-match rate). Added at
// the CEO's explicit request for a last-49-matches query; it is one more configurable size, never
// the default or the only window a caller can ask for.
const WINDOW_SIZES=Object.freeze([10,25,49,50,100,250,500,1000]);

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function num(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function rawTeamId(value){const input=text(value);return input.includes(':')?input.split(':').pop():input;}
function canonicalTeamId(value){const id=rawTeamId(value);return id?`api-football:team:${id}`:'';}
function pairKey(homeTeamId,awayTeamId,fixtureId=''){return`${rawTeamId(homeTeamId)}:${rawTeamId(awayTeamId)}:${rawTeamId(fixtureId)||'fixture-unknown'}`;}
function cacheKey(homeTeamId,awayTeamId,fixtureId=''){return`${CACHE_PREFIX}${encodeURIComponent(pairKey(homeTeamId,awayTeamId,fixtureId))}`;}
function fixtureTime(row={}){return Date.parse(row?.data?.date||row?.date||row?.observedAt||row?.source?.observedAt||'')||0;}
function newest(fixtures=[],limit=MAX_FIXTURES){return list(fixtures).slice().sort((a,b)=>fixtureTime(b)-fixtureTime(a)).slice(0,Math.max(1,Math.min(MAX_FIXTURES,Number(limit)||MAX_FIXTURES)));}
function score(row={}){const goals=row?.data?.goals||row?.goals||{};const home=num(goals.home??row?.data?.goalsHome),away=num(goals.away??row?.data?.goalsAway);return home===null||away===null?null:{home,away};}
function halfTimeScore(row={}){const half=object(row?.data?.score?.halftime||row?.score?.halftime);const home=num(half.home),away=num(half.away);return home===null||away===null?null:{home,away};}
function fixtureTeamIds(row={}){return{home:canonicalTeamId(row?.data?.homeTeamId||row?.homeTeamId),away:canonicalTeamId(row?.data?.awayTeamId||row?.awayTeamId)};}
function teamHistoryJoin(fixtures=[],teamId=''){const identity=canonicalTeamId(teamId),source=newest(fixtures),matched=source.filter(row=>{const ids=fixtureTeamIds(row);return ids.home===identity||ids.away===identity;});return{identity,sourceCount:source.length,matchedCount:matched.length,rejectedCount:source.length-matched.length,fixtures:matched};}
function outcomeFor(row={},teamId=''){const ids=fixtureTeamIds(row),result=score(row),target=canonicalTeamId(teamId)||text(teamId);if(!result||!target||(ids.home!==target&&ids.away!==target))return null;const isHome=ids.home===target,forGoals=isHome?result.home:result.away,againstGoals=isHome?result.away:result.home;return{isHome,forGoals,againstGoals,result:forGoals>againstGoals?'W':forGoals<againstGoals?'L':'D',scored:forGoals>0,conceded:againstGoals>0,cleanSheet:againstGoals===0,btts:forGoals>0&&againstGoals>0,totalGoals:forGoals+againstGoals};}
function firstHalfOutcomeFor(row={},teamId=''){const ids=fixtureTeamIds(row),result=halfTimeScore(row),target=canonicalTeamId(teamId)||text(teamId);if(!result||!target||(ids.home!==target&&ids.away!==target))return null;const isHome=ids.home===target,forGoals=isHome?result.home:result.away,againstGoals=isHome?result.away:result.home;return{isHome,forGoals,againstGoals,totalGoals:forGoals+againstGoals,scored:forGoals>0,conceded:againstGoals>0,btts:forGoals>0&&againstGoals>0,cleanSheet:againstGoals===0,leading:forGoals>againstGoals,trailing:forGoals<againstGoals,level:forGoals===againstGoals};}
function pct(value,total){return total>0?Math.round((value/total)*1000)/10:null;}
function teamMetrics(values=[]){const rows=list(values),matches=rows.length,wins=rows.filter(item=>item.result==='W').length,draws=rows.filter(item=>item.result==='D').length,losses=rows.filter(item=>item.result==='L').length,goalsFor=rows.reduce((sum,item)=>sum+item.forGoals,0),goalsAgainst=rows.reduce((sum,item)=>sum+item.againstGoals,0);return{matches,wins,draws,losses,winPct:pct(wins,matches),drawPct:pct(draws,matches),lossPct:pct(losses,matches),goalsFor,goalsAgainst,goalsForPerMatch:matches?Math.round((goalsFor/matches)*100)/100:null,goalsAgainstPerMatch:matches?Math.round((goalsAgainst/matches)*100)/100:null,scoredPct:pct(rows.filter(item=>item.scored).length,matches),concededPct:pct(rows.filter(item=>item.conceded).length,matches),cleanSheetPct:pct(rows.filter(item=>item.cleanSheet).length,matches),bttsPct:pct(rows.filter(item=>item.btts).length,matches),over05Pct:pct(rows.filter(item=>item.totalGoals>0.5).length,matches),over15Pct:pct(rows.filter(item=>item.totalGoals>1.5).length,matches),over25Pct:pct(rows.filter(item=>item.totalGoals>2.5).length,matches),over35Pct:pct(rows.filter(item=>item.totalGoals>3.5).length,matches)};}
function firstHalfMetrics(values=[]){const rows=list(values),matches=rows.length,goalsFor=rows.reduce((sum,item)=>sum+item.forGoals,0),goalsAgainst=rows.reduce((sum,item)=>sum+item.againstGoals,0);return{matches,goalsFor,goalsAgainst,scoredPct:pct(rows.filter(item=>item.scored).length,matches),concededPct:pct(rows.filter(item=>item.conceded).length,matches),cleanSheetPct:pct(rows.filter(item=>item.cleanSheet).length,matches),over05Pct:pct(rows.filter(item=>item.totalGoals>0.5).length,matches),over15Pct:pct(rows.filter(item=>item.totalGoals>1.5).length,matches),over25Pct:pct(rows.filter(item=>item.totalGoals>2.5).length,matches),bttsPct:pct(rows.filter(item=>item.btts).length,matches),leadingPct:pct(rows.filter(item=>item.leading).length,matches),trailingPct:pct(rows.filter(item=>item.trailing).length,matches),levelPct:pct(rows.filter(item=>item.level).length,matches),avgGoals:matches?Math.round((rows.reduce((sum,item)=>sum+item.totalGoals,0)/matches)*100)/100:null};}
function windowSummaries(outcomes=[],summarizer=teamMetrics){const rows=list(outcomes),windows={};for(const size of WINDOW_SIZES){if(rows.length>=size)windows[`last${size}`]=summarizer(rows.slice(0,size));}windows.full=summarizer(rows);return windows;}
function splitResults(values=[]){return teamMetrics(values);}
function summarizeTeam(fixtures=[],teamId=''){const rows=newest(fixtures),outcomes=rows.map(row=>outcomeFor(row,teamId)).filter(Boolean),metrics=teamMetrics(outcomes),home=outcomes.filter(item=>item.isHome),away=outcomes.filter(item=>!item.isHome);return{model:MODEL,...metrics,home:teamMetrics(home),away:teamMetrics(away),recent10:teamMetrics(outcomes.slice(0,10)),windows:windowSummaries(outcomes,teamMetrics),scoredFixtures:outcomes.filter(item=>item.scored).length,totalFixtures:rows.length,sampleSize:outcomes.length};}
function summarizeFirstHalf(fixtures=[],teamId=''){const rows=newest(fixtures),outcomes=rows.map(row=>firstHalfOutcomeFor(row,teamId)).filter(Boolean),home=outcomes.filter(item=>item.isHome),away=outcomes.filter(item=>!item.isHome);return{model:MODEL,...firstHalfMetrics(outcomes),home:firstHalfMetrics(home),away:firstHalfMetrics(away),recent10:firstHalfMetrics(outcomes.slice(0,10)),windows:windowSummaries(outcomes,firstHalfMetrics),sampleSize:outcomes.length,totalFixtures:rows.length};}
function summarizeHeadToHead(fixtures=[],homeTeamId='',awayTeamId=''){const rows=newest(fixtures),home=summarizeTeam(rows,homeTeamId),away=summarizeTeam(rows,awayTeamId),firstHalfHome=summarizeFirstHalf(rows,homeTeamId),firstHalfAway=summarizeFirstHalf(rows,awayTeamId);return{model:MODEL,matches:Math.max(home.matches,away.matches),homeTeam:home,awayTeam:away,firstHalf:{homeTeam:firstHalfHome,awayTeam:firstHalfAway},sampleSize:rows.length};}
async function readCache(store,key,nowMs){if(!store?.get)return null;try{const raw=await store.get(key);if(!raw)return null;const parsed=JSON.parse(raw),ageMs=nowMs-Date.parse(parsed.generatedAt||'');return Number.isFinite(ageMs)&&ageMs>=0&&ageMs<=CACHE_TTL_SECONDS*1000?parsed:null;}catch{return null;}}
async function writeCache(store,key,value){if(store?.put)await store.put(key,JSON.stringify(value),{expirationTtl:CACHE_TTL_SECONDS});}
// League-level base rate is an independent, weaker signal from an independent real source
// (the league+season fixtures partition, not this team pair's own history) -- a lookup failure or
// a genuinely thin/unindexed league+season must never break the team/H2H context this function
// exists to build. Guarded and always resolves to a plain object, honest about why it is absent.
async function loadLeagueSummary(loader,env,rawLeagueId,season){
  const leagueId=text(rawLeagueId),seasonKey=text(season);
  if(!leagueId||!seasonKey)return{model:'league-first-half-aggregate-context-v1',available:false,reason:'LEAGUE_ID_OR_SEASON_MISSING'};
  try{return await loader(env,leagueId,seasonKey);}
  catch{return{model:'league-first-half-aggregate-context-v1',available:false,reason:'LEAGUE_AGGREGATE_CONTEXT_FAILED'};}
}
function internalHistoricalBase(internal={},homeTeamId='',awayTeamId='',limit=MAX_FIXTURES){const home=teamHistoryJoin(internal?.home?.history?.items,homeTeamId),away=teamHistoryJoin(internal?.away?.history?.items,awayTeamId),homeFixtures=newest(home.fixtures,limit),awayFixtures=newest(away.fixtures,limit);if(!homeFixtures.length||!awayFixtures.length)return null;const awayIds=new Set(awayFixtures.map(item=>text(item?.canonicalId)).filter(Boolean)),headToHead=homeFixtures.filter(item=>awayIds.has(text(item?.canonicalId))),identityJoin={strategy:'API_FOOTBALL_CANONICAL_TEAM_IDS',exact:true,homeTeamId:home.identity,awayTeamId:away.identity,homeSourceRows:home.sourceCount,awaySourceRows:away.sourceCount,homeMatchedRows:home.matchedCount,awayMatchedRows:away.matchedCount,rejectedRows:home.rejectedCount+away.rejectedCount};return{model:MODEL,available:true,homeTeamId:home.identity,awayTeamId:away.identity,homeFixtures,awayFixtures,headToHead,currentFixture:internal?.fixture||null,homeRoster:internal?.home?.roster||null,awayRoster:internal?.away?.roster||null,homeNews:internal?.home?.news||null,awayNews:internal?.away?.news||null,coverage:internal.coverage||null,identityJoin,blockers:[],privateWarehouse:true};}
function localMissBase(homeTeamId='',awayTeamId=''){return{model:MODEL,available:false,homeTeamId,awayTeamId,homeFixtures:[],awayFixtures:[],headToHead:[],blockers:['LIVE_HISTORICAL_CONTEXT_LOCAL_MISS'],privateWarehouse:true,targetedFallback:{attempted:false,requests:0,reason:'LIVE_HOT_PATH_PROVIDER_FALLBACK_DISABLED'}};}

export async function getLiveHistoricalContext(env={},input={},options={}){
  const homeTeamId=canonicalTeamId(input.homeTeamId),awayTeamId=canonicalTeamId(input.awayTeamId),fixtureId=text(input.fixtureId),nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  if(!homeTeamId||!awayTeamId)return{model:MODEL,available:false,blockers:['LIVE_TEAM_IDS_REQUIRED'],homeFixtures:[],awayFixtures:[],headToHead:[]};
  if(homeTeamId===awayTeamId)return{model:MODEL,available:false,blockers:['LIVE_DISTINCT_TEAM_IDS_REQUIRED'],homeTeamId,awayTeamId,homeFixtures:[],awayFixtures:[],headToHead:[]};
  const store=memoryStore(env),key=cacheKey(homeTeamId,awayTeamId,fixtureId),cached=await readCache(store,key,nowMs);if(cached)return{...cached,cacheHit:true};
  const requestedLimit=Number(input.limit),limit=MAX_FIXTURES,internalReader=typeof options.internalContextReader==='function'?options.internalContextReader:readInternalMatchContext,profileLoader=typeof options.profileLoader==='function'?options.profileLoader:getMatchHistoricalProfile;
  const internal=await internalReader(env,{homeTeamId,awayTeamId,fixtureId,season:input.season});
  let base=internalHistoricalBase(internal,homeTeamId,awayTeamId,limit),source='betpro-private-football-warehouse',hotPathProviderCalls=0;
  if(!base&&options.allowProviderFallback!==true){base=localMissBase(homeTeamId,awayTeamId);source='betpro-private-football-warehouse-local-only';}
  else if(!base){base=await profileLoader(env,{homeTeamId,awayTeamId,limit,fetchImpl:options.fetchImpl,nowMs});source='betpro-local-football-library';hotPathProviderCalls=base?.targetedFallback?.requests||0;}
  const homeFixtures=newest(base?.homeFixtures,limit),awayFixtures=newest(base?.awayFixtures,limit),headToHead=newest(base?.headToHead,limit);
  const leagueLoader=typeof options.leagueAggregateLoader==='function'?options.leagueAggregateLoader:getLeagueFirstHalfAggregateContext;
  const league=await loadLeagueSummary(leagueLoader,env,input.leagueId||input.competitionId,input.season);
  const result={...base,homeFixtures,awayFixtures,headToHead,currentFixture:base?.currentFixture||internal?.fixture||null,homeRoster:base?.homeRoster||internal?.home?.roster||null,awayRoster:base?.awayRoster||internal?.away?.roster||null,homeNews:base?.homeNews||internal?.home?.news||null,awayNews:base?.awayNews||internal?.away?.news||null,model:MODEL,generatedAt:new Date(nowMs).toISOString(),cacheHit:false,summaries:{home:summarizeTeam(homeFixtures,homeTeamId),away:summarizeTeam(awayFixtures,awayTeamId),firstHalf:{home:summarizeFirstHalf(homeFixtures,homeTeamId),away:summarizeFirstHalf(awayFixtures,awayTeamId)},headToHead:summarizeHeadToHead(headToHead,homeTeamId,awayTeamId),league},warehouse:{source,private:true,identityJoin:base?.identityJoin||{strategy:'API_FOOTBALL_CANONICAL_TEAM_IDS',exact:false,homeTeamId,awayTeamId},hotPathProviderCalls,providerFallbackAllowed:options.allowProviderFallback===true,cacheTtlSeconds:CACHE_TTL_SECONDS,maxFixturesPerTeam:MAX_FIXTURES,legacyRequestedLimit:Number.isFinite(requestedLimit)?requestedLimit:null,legacyLimitIgnored:Number.isFinite(requestedLimit)&&requestedLimit<MAX_FIXTURES,windowSizes:[...WINDOW_SIZES],analysisPolicy:'FULL_VERIFIED_ARCHIVE_PLUS_MULTI_WINDOW'}};
  if(result.available===true&&list(result.blockers).length===0)await writeCache(store,key,result);return result;
}

export{MODEL,CACHE_PREFIX,CACHE_TTL_SECONDS,MAX_FIXTURES,WINDOW_SIZES,rawTeamId,canonicalTeamId,cacheKey,score,halfTimeScore,fixtureTeamIds,teamHistoryJoin,outcomeFor,firstHalfOutcomeFor,teamMetrics,firstHalfMetrics,windowSummaries,splitResults,summarizeTeam,summarizeFirstHalf,summarizeHeadToHead,internalHistoricalBase,localMissBase,loadLeagueSummary};
export default{getLiveHistoricalContext};