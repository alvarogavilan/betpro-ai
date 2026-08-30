import { memoryStore } from '../services/memory-service.js';

const MODEL='private-football-directory-v1';
const PREFIX='private-football-directory:v1:';
const INDEX_LIMIT=1000;
function text(value){return String(value??'').trim();}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function normalize(value){return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
function canonical(type,value){const raw=text(value);if(!raw)return'';return raw.startsWith(`api-football:${type}:`)?raw:`api-football:${type}:${raw}`;}
function key(...parts){return`${PREFIX}${parts.map(value=>encodeURIComponent(text(value))).join(':')}`;}
function searchPrefix(name){const normalized=normalize(name).replace(/\s+/g,'');return normalized.slice(0,Math.min(4,normalized.length));}
async function readJson(store,keyValue,fallback=null){if(!store?.get)return fallback;try{const raw=await store.get(keyValue);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function writeJson(store,keyValue,value){if(!store?.put)return false;await store.put(keyValue,JSON.stringify(value));return true;}
async function appendIndex(store,type,name,id){const prefix=searchPrefix(name);if(!prefix||!id)return;const indexKey=key('index',type,prefix),current=await readJson(store,indexKey,[]),next=[id,...list(current).filter(item=>item!==id)].slice(0,INDEX_LIMIT);await writeJson(store,indexKey,next);}
async function upsert(store,type,idValue,payload={}){const id=canonical(type,idValue);if(!id)return null;const item={model:MODEL,type,id,name:text(payload.name)||null,...object(payload),id,updatedAt:new Date().toISOString()};await writeJson(store,key(type,id),item);if(item.name)await appendIndex(store,type,item.name,id);return item;}

export async function indexFixtureRows(env,rows=[]){const store=memoryStore(env);if(!store)return{ok:false,reason:'DIRECTORY_KV_MISSING'};let teams=0,fixtures=0,venues=0,referees=0;for(const row of list(rows)){const fixture=object(row.fixture),league=object(row.league),home=object(row.teams?.home),away=object(row.teams?.away),venue=object(fixture.venue);for(const team of [home,away])if(team.id!==undefined&&team.id!==null){await upsert(store,'team',team.id,{name:text(team.name),logo:text(team.logo)||null,country:text(league.country)||null});teams+=1;}if(fixture.id!==undefined&&fixture.id!==null){await upsert(store,'fixture',fixture.id,{name:`${text(home.name)} vs ${text(away.name)}`,date:text(fixture.date)||null,competitionId:canonical('league',league.id),season:text(league.season)||null,homeTeamId:canonical('team',home.id),awayTeamId:canonical('team',away.id)});fixtures+=1;}if(venue.id!==undefined&&venue.id!==null){await upsert(store,'venue',venue.id,{name:text(venue.name)||null,city:text(venue.city)||null});venues+=1;}if(text(fixture.referee)){const refereeKey=normalize(fixture.referee);await upsert(store,'referee',refereeKey,{name:text(fixture.referee)});referees+=1;}}return{ok:true,teams,fixtures,venues,referees};}

export async function indexPlayerRows(env,rows=[]){const store=memoryStore(env);if(!store)return{ok:false,reason:'DIRECTORY_KV_MISSING'};let players=0;for(const entry of list(rows)){const player=object(entry.player||entry);if(player.id===undefined||player.id===null)continue;await upsert(store,'player',player.id,{name:text(player.name)||null,firstname:text(player.firstname)||null,lastname:text(player.lastname)||null,nationality:text(player.nationality)||null,birth:object(player.birth),height:text(player.height)||null,weight:text(player.weight)||null});players+=1;}return{ok:true,players};}

export async function searchPrivateDirectory(env,type,query,{limit=50}={}){const store=memoryStore(env);if(!store)return[];const normalizedType=text(type),prefix=searchPrefix(query);if(!normalizedType||!prefix)return[];const ids=list(await readJson(store,key('index',normalizedType,prefix),[])).slice(0,Math.max(1,Math.min(200,Number(limit)||50))),needle=normalize(query),out=[];for(const id of ids){const item=await readJson(store,key(normalizedType,id),null);if(item&&normalize(item.name).includes(needle))out.push(item);}return out;}
export async function getPrivateDirectoryEntity(env,type,idValue){const store=memoryStore(env);if(!store)return null;const id=canonical(type,idValue);return readJson(store,key(type,id),null);}
export{MODEL,PREFIX,INDEX_LIMIT,normalize,searchPrefix};
export default{indexFixtureRows,indexPlayerRows,searchPrivateDirectory,getPrivateDirectoryEntity};