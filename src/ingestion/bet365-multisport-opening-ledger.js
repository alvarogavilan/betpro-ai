const PREFIX='operations:bet365-multisport-opening-ledger:v1:';
const TTL_SECONDS=365*24*60*60;
const MAX_MARKETS_PER_EVENT=500;
const MAX_INDEX_EVENTS=500;
const MAX_HISTORY_POINTS_PER_MARKET=128;
const text=value=>String(value??'').trim();
const safe=value=>encodeURIComponent(text(value).toLowerCase().replace(/[^a-z0-9._-]+/g,'-'));
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
function marketName(market={}){return text(market.name??market.market??market.label)||'UNKNOWN_MARKET';}
function marketIdentity(market={}){return [marketName(market),text(market.period??market.segment??market.scope),text(market.team??market.teamName),text(market.player??market.playerName),text(market.line??market.hdp??market.handicap)].filter(Boolean).join('|').toLowerCase();}
function summarizeMarket(market={}){return{name:marketName(market),period:market.period??market.segment??market.scope??null,team:market.team??market.teamName??null,player:market.player??market.playerName??null,line:market.line??market.hdp??market.handicap??null,updatedAt:market.updatedAt??market.timestamp??null,odds:Array.isArray(market.odds)?market.odds:[]};}
function stableValue(value){if(Array.isArray(value))return value.map(stableValue);if(value&&typeof value==='object'){const out={};for(const key of Object.keys(value).sort())out[key]=stableValue(value[key]);return out;}return value;}
function fingerprint(value){try{return JSON.stringify(stableValue(value));}catch{return JSON.stringify(value??null);}}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(kv,key,value){if(!kv?.put)return false;await kv.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});return true;}
function eventKey(sport,eventId){return`${PREFIX}${safe(sport)}:event:${encodeURIComponent(text(eventId))}`;}
function indexKey(sport){return`${PREFIX}${safe(sport)}:index`;}
function historyPoint(at,summary){return{at,snapshot:summary};}
function appendHistory(old={},at,summary,moved){const prior=Array.isArray(old.history)?old.history:[];if(!moved)return prior;return[...prior,historyPoint(at,summary)].slice(-MAX_HISTORY_POINTS_PER_MARKET);}
async function recordBet365MultisportOpenings(env={},snapshot={},nowMs=Date.now()){
  const kv=store(env),sport=text(snapshot.sport).toLowerCase(),eventId=text(snapshot.eventId);if(!kv?.put)return{ok:false,reason:'BET365_MULTISPORT_OPENING_STORE_UNAVAILABLE'};if(!sport)return{ok:false,reason:'BET365_MULTISPORT_SPORT_REQUIRED'};if(!eventId)return{ok:false,reason:'BET365_MULTISPORT_EVENT_ID_REQUIRED'};
  const previous=await readJson(kv,eventKey(sport,eventId)),existing=new Map((Array.isArray(previous?.markets)?previous.markets:[]).map(row=>[text(row.identity),row])),at=new Date(nowMs).toISOString(),born=[],changed=[],next=[];
  for(const market of (Array.isArray(snapshot.markets)?snapshot.markets:[]).slice(0,MAX_MARKETS_PER_EVENT)){const identity=marketIdentity(market),summary=summarizeMarket(market),fp=fingerprint(summary),old=existing.get(identity);if(!old){born.push({identity,name:summary.name});next.push({identity,name:summary.name,firstSeenAt:at,lastSeenAt:at,lastChangedAt:at,changeCount:0,opening:summary,current:summary,history:[historyPoint(at,summary)],lastFingerprint:fp});continue;}const moved=old.current?fingerprint(old.current)!==fp:text(old.lastFingerprint)!==fp;if(moved)changed.push({identity,name:summary.name});const migratedHistory=Array.isArray(old.history)?old.history:[historyPoint(old.firstSeenAt||at,old.opening||summary)];next.push({...old,lastSeenAt:at,lastChangedAt:moved?at:(old.lastChangedAt||old.firstSeenAt),changeCount:(Number(old.changeCount)||0)+(moved?1:0),current:summary,history:appendHistory({...old,history:migratedHistory},at,summary,moved),lastFingerprint:fp});}
  const record={schemaVersion:2,bookmaker:'Bet365',sport,eventId,competition:snapshot.competition||null,homeTeam:snapshot.homeTeam||null,awayTeam:snapshot.awayTeam||null,startsAt:snapshot.startsAt||null,status:snapshot.status||null,updatedAt:at,markets:next,bornThisCapture:born,changedThisCapture:changed};await putJson(kv,eventKey(sport,eventId),record);
  const index=await readJson(kv,indexKey(sport)),rows=Array.isArray(index?.events)?index.events:[],row={eventId,competition:record.competition,homeTeam:record.homeTeam,awayTeam:record.awayTeam,startsAt:record.startsAt,status:record.status,updatedAt:at,marketCount:next.length,newMarkets:born.length,changedMarkets:changed.length};await putJson(kv,indexKey(sport),{schemaVersion:2,sport,updatedAt:at,events:[row,...rows.filter(item=>text(item.eventId)!==eventId)].slice(0,MAX_INDEX_EVENTS)});return{ok:true,sport,eventId,marketCount:next.length,newMarkets:born.length,changedMarkets:changed.length};
}
async function readBet365MultisportOpeningEvent(env={},sport,eventId){return readJson(store(env),eventKey(sport,eventId));}
async function readBet365MultisportOpeningIndex(env={},sport){return readJson(store(env),indexKey(sport));}
export{PREFIX,TTL_SECONDS,MAX_MARKETS_PER_EVENT,MAX_INDEX_EVENTS,MAX_HISTORY_POINTS_PER_MARKET,marketName,marketIdentity,summarizeMarket,stableValue,fingerprint,historyPoint,appendHistory,recordBet365MultisportOpenings,readBet365MultisportOpeningEvent,readBet365MultisportOpeningIndex};
export default{recordBet365MultisportOpenings,readBet365MultisportOpeningEvent,readBet365MultisportOpeningIndex};
