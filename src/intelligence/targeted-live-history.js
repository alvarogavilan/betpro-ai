const API_BASE='https://v3.football.api-sports.io';
const CACHE_PREFIX='live:targeted-history:v1:';
const BUDGET_PREFIX='live:targeted-history:budget:v1:';
const READY_CACHE_TTL_SECONDS=60*60*24*7;
const INCOMPLETE_CACHE_TTL_SECONDS=60*60*6;
const REQUEST_BUCKET_MS=15*60*1000;
const MAX_REQUESTS_PER_BUCKET=2;
const MAX_FIXTURES=99;
const COMPLETED_STATUSES=new Set(['FT','AET','PEN']);

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function rawTeamId(value){const input=text(value);return input.includes(':')?input.split(':').pop():input;}
function canonicalTeamId(value){const id=rawTeamId(value);return id?`api-football:team:${id}`:'';}
function seasonOf(row={}){const value=Number(row?.league?.season);return Number.isFinite(value)?String(value):'';}
function completed(row={}){return COMPLETED_STATUSES.has(text(row?.fixture?.status?.short).toUpperCase());}
function compactFixture(row={},teamId=''){
  const fixture=object(row.fixture),league=object(row.league),teams=object(row.teams),home=object(teams.home),away=object(teams.away);
  const homeTeamId=canonicalTeamId(home.id),awayTeamId=canonicalTeamId(away.id);
  return{
    type:'fixture',provider:'api-football',
    canonicalId:`api-football:fixture:${text(fixture.id)}`,
    externalId:text(fixture.id),
    season:seasonOf(row),
    competitionId:`api-football:league:${text(league.id)}`,
    name:`${text(home.name)} vs ${text(away.name)}`,
    observedAt:text(fixture.date),
    data:{season:seasonOf(row),teamId:canonicalTeamId(teamId),teamIds:[homeTeamId,awayTeamId],homeTeamId,awayTeamId,status:text(fixture.status?.short),homeTeam:text(home.name),awayTeam:text(away.name)}
  };
}
function seasons(fixtures=[]){return[...new Set(list(fixtures).map(item=>text(item?.season||item?.data?.season)).filter(Boolean))].sort();}
function apiKey(env={}){return text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);}
function store(env={}){return env.LIVE_KV||env.BETPRO_MEMORY||null;}
function cacheKey(teamId){return`${CACHE_PREFIX}${encodeURIComponent(rawTeamId(teamId))}`;}
function requestBucket(nowMs=Date.now()){return Math.floor(nowMs/REQUEST_BUCKET_MS);}
function requestBudgetKey(nowMs=Date.now()){return`${BUDGET_PREFIX}${requestBucket(nowMs)}`;}
function cacheTtlSeconds(value={}){return value?.ready===true?READY_CACHE_TTL_SECONDS:INCOMPLETE_CACHE_TTL_SECONDS;}
function freshCached(value={},nowMs=Date.now()){
  const fetchedAtMs=Date.parse(value?.fetchedAt||'');
  const ageMs=nowMs-fetchedAtMs;
  return Number.isFinite(ageMs)&&ageMs>=0&&ageMs<=cacheTtlSeconds(value)*1000;
}
async function readCache(env,teamId){
  const kv=store(env);if(!kv?.get)return null;
  try{const raw=await kv.get(cacheKey(teamId));return raw?JSON.parse(raw):null;}catch{return null;}
}
async function writeCache(env,teamId,value){const kv=store(env);if(kv?.put)await kv.put(cacheKey(teamId),JSON.stringify(value),{expirationTtl:cacheTtlSeconds(value)});}
async function claimTargetedHistoryRequest(env={},nowMs=Date.now()){
  const kv=store(env);if(!kv?.get||!kv?.put)return{allowed:true,persisted:false,used:0,remaining:MAX_REQUESTS_PER_BUCKET};
  const key=requestBudgetKey(nowMs),raw=await kv.get(key),used=Math.max(0,Math.floor(Number(raw)||0));
  if(used>=MAX_REQUESTS_PER_BUCKET){const error=new Error('targeted_history_request_budget_exhausted');error.budgetExhausted=true;throw error;}
  const next=used+1;await kv.put(key,String(next),{expirationTtl:Math.ceil(REQUEST_BUCKET_MS/1000)*2});
  return{allowed:true,persisted:true,used:next,remaining:Math.max(0,MAX_REQUESTS_PER_BUCKET-next)};
}
function providerError(payload={},status=0){
  const errors=payload?.errors;
  const detail=typeof errors==='string'?errors:errors&&typeof errors==='object'?Object.values(errors).flat().map(text).filter(Boolean).join(' | '):text(payload?.message||payload?.error);
  const message=detail||`http_${status||'unknown'}`;
  const error=new Error(`api_football_history_${message}`);
  error.rateLimited=Number(status)===429||/too many requests|rate.?limit|requests per minute/i.test(message);
  return error;
}
async function fetchTeamHistory(env={},teamId,{fetchImpl=fetch,nowMs=Date.now()}={}){
  const id=rawTeamId(teamId),cached=await readCache(env,id);
  if(cached&&freshCached(cached,nowMs))return{...cached,cacheHit:true};
  const key=apiKey(env);
  if(!key||!id)return{ready:false,teamId:id,fixtures:[],seasons:[],blockers:[!key?'API_FOOTBALL_KEY_REQUIRED':'TEAM_ID_REQUIRED'],cacheHit:false};
  const budget=await claimTargetedHistoryRequest(env,nowMs);
  const url=new URL('/fixtures',API_BASE);url.searchParams.set('team',id);url.searchParams.set('last',String(MAX_FIXTURES));url.searchParams.set('status','FT-AET-PEN');
  const response=await fetchImpl(url.toString(),{headers:{accept:'application/json','x-apisports-key':key}});
  let payload={};try{payload=await response.json();}catch{}
  if(!response?.ok||(payload?.errors&&Object.keys(payload.errors).length))throw providerError(payload,response?.status);
  const fixtures=list(payload?.response).filter(completed).map(row=>compactFixture(row,id)).filter(item=>item.externalId&&item.season&&item.observedAt);
  const availableSeasons=seasons(fixtures),ready=fixtures.length>0&&availableSeasons.length>=2;
  const result={ready,teamId:id,fixtures,seasons:availableSeasons,fetchedAt:new Date(nowMs).toISOString(),source:'api-football-targeted-history-v1',blockers:ready?[]:['HISTORICAL_BASELINE_INCOMPLETE'],cacheHit:false,budget};
  await writeCache(env,id,result);return result;
}
function profile(teamName,teamId,result={}){return{name:text(teamName),teamId:rawTeamId(teamId),matches:list(result.fixtures).length,sampleSize:list(result.fixtures).length,seasons:list(result.seasons),fixtures:list(result.fixtures),source:'api-football-targeted-history-v1',baselineReady:true,minimumSeasons:2,fetchedAt:result.fetchedAt,cacheHit:result.cacheHit===true};}
function failureCode(error,side){if(error?.rateLimited)return'API_FOOTBALL_RATE_LIMITED';if(error?.budgetExhausted)return'TARGETED_HISTORY_REQUEST_BUDGET_EXHAUSTED';return`${side}_HISTORICAL_FETCH_FAILED`;}
async function loadTargetedLiveHistoricalProfiles(env={},event={},options={}){
  const homeTeamId=rawTeamId(event.homeTeamId),awayTeamId=rawTeamId(event.awayTeamId);
  if(!homeTeamId||!awayTeamId)return{ready:false,profiles:[],blockers:['LIVE_TEAM_IDS_REQUIRED'],requests:0};
  let home,away,requests=0;
  try{home=await fetchTeamHistory(env,homeTeamId,options);if(!home.cacheHit)requests+=1;}catch(error){return{ready:false,profiles:[],blockers:[failureCode(error,'HOME')],error:text(error?.message||error),requests:error?.budgetExhausted?0:1};}
  try{away=await fetchTeamHistory(env,awayTeamId,options);if(!away.cacheHit)requests+=1;}catch(error){return{ready:false,profiles:[],blockers:[failureCode(error,'AWAY')],error:text(error?.message||error),requests:requests+(error?.budgetExhausted?0:1)};}
  const blockers=[...new Set([...list(home.blockers).map(value=>`HOME_${value}`),...list(away.blockers).map(value=>`AWAY_${value}`)])];
  if(home.ready!==true||away.ready!==true)return{ready:false,profiles:[],blockers,requests,home,away};
  return{ready:true,profiles:[profile(event.homeTeam,homeTeamId,home),profile(event.awayTeam,awayTeamId,away)],blockers:[],requests,home,away};
}

export{API_BASE,CACHE_PREFIX,BUDGET_PREFIX,READY_CACHE_TTL_SECONDS,INCOMPLETE_CACHE_TTL_SECONDS,REQUEST_BUCKET_MS,MAX_REQUESTS_PER_BUCKET,MAX_FIXTURES,rawTeamId,canonicalTeamId,seasonOf,completed,compactFixture,seasons,requestBucket,requestBudgetKey,cacheTtlSeconds,freshCached,claimTargetedHistoryRequest,fetchTeamHistory,loadTargetedLiveHistoricalProfiles};
export default{fetchTeamHistory,loadTargetedLiveHistoricalProfiles};