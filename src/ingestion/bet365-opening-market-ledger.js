const PREFIX='operations:bet365-opening-market-ledger:event:v1:';
const INDEX_KEY='operations:bet365-opening-market-ledger:index:v1';
const TTL_SECONDS=365*24*60*60;
const MAX_MARKETS_PER_EVENT=500;
const MAX_INDEX_EVENTS=500;
const MAX_HISTORY_POINTS_PER_MARKET=128;

const text=value=>String(value??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const keySafe=value=>encodeURIComponent(text(value));

function marketName(market={}){return text(market.name??market.market??market.label)||'UNKNOWN_MARKET';}
function marketIdentity(market={}){
  const parts=[marketName(market),text(market.period??market.segment??market.scope),text(market.team??market.teamName),text(market.player??market.playerName),text(market.line??market.hdp??market.handicap)].filter(Boolean);
  return parts.join('|').toLowerCase();
}
function stableValue(value){if(Array.isArray(value))return value.map(stableValue);if(value&&typeof value==='object'){const out={};for(const key of Object.keys(value).sort())out[key]=stableValue(value[key]);return out;}return value;}
function fingerprint(value){try{return JSON.stringify(stableValue(value));}catch{return JSON.stringify(value??null);}}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(kv,key,value){if(!kv?.put)return false;await kv.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});return true;}

function summarizeMarket(market={}){
  return {name:marketName(market),period:market.period??market.segment??market.scope??null,team:market.team??market.teamName??null,player:market.player??market.playerName??null,line:market.line??market.hdp??market.handicap??null,updatedAt:market.updatedAt??market.timestamp??null,odds:Array.isArray(market.odds)?market.odds:[]};
}
function historyPoint(at,summary){return{at,snapshot:summary};}
function appendHistory(old={},at,summary,moved){const prior=Array.isArray(old.history)?old.history:[];if(!moved)return prior;return[...prior,historyPoint(at,summary)].slice(-MAX_HISTORY_POINTS_PER_MARKET);}

async function recordBet365MarketOpenings(env={},snapshot={},nowMs=Date.now()){
  const kv=store(env);if(!kv?.put)return {ok:false,reason:'BET365_OPENING_LEDGER_STORE_UNAVAILABLE'};
  const eventId=text(snapshot.eventId);if(!eventId)return {ok:false,reason:'BET365_OPENING_LEDGER_EVENT_ID_MISSING'};
  const markets=Array.isArray(snapshot.markets)?snapshot.markets:[];
  const eventKey=`${PREFIX}${keySafe(eventId)}`;
  const previous=await readJson(kv,eventKey);
  const existing=new Map((Array.isArray(previous?.markets)?previous.markets:[]).map(row=>[text(row.identity),row]));
  const at=new Date(nowMs).toISOString();
  const born=[],changed=[],next=[];
  for(const market of markets.slice(0,MAX_MARKETS_PER_EVENT)){
    const identity=marketIdentity(market),summary=summarizeMarket(market),fp=fingerprint(summary),old=existing.get(identity);
    if(!old){born.push({identity,name:summary.name});next.push({identity,name:summary.name,firstSeenAt:at,lastSeenAt:at,lastChangedAt:at,changeCount:0,opening:summary,current:summary,history:[historyPoint(at,summary)],lastFingerprint:fp});continue;}
    const moved=old.current?fingerprint(old.current)!==fp:text(old.lastFingerprint)!==fp;if(moved)changed.push({identity,name:summary.name});
    const migratedHistory=Array.isArray(old.history)?old.history:[historyPoint(old.firstSeenAt||at,old.opening||summary)];
    next.push({...old,name:summary.name,lastSeenAt:at,lastChangedAt:moved?at:(old.lastChangedAt||old.firstSeenAt),changeCount:(Number(old.changeCount)||0)+(moved?1:0),current:summary,history:appendHistory({...old,history:migratedHistory},at,summary,moved),lastFingerprint:fp});
  }
  const record={schemaVersion:2,bookmaker:'Bet365',sport:'football',eventId,homeTeam:snapshot.homeTeam||null,awayTeam:snapshot.awayTeam||null,startsAt:snapshot.startsAt||null,status:snapshot.status||null,updatedAt:at,markets:next,bornThisCapture:born,changedThisCapture:changed};
  await putJson(kv,eventKey,record);
  const index=await readJson(kv,INDEX_KEY),rows=Array.isArray(index?.events)?index.events:[];
  const indexRow={eventId,homeTeam:record.homeTeam,awayTeam:record.awayTeam,startsAt:record.startsAt,status:record.status,updatedAt:at,marketCount:next.length,newMarkets:born.length,changedMarkets:changed.length};
  await putJson(kv,INDEX_KEY,{schemaVersion:2,updatedAt:at,events:[indexRow,...rows.filter(row=>text(row.eventId)!==eventId)].slice(0,MAX_INDEX_EVENTS)});
  return {ok:true,eventId,marketCount:next.length,newMarkets:born.length,changedMarkets:changed.length,born,changed};
}

async function readBet365OpeningEvent(env={},eventId){return readJson(store(env),`${PREFIX}${keySafe(eventId)}`);}
async function readBet365OpeningIndex(env={}){return readJson(store(env),INDEX_KEY);}

export {PREFIX,INDEX_KEY,TTL_SECONDS,MAX_MARKETS_PER_EVENT,MAX_INDEX_EVENTS,MAX_HISTORY_POINTS_PER_MARKET,marketName,marketIdentity,stableValue,fingerprint,summarizeMarket,historyPoint,appendHistory,recordBet365MarketOpenings,readBet365OpeningEvent,readBet365OpeningIndex};
export default {recordBet365MarketOpenings,readBet365OpeningEvent,readBet365OpeningIndex};
