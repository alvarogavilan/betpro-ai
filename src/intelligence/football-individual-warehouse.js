import { memoryStore } from '../services/memory-service.js';
import { upsertLibraryEntity, getLibraryEntity } from './football-library.js';

const MODEL='football-individual-warehouse-v1';
const TYPES=Object.freeze(['player','lineup','injury','suspension','statistic','observation']);
const DEFAULT_LIMIT_PER_TYPE=60;
const MAX_LIMIT_PER_TYPE=200;

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function unique(values=[]){return[...new Set(list(values).map(text).filter(Boolean))];}
function relationKey(kind,id,type){return`library:v2:relation:${kind}:${encodeURIComponent(text(id))}:${type}`;}
async function readJson(store,key,fallback=[]){try{const raw=await store?.get?.(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(store,key,value){if(store?.put)await store.put(key,JSON.stringify(value));}
async function appendUnique(store,key,value,limit=5000){const current=list(await readJson(store,key,[]));const next=[value,...current.filter(item=>item!==value)].slice(0,limit);await writeJson(store,key,next);return next;}
function relationIds(input={}){
  const data=object(input.data),fixtureId=text(data.fixtureId||data.fixture?.id||input.fixtureId),teamIds=unique([data.teamId,...list(data.teamIds),data.team?.id,input.teamId]),playerIds=unique([data.playerId,...list(data.playerIds),data.player?.id,input.playerId]);
  return{fixtureIds:unique([fixtureId]),teamIds,playerIds};
}

export async function persistIndexedFootballEntity(env={},input={}){
  const entity=await upsertLibraryEntity(env,input),store=memoryStore(env),relations=relationIds({...input,data:entity.data});
  if(!store)return entity;
  for(const teamId of relations.teamIds)await appendUnique(store,relationKey('team',teamId,entity.type),entity.canonicalId,10000);
  for(const playerId of relations.playerIds)await appendUnique(store,relationKey('player',playerId,entity.type),entity.canonicalId,10000);
  for(const fixtureId of relations.fixtureIds)await appendUnique(store,relationKey('fixture',fixtureId,entity.type),entity.canonicalId,10000);
  return entity;
}
async function entitiesFor(env,kind,id,type,limit){const store=memoryStore(env);if(!store||!text(id))return[];const ids=list(await readJson(store,relationKey(kind,id,type),[])).slice(0,limit),output=[];for(const canonicalId of ids){const entity=await getLibraryEntity(env,type,canonicalId);if(entity)output.push(entity);}return output;}
export async function getTeamIndividualContext(env={},teamId,options={}){
  const limit=Math.max(1,Math.min(MAX_LIMIT_PER_TYPE,Number(options.limitPerType||DEFAULT_LIMIT_PER_TYPE))),types=list(options.types).length?list(options.types).filter(type=>TYPES.includes(type)):TYPES,entities={};
  for(const type of types)entities[type]=await entitiesFor(env,'team',teamId,type,limit);
  const counts=Object.fromEntries(types.map(type=>[type,entities[type].length]));
  return{model:MODEL,teamId:text(teamId),available:Object.values(counts).some(Boolean),counts,entities,limitPerType:limit,providerRequests:0};
}
export async function getPlayerIndividualContext(env={},playerId,options={}){
  const limit=Math.max(1,Math.min(MAX_LIMIT_PER_TYPE,Number(options.limitPerType||DEFAULT_LIMIT_PER_TYPE))),types=list(options.types).length?list(options.types).filter(type=>TYPES.includes(type)):TYPES,entities={};
  for(const type of types)entities[type]=await entitiesFor(env,'player',playerId,type,limit);
  return{model:MODEL,playerId:text(playerId),available:Object.values(entities).some(rows=>rows.length>0),counts:Object.fromEntries(types.map(type=>[type,entities[type].length])),entities,limitPerType:limit,providerRequests:0};
}
export async function getMatchIndividualContext(env={},homeTeamId,awayTeamId,options={}){const[home,away]=await Promise.all([getTeamIndividualContext(env,homeTeamId,options),getTeamIndividualContext(env,awayTeamId,options)]);return{model:MODEL,home,away,available:home.available||away.available,providerRequests:0};}

export{MODEL,TYPES,DEFAULT_LIMIT_PER_TYPE,MAX_LIMIT_PER_TYPE,relationKey,relationIds};
export default{persistIndexedFootballEntity,getTeamIndividualContext,getPlayerIndividualContext,getMatchIndividualContext};