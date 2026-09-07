const {sourceById}=require('./world-sports-source-registry');

const PREFIX='world-sports-archive:v1:';
const INDEX_PREFIX=`${PREFIX}index:`;
const MAX_INDEX_ITEMS=1000;
const encoder=new TextEncoder();

function text(value){return String(value??'').trim();}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function list(value){return Array.isArray(value)?value:[];}
function iso(value){const ms=Date.parse(value||'');return Number.isFinite(ms)?new Date(ms).toISOString():null;}
function safePart(value){return text(value).toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,120);}
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
async function sha256(value){
  const bytes=encoder.encode(JSON.stringify(canonical(value)));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
function validateRecord(input={}){
  const sourceId=text(input.sourceId),source=sourceById(sourceId);if(!source)throw new Error('WORLD_ARCHIVE_SOURCE_UNKNOWN');
  const sport=safePart(input.sport);if(!sport)throw new Error('WORLD_ARCHIVE_SPORT_REQUIRED');
  if(!source.sports.includes('*')&&!source.sports.includes(sport))throw new Error('WORLD_ARCHIVE_SOURCE_SPORT_MISMATCH');
  const eventId=safePart(input.eventId);if(!eventId)throw new Error('WORLD_ARCHIVE_EVENT_ID_REQUIRED');
  const availableAt=iso(input.availableAt);if(!availableAt)throw new Error('WORLD_ARCHIVE_AVAILABLE_AT_REQUIRED');
  const observedAt=iso(input.observedAt)||availableAt;
  const ingestedAt=iso(input.ingestedAt)||new Date().toISOString();
  const dataClass=safePart(input.dataClass);if(!dataClass||!source.dataClasses.includes(input.dataClass))throw new Error('WORLD_ARCHIVE_DATA_CLASS_UNSUPPORTED');
  return{schemaVersion:1,sourceId,sport,eventId,competitionId:safePart(input.competitionId)||null,season:safePart(input.season)||null,dataClass:input.dataClass,availableAt,observedAt,ingestedAt,bookmaker:text(input.bookmaker)||null,marketIdentity:input.marketIdentity??null,payload:input.payload??null,provenance:{useClass:source.useClass,commercialStatus:source.commercialStatus,attributionRequired:source.attributionRequired===true,exactBookmakerIdentity:source.exactBookmakerIdentity,costClass:source.costClass}};
}
function contentIdentity(record={}){const {ingestedAt,...identity}=record;return identity;}
function indexKey(record){return`${INDEX_PREFIX}${record.sport}:${record.eventId}`;}
async function readJson(store,key,fallback=null){try{const raw=await store.get(key);return raw?JSON.parse(raw):fallback;}catch{return fallback;}}
async function putImmutable(store,input={}){
  if(!store?.get||!store?.put)throw new Error('WORLD_ARCHIVE_STORE_REQUIRED');
  const record=validateRecord(input),contentHash=await sha256(contentIdentity(record)),stamp=record.availableAt.replace(/[:.]/g,'-'),key=`${PREFIX}${record.sourceId}:${record.sport}:${record.eventId}:${stamp}:${contentHash}`;
  const existing=await store.get(key);if(existing)return{ok:true,persisted:false,idempotent:true,key,contentHash,record:JSON.parse(existing)};
  const persisted={...record,contentHash};await store.put(key,JSON.stringify(persisted));
  const iKey=indexKey(record),index=object(await readJson(store,iKey,{items:[]})),items=list(index.items).filter(item=>item?.key!==key);
  items.push({key,sourceId:record.sourceId,dataClass:record.dataClass,availableAt:record.availableAt,observedAt:record.observedAt,contentHash});
  items.sort((a,b)=>String(a.availableAt).localeCompare(String(b.availableAt))||String(a.key).localeCompare(String(b.key)));
  await store.put(iKey,JSON.stringify({schemaVersion:1,sport:record.sport,eventId:record.eventId,items:items.slice(-MAX_INDEX_ITEMS)}));
  return{ok:true,persisted:true,idempotent:false,key,contentHash,record:persisted};
}
async function readEventTimeline(store,{sport,eventId,asOf=null}={}){
  if(!store?.get)return[];const s=safePart(sport),e=safePart(eventId);if(!s||!e)return[];
  const index=object(await readJson(store,`${INDEX_PREFIX}${s}:${e}`,{items:[]})),cutoff=asOf?Date.parse(asOf):Infinity,rows=[];
  for(const item of list(index.items)){
    const ms=Date.parse(item?.availableAt||'');if(!Number.isFinite(ms)||ms>cutoff)continue;
    const raw=await store.get(item.key);if(!raw)continue;try{rows.push(JSON.parse(raw));}catch{}
  }
  return rows.sort((a,b)=>Date.parse(a.availableAt)-Date.parse(b.availableAt)||String(a.contentHash).localeCompare(String(b.contentHash)));
}
module.exports={PREFIX,INDEX_PREFIX,MAX_INDEX_ITEMS,canonical,sha256,validateRecord,contentIdentity,putImmutable,readEventTimeline};
