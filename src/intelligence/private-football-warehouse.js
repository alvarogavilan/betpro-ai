import { memoryStore } from '../services/memory-service.js';

const MODEL='private-football-warehouse-v1';
const PREFIX='private-football-warehouse:v1:';
const TEAM_HISTORY_LIMIT=2500;
const TEAM_TRANSFER_LIMIT=5000;
const TEAM_NEWS_LIMIT=1000;
const FIXTURE_EVENT_LIMIT=500;
const FIXTURE_PLAYER_LIMIT=1000;
const TEAM_DIRECTORY_LIMIT=5000;
const TEAM_DIRECTORY_KEY_SUFFIX='team-directory';

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function numeric(value){const n=Number(value);return Number.isFinite(n)?n:null;}
function iso(value){const ms=Date.parse(text(value));return Number.isFinite(ms)?new Date(ms).toISOString():null;}
function id(value){return text(value);}
function canonical(prefix,value){const valueId=id(value);if(!valueId)return'';return valueId.startsWith(`api-football:${prefix}:`)?valueId:`api-football:${prefix}:${valueId}`;}
function teamId(value){return canonical('team',value);}
function playerId(value){return canonical('player',value);}
function fixtureId(value){return canonical('fixture',value);}
function competitionId(value){return canonical('league',value);}
function venueId(value){return canonical('venue',value);}
function key(...parts){return`${PREFIX}${parts.map(part=>encodeURIComponent(text(part))).join(':')}`;}
function unique(items=[],identity=(item)=>text(item?.id||item?.canonicalId||JSON.stringify(item)),limit=5000){
  const seen=new Set(),output=[];
  for(const item of list(items)){
    const identityValue=identity(item);
    if(!identityValue||seen.has(identityValue))continue;
    seen.add(identityValue);output.push(item);
    if(output.length>=limit)break;
  }
  return output;
}
async function readJson(store,keyValue,fallback=null){if(!store?.get)return fallback;try{const raw=await store.get(keyValue);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(store,keyValue,value){if(!store?.put)return false;await store.put(keyValue,JSON.stringify(value));return true;}
async function mergeCollection(store,keyValue,incoming,{identity,limit=5000,meta={}}={}){
  const existing=await readJson(store,keyValue,{model:MODEL,items:[]});
  const items=unique([...list(incoming),...list(existing?.items)],identity,limit);
  const value={...object(existing),...meta,model:MODEL,items,count:items.length,updatedAt:new Date().toISOString()};
  await writeJson(store,keyValue,value);return value;
}
async function markCoverage(store,patch={}){
  const coverageKey=key('coverage'),current=await readJson(store,coverageKey,{model:MODEL,private:true,counts:{},datasets:{},updatedAt:null});
  const dataset=text(patch.dataset),count=Math.max(0,Number(patch.count)||0);
  if(dataset){
    current.datasets[dataset]={...(current.datasets[dataset]||{}),...object(patch),dataset,lastUpdatedAt:new Date().toISOString()};
    current.counts[dataset]=Math.max(Number(current.counts[dataset]||0),count);
  }
  current.private=true;current.updatedAt=new Date().toISOString();
  await writeJson(store,coverageKey,current);return current;
}
// Real, incrementally-maintained index of every team this warehouse has ever ingested real
// history for -- no such directory existed before this (calibration/backtest callers previously
// had to be handed team ids manually, one at a time). Updated from the two real ingestion paths
// that establish "this team has real fixtures" (archiveTargetedTeamHistory,
// ingestSeasonFixtures); never fabricates a team that wasn't actually ingested.
async function markTeamDirectory(store,teams=[]){
  if(!teams.length)return null;
  const directoryKey=key(TEAM_DIRECTORY_KEY_SUFFIX),current=await readJson(store,directoryKey,{model:MODEL,items:[],updatedAt:null});
  const byId=new Map(list(current.items).map(item=>[item.teamId,item])),nowIso=new Date().toISOString();
  for(const team of teams){
    if(!team.teamId)continue;
    const existing=byId.get(team.teamId),occurrences=Math.max(1,Number(team.occurrences)||1);
    byId.set(team.teamId,{teamId:team.teamId,teamName:team.teamName||existing?.teamName||null,lastSeenAt:nowIso,firstSeenAt:existing?.firstSeenAt||nowIso,fixturesSeen:(existing?.fixturesSeen||0)+occurrences});
  }
  const items=[...byId.values()].sort((a,b)=>(Date.parse(b.lastSeenAt)||0)-(Date.parse(a.lastSeenAt)||0)).slice(0,TEAM_DIRECTORY_LIMIT);
  const value={model:MODEL,private:true,items,count:items.length,updatedAt:nowIso};
  await writeJson(store,directoryKey,value);return value;
}
export async function readTeamDirectory(env){const store=memoryStore(env);if(!store)return null;return readJson(store,key(TEAM_DIRECTORY_KEY_SUFFIX),null);}

function compactFixtureRow(row={}){
  const fixture=object(row.fixture),league=object(row.league),teams=object(row.teams),home=object(teams.home),away=object(teams.away),goals=object(row.goals),score=object(row.score),venue=object(fixture.venue);
  const canonicalFixtureId=fixtureId(fixture.id);
  return{
    canonicalId:canonicalFixtureId,externalId:id(fixture.id),date:iso(fixture.date),timestamp:numeric(fixture.timestamp),timezone:text(fixture.timezone)||null,
    status:text(fixture.status?.short)||null,elapsed:numeric(fixture.status?.elapsed),
    competitionId:competitionId(league.id),competitionName:text(league.name)||null,country:text(league.country)||null,season:text(league.season)||null,round:text(league.round)||null,
    homeTeamId:teamId(home.id),homeTeam:text(home.name)||null,awayTeamId:teamId(away.id),awayTeam:text(away.name)||null,
    goals:{home:numeric(goals.home),away:numeric(goals.away)},score:{halftime:object(score.halftime),fulltime:object(score.fulltime),extratime:object(score.extratime),penalty:object(score.penalty)},
    referee:text(fixture.referee)||null,venueId:venueId(venue.id)||null,venueName:text(venue.name)||null,venueCity:text(venue.city)||null,
    provider:'api-football'
  };
}

export async function archiveTargetedTeamHistory(env,rawTeamId,fixtures=[],meta={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'WAREHOUSE_KV_MISSING'};
  const canonicalTeamId=teamId(rawTeamId);
  const normalized=list(fixtures).map(item=>{
    if(item?.canonicalId&&item?.data)return{
      canonicalId:text(item.canonicalId),externalId:text(item.externalId),date:iso(item.observedAt),status:text(item.data.status)||null,
      competitionId:text(item.competitionId)||null,season:text(item.season)||null,round:text(item.data.round)||null,
      homeTeamId:text(item.data.homeTeamId)||null,homeTeam:text(item.data.homeTeam)||null,awayTeamId:text(item.data.awayTeamId)||null,awayTeam:text(item.data.awayTeam)||null,
      goals:{home:numeric(item.data.goalsHome),away:numeric(item.data.goalsAway)},score:object(item.data.score),referee:text(item.data.refereeName)||null,
      venueId:text(item.data.venueId)||null,venueName:text(item.data.venueName)||null,venueCity:text(item.data.venueCity)||null,provider:text(item.provider)||'api-football'
    };
    return compactFixtureRow(item);
  }).filter(item=>item.canonicalId);
  const stored=await mergeCollection(store,key('team-history',canonicalTeamId),normalized,{identity:item=>item.canonicalId,limit:TEAM_HISTORY_LIMIT,meta:{teamId:canonicalTeamId,source:text(meta.source)||'api-football',fetchedAt:text(meta.fetchedAt)||new Date().toISOString()}});
  await markCoverage(store,{dataset:'team-history',count:stored.count});
  const subjectName=normalized.find(item=>item.homeTeamId===canonicalTeamId)?.homeTeam||normalized.find(item=>item.awayTeamId===canonicalTeamId)?.awayTeam||null;
  const directoryTeams=new Map([[canonicalTeamId,{teamId:canonicalTeamId,teamName:subjectName,occurrences:0}]]);
  for(const fixture of normalized){
    for(const [teamId_,teamName] of [[fixture.homeTeamId,fixture.homeTeam],[fixture.awayTeamId,fixture.awayTeam]]){
      if(!teamId_)continue;
      const existing=directoryTeams.get(teamId_)||{teamId:teamId_,teamName,occurrences:0};
      directoryTeams.set(teamId_,{...existing,teamName:existing.teamName||teamName,occurrences:existing.occurrences+1});
    }
  }
  await markTeamDirectory(store,[...directoryTeams.values()]);
  return{ok:true,teamId:canonicalTeamId,count:stored.count};
}

export async function ingestSeasonFixtures(env,rows=[],meta={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'WAREHOUSE_KV_MISSING'};
  const normalized=list(rows).map(compactFixtureRow).filter(item=>item.canonicalId);
  const league=competitionId(meta.leagueId)||text(normalized[0]?.competitionId)||'unknown',season=text(meta.season||normalized[0]?.season||'unknown');
  const partition=await mergeCollection(store,key('season-fixtures',league,season),normalized,{identity:item=>item.canonicalId,limit:10000,meta:{competitionId:league,season,source:text(meta.source)||'api-football'}});
  const byTeam=new Map();
  for(const fixture of normalized){
    for(const canonicalTeamId of [fixture.homeTeamId,fixture.awayTeamId].filter(Boolean)){
      if(!byTeam.has(canonicalTeamId))byTeam.set(canonicalTeamId,[]);byTeam.get(canonicalTeamId).push(fixture);
    }
  }
  for(const [canonicalTeamId,teamFixtures] of byTeam){
    await mergeCollection(store,key('team-history',canonicalTeamId),teamFixtures,{identity:item=>item.canonicalId,limit:TEAM_HISTORY_LIMIT,meta:{teamId:canonicalTeamId,source:text(meta.source)||'api-football'}});
  }
  const directoryTeams=[...byTeam.entries()].map(([teamIdValue,teamFixtures])=>({teamId:teamIdValue,teamName:teamFixtures.find(f=>f.homeTeamId===teamIdValue)?.homeTeam||teamFixtures.find(f=>f.awayTeamId===teamIdValue)?.awayTeam||null,occurrences:teamFixtures.length}));
  await markTeamDirectory(store,directoryTeams);
  await markCoverage(store,{dataset:'season-fixtures',count:partition.count,competitionId:league,season});
  return{ok:true,count:partition.count,teams:byTeam.size,competitionId:league,season};
}

export async function ingestRoster(env,input={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'WAREHOUSE_KV_MISSING'};
  const rawTeam=object(input.team),canonicalTeamId=teamId(input.teamId||rawTeam.id),season=text(input.season||'current');
  const players=list(input.players).map(entry=>{
    const player=object(entry.player||entry),statistics=list(entry.statistics);
    return{canonicalId:playerId(player.id),externalId:id(player.id),name:text(player.name)||null,firstname:text(player.firstname)||null,lastname:text(player.lastname)||null,age:numeric(player.age),birth:object(player.birth),nationality:text(player.nationality)||null,height:text(player.height)||null,weight:text(player.weight)||null,injured:player.injured===true,photo:text(player.photo)||null,statistics,provider:'api-football'};
  }).filter(item=>item.canonicalId);
  const roster=await mergeCollection(store,key('team-roster',canonicalTeamId,season),players,{identity:item=>item.canonicalId,limit:5000,meta:{teamId:canonicalTeamId,season,source:text(input.source)||'api-football'}});
  for(const player of players)await writeJson(store,key('player',player.canonicalId),{model:MODEL,...player,teamId:canonicalTeamId,season,updatedAt:new Date().toISOString()});
  await markCoverage(store,{dataset:'players',count:players.length,teamId:canonicalTeamId,season});
  return{ok:true,teamId:canonicalTeamId,season,count:roster.count};
}

export async function ingestTransfers(env,rawTeamId,rows=[],meta={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'WAREHOUSE_KV_MISSING'};
  const canonicalTeamId=teamId(rawTeamId);
  const transfers=[];
  for(const row of list(rows)){
    const player=object(row.player),updates=list(row.transfers);
    for(const transfer of updates){
      const teams=object(transfer.teams);
      transfers.push({id:`${id(player.id)}:${text(transfer.date)}:${id(teams.in?.id)}:${id(teams.out?.id)}`,playerId:playerId(player.id),playerName:text(player.name)||null,date:text(transfer.date)||null,type:text(transfer.type)||null,fromTeamId:teamId(teams.out?.id)||null,fromTeam:text(teams.out?.name)||null,toTeamId:teamId(teams.in?.id)||null,toTeam:text(teams.in?.name)||null,provider:'api-football'});
    }
  }
  const stored=await mergeCollection(store,key('team-transfers',canonicalTeamId),transfers,{identity:item=>item.id,limit:TEAM_TRANSFER_LIMIT,meta:{teamId:canonicalTeamId,source:text(meta.source)||'api-football'}});
  await markCoverage(store,{dataset:'transfers',count:stored.count,teamId:canonicalTeamId});
  return{ok:true,teamId:canonicalTeamId,count:stored.count};
}

async function mergeFixtureDetail(env,rawFixtureId,field,value,meta={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'WAREHOUSE_KV_MISSING'};
  const canonicalFixtureId=fixtureId(rawFixtureId),detailKey=key('fixture-detail',canonicalFixtureId),current=await readJson(store,detailKey,{model:MODEL,fixtureId:canonicalFixtureId,private:true});
  current[field]=value;current.sources={...object(current.sources),[field]:{provider:text(meta.source)||'api-football',fetchedAt:text(meta.fetchedAt)||new Date().toISOString()}};current.updatedAt=new Date().toISOString();
  await writeJson(store,detailKey,current);await markCoverage(store,{dataset:`fixture-${field}`,count:1});
  return{ok:true,fixtureId:canonicalFixtureId,field};
}
export function ingestFixtureStatistics(env,rawFixtureId,rows=[],meta={}){return mergeFixtureDetail(env,rawFixtureId,'statistics',list(rows),meta);}
export function ingestFixtureEvents(env,rawFixtureId,rows=[],meta={}){return mergeFixtureDetail(env,rawFixtureId,'events',list(rows).slice(0,FIXTURE_EVENT_LIMIT),meta);}
export function ingestFixtureLineups(env,rawFixtureId,rows=[],meta={}){return mergeFixtureDetail(env,rawFixtureId,'lineups',list(rows),meta);}
export function ingestFixtureInjuries(env,rawFixtureId,rows=[],meta={}){return mergeFixtureDetail(env,rawFixtureId,'injuries',list(rows),meta);}
export function ingestFixtureOdds(env,rawFixtureId,rows=[],meta={}){return mergeFixtureDetail(env,rawFixtureId,'odds',list(rows),meta);}
export function ingestFixtureWeather(env,rawFixtureId,weather={},meta={}){return mergeFixtureDetail(env,rawFixtureId,'weather',object(weather),meta);}
export function ingestFixturePlayers(env,rawFixtureId,rows=[],meta={}){return mergeFixtureDetail(env,rawFixtureId,'players',list(rows).slice(0,FIXTURE_PLAYER_LIMIT),meta);}

export async function ingestRichFixtureRows(env,rows=[],meta={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'WAREHOUSE_KV_MISSING'};
  let fixtures=0,events=0,lineups=0,statistics=0,players=0;
  for(const row of list(rows)){
    const rawFixtureId=row?.fixture?.id;if(rawFixtureId===null||rawFixtureId===undefined)continue;
    const canonicalFixtureId=fixtureId(rawFixtureId),detailKey=key('fixture-detail',canonicalFixtureId),current=await readJson(store,detailKey,{model:MODEL,fixtureId:canonicalFixtureId,private:true});
    const nextEvents=list(row.events).slice(0,FIXTURE_EVENT_LIMIT),nextLineups=list(row.lineups),nextStatistics=list(row.statistics),nextPlayers=list(row.players).slice(0,FIXTURE_PLAYER_LIMIT);
    current.events=nextEvents;current.lineups=nextLineups;current.statistics=nextStatistics;current.players=nextPlayers;
    current.sources={...object(current.sources),richFixture:{provider:text(meta.source)||'api-football',fetchedAt:text(meta.fetchedAt)||new Date().toISOString()}};current.updatedAt=new Date().toISOString();
    await writeJson(store,detailKey,current);fixtures+=1;events+=nextEvents.length;lineups+=nextLineups.length;statistics+=nextStatistics.length;players+=nextPlayers.length;
  }
  await markCoverage(store,{dataset:'rich-fixture-details',count:fixtures,events,lineups,statistics,players});
  return{ok:true,fixtures,events,lineups,statistics,players};
}

export async function ingestLeaguePlayerPage(env,rows=[],meta={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'WAREHOUSE_KV_MISSING'};
  const season=text(meta.season||'unknown'),league=competitionId(meta.leagueId)||'unknown',groups=new Map();
  let playerCount=0;
  for(const entry of list(rows)){
    const player=object(entry.player),statistics=list(entry.statistics),canonicalPlayerId=playerId(player.id);if(!canonicalPlayerId)continue;
    const normalized={canonicalId:canonicalPlayerId,externalId:id(player.id),name:text(player.name)||null,firstname:text(player.firstname)||null,lastname:text(player.lastname)||null,age:numeric(player.age),birth:object(player.birth),nationality:text(player.nationality)||null,height:text(player.height)||null,weight:text(player.weight)||null,injured:player.injured===true,photo:text(player.photo)||null,statistics,provider:'api-football'};
    await writeJson(store,key('player',canonicalPlayerId),{model:MODEL,...normalized,season,competitionId:league,updatedAt:new Date().toISOString()});playerCount+=1;
    const teamIds=[...new Set(statistics.map(stat=>teamId(stat?.team?.id)).filter(Boolean))];
    for(const canonicalTeamId of teamIds){if(!groups.has(canonicalTeamId))groups.set(canonicalTeamId,[]);groups.get(canonicalTeamId).push(normalized);}
  }
  for(const [canonicalTeamId,playersForTeam] of groups){await mergeCollection(store,key('team-roster',canonicalTeamId,season),playersForTeam,{identity:item=>item.canonicalId,limit:5000,meta:{teamId:canonicalTeamId,season,competitionId:league,source:text(meta.source)||'api-football'}});}
  await markCoverage(store,{dataset:'players',count:playerCount,competitionId:league,season,teams:groups.size});
  return{ok:true,count:playerCount,teams:groups.size,competitionId:league,season};
}

export async function ingestTeamNews(env,rawTeamId,items=[],meta={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'WAREHOUSE_KV_MISSING'};
  const canonicalTeamId=teamId(rawTeamId),normalized=list(items).map((item,index)=>({...object(item),warehouseId:text(item?.id||item?.url||item?.publishedAt||index)}));
  const stored=await mergeCollection(store,key('team-news',canonicalTeamId),normalized,{identity:item=>item.warehouseId,limit:TEAM_NEWS_LIMIT,meta:{teamId:canonicalTeamId,source:text(meta.source)||'verified-news'}});
  await markCoverage(store,{dataset:'team-news',count:stored.count,teamId:canonicalTeamId});
  return{ok:true,teamId:canonicalTeamId,count:stored.count};
}

export async function ingestVenue(env,rawVenueId,venue={},meta={}){
  const store=memoryStore(env);if(!store)return{ok:false,reason:'WAREHOUSE_KV_MISSING'};
  const canonicalVenueId=venueId(rawVenueId||venue.id);if(!canonicalVenueId)return{ok:false,reason:'VENUE_ID_REQUIRED'};
  const record={model:MODEL,canonicalId:canonicalVenueId,externalId:id(venue.id)||id(rawVenueId),name:text(venue.name)||null,address:text(venue.address)||null,city:text(venue.city)||null,country:text(venue.country)||null,capacity:numeric(venue.capacity),surface:text(venue.surface)||null,image:text(venue.image)||null,provider:'api-football',source:text(meta.source)||'api-football',fetchedAt:text(meta.fetchedAt)||new Date().toISOString(),updatedAt:new Date().toISOString()};
  await writeJson(store,key('venue',canonicalVenueId),record);
  await markCoverage(store,{dataset:'venues',count:1});
  return{ok:true,venueId:canonicalVenueId,record};
}
export async function readVenue(env,rawVenueId){const store=memoryStore(env);if(!store)return null;return readJson(store,key('venue',venueId(rawVenueId)),null);}
export async function readFixtureDetail(env,rawFixtureId){
  const store=memoryStore(env);if(!store)return null;
  return readJson(store,key('fixture-detail',fixtureId(rawFixtureId)),null);
}

export async function readSeasonFixturePartition(env,rawLeagueId,season){
  const store=memoryStore(env);if(!store)return null;
  const league=competitionId(rawLeagueId)||text(rawLeagueId)||'unknown';
  return readJson(store,key('season-fixtures',league,text(season||'unknown')),null);
}

export async function readInternalTeamContext(env,rawTeamId,{season='current'}={}){
  const store=memoryStore(env);if(!store)return{model:MODEL,available:false,reason:'WAREHOUSE_KV_MISSING'};
  const canonicalTeamId=text(rawTeamId).startsWith('api-football:team:')?text(rawTeamId):teamId(rawTeamId);
  const [history,roster,transfers,news]=await Promise.all([
    readJson(store,key('team-history',canonicalTeamId),null),readJson(store,key('team-roster',canonicalTeamId,season),null),readJson(store,key('team-transfers',canonicalTeamId),null),readJson(store,key('team-news',canonicalTeamId),null)
  ]);
  return{model:MODEL,available:Boolean(history||roster||transfers||news),private:true,teamId:canonicalTeamId,history,roster,transfers,news};
}

export async function readInternalMatchContext(env,input={}){
  const store=memoryStore(env);if(!store)return{model:MODEL,available:false,reason:'WAREHOUSE_KV_MISSING'};
  const [home,away,fixture,coverage]=await Promise.all([
    readInternalTeamContext(env,input.homeTeamId,{season:input.season}),readInternalTeamContext(env,input.awayTeamId,{season:input.season}),
    input.fixtureId?readJson(store,key('fixture-detail',fixtureId(input.fixtureId)),null):null,readJson(store,key('coverage'),null)
  ]);
  return{model:MODEL,available:home.available||away.available||Boolean(fixture),private:true,home,away,fixture,coverage};
}

export async function getPrivateWarehouseCoverage(env){const store=memoryStore(env);if(!store)return{model:MODEL,available:false};return readJson(store,key('coverage'),{model:MODEL,available:true,private:true,counts:{},datasets:{}});}

// 2026-09-15 (explicit CEO instruction: "el laboratorio debe consumir la base de datos interna
// que tenemos, no hay necesidad de gastar API"; "todas las ligas del mundo, menores y mayores").
// No function existed to ask "which real competition+season partitions has this warehouse
// actually ingested" -- callers previously had to be handed a curated league list by hand, which
// is exactly what left the backtest lab pointed at a near-empty admin-only store instead of this
// one (already fed automatically and safely, world-wide, by private-football-warehouse-backfill.js).
// This lists the real season-fixtures partition keys straight out of KV -- it only ever reports
// what has genuinely been ingested, never a guessed or hardcoded league set.
const SEASON_FIXTURES_KEY_PREFIX=key('season-fixtures','');
export async function listSeasonFixturePartitions(env,{limit=5000}={}){
  const store=memoryStore(env);if(!store?.list)return[];
  const pairs=[];let cursor;
  do{
    const page=await store.list({prefix:SEASON_FIXTURES_KEY_PREFIX,limit:1000,cursor});
    for(const item of page?.keys||[]){
      const suffix=text(item?.name).slice(SEASON_FIXTURES_KEY_PREFIX.length);
      const separatorIndex=suffix.indexOf(':');
      if(separatorIndex<=0)continue;
      try{
        const competitionId=decodeURIComponent(suffix.slice(0,separatorIndex)),season=decodeURIComponent(suffix.slice(separatorIndex+1));
        if(competitionId&&season)pairs.push({competitionId,season});
      }catch{/* skip a key that fails to decode rather than guessing its value */}
      if(pairs.length>=limit)return pairs;
    }
    cursor=page?.list_complete===false?page?.cursor:undefined;
  }while(cursor);
  return pairs;
}

export const PRIVATE_FOOTBALL_WAREHOUSE=Object.freeze({MODEL,PREFIX,TEAM_HISTORY_LIMIT,TEAM_TRANSFER_LIMIT,TEAM_NEWS_LIMIT,FIXTURE_EVENT_LIMIT,FIXTURE_PLAYER_LIMIT,coverageCountSemantics:'LEGACY_MAX_PARTITION_UNTIL_GLOBAL_AUDIT'});
