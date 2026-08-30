const MODEL='bet365-dislocation-watchlist-v1';
const WATCHLIST_KEY='betpro:live:bet365-dislocation-watchlist:v1';
const WATCHLIST_TTL_SECONDS=2*60*60;
const ENTRY_TTL_SECONDS=15*60;
const LEVEL_PRIORITY=Object.freeze({PICK_GATE_READY:3,CONFIRMED_DISLOCATION:2,EARLY_VALUE_WATCH:1,NONE:0});

function text(value){return String(value??'').trim();}
function list(value){return Array.isArray(value)?value.filter(Boolean):[];}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function active(entry={},nowMs=Date.now()){const expiresAt=Date.parse(entry?.expiresAt||'');return Number.isFinite(expiresAt)&&expiresAt>nowMs;}
function rank(entry={}){return(Number(LEVEL_PRIORITY[entry?.level]||0)*1000)+Number(entry?.dislocationScore||0);}
function normalizedEntries(snapshot={},nowMs=Date.now()){return list(snapshot?.entries).filter(entry=>text(entry?.fixtureId)&&active(entry,nowMs)).sort((left,right)=>rank(right)-rank(left)||Date.parse(right.lastSeenAt||'')-Date.parse(left.lastSeenAt||''));}
async function readRaw(store){if(!store?.get)return null;try{const raw=await store.get(WATCHLIST_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeRaw(store,value){if(!store?.put)return false;try{await store.put(WATCHLIST_KEY,JSON.stringify(value),{expirationTtl:WATCHLIST_TTL_SECONDS});return true;}catch{return false;}}

export async function readBet365DislocationWatchlist(env={},options={}){const store=options.store||env?.LIVE_KV||env?.BETPRO_MEMORY||null,nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now(),snapshot=await readRaw(store),entries=normalizedEntries(snapshot||{},nowMs);return{model:MODEL,key:WATCHLIST_KEY,available:Boolean(snapshot),entries,fixtureIds:entries.map(entry=>String(entry.fixtureId)),activeCount:entries.length,providerCallsExecuted:0};}

export async function updateBet365DislocationWatchlist(event={},detection={},env={},options={}){const fixtureId=text(event?.fixtureId),store=options.store||env?.LIVE_KV||env?.BETPRO_MEMORY||null,nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();if(!fixtureId)return{model:MODEL,persisted:false,reason:'FIXTURE_ID_REQUIRED',providerCallsExecuted:0};const current=await readRaw(store),byFixture=new Map(normalizedEntries(current||{},nowMs).map(entry=>[String(entry.fixtureId),entry])),best=list(detection?.signals).filter(signal=>LEVEL_PRIORITY[signal?.level]>0).sort((left,right)=>rank(right)-rank(left))[0]||null;if(best){byFixture.set(fixtureId,{fixtureId:event.fixtureId,competition:event.competition||null,homeTeam:event.homeTeam||null,awayTeam:event.awayTeam||null,market:best.market||null,selection:best.selection||null,line:best.line??null,period:best.period||'live',level:best.level,dislocationScore:Number(best.dislocationScore||0),modelGap:finite(best.modelGap),peerGap:finite(best.peerGap),lastSeenAt:new Date(nowMs).toISOString(),expiresAt:new Date(nowMs+ENTRY_TTL_SECONDS*1000).toISOString()});}else{byFixture.delete(fixtureId);}const entries=[...byFixture.values()].filter(entry=>active(entry,nowMs)).sort((left,right)=>rank(right)-rank(left));const snapshot={model:MODEL,updatedAt:new Date(nowMs).toISOString(),entryTtlSeconds:ENTRY_TTL_SECONDS,entries};const persisted=await writeRaw(store,snapshot);return{model:MODEL,persisted,activeCount:entries.length,watched:Boolean(best),entry:best?byFixture.get(fixtureId):null,providerCallsExecuted:0};}

export function prioritizeWatchedFixtures(events=[],watchlist={}){const priority=new Map(list(watchlist?.entries).map(entry=>[String(entry.fixtureId),rank(entry)]));return[...list(events)].map((event,index)=>({event,index,watchRank:priority.get(String(event?.fixtureId))||0})).sort((left,right)=>right.watchRank-left.watchRank||left.index-right.index).map(item=>item.event);}

export{MODEL,WATCHLIST_KEY,WATCHLIST_TTL_SECONDS,ENTRY_TTL_SECONDS,LEVEL_PRIORITY,active,rank,normalizedEntries};
export default{readBet365DislocationWatchlist,updateBet365DislocationWatchlist,prioritizeWatchedFixtures};