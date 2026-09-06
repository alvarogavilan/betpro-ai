const PREFIX='operations:bet365-opening-market-ledger:event:v1:';
const INDEX_KEY='operations:bet365-opening-market-ledger:index:v1';
const TTL_SECONDS=14*24*60*60;
const MAX_MARKETS_PER_EVENT=500;
const MAX_INDEX_EVENTS=500;

const text=value=>String(value??'').trim();
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const keySafe=value=>encodeURIComponent(text(value));

function marketName(market={}){return text(market.name??market.market??market.label)||'UNKNOWN_MARKET';}
function marketIdentity(market={}){
  const parts=[
    marketName(market),
    text(market.period??market.segment??market.scope),
    text(market.team??market.teamName),
    text(market.player??market.playerName),
    text(market.line??market.hdp??market.handicap)
  ].filter(Boolean);
  return parts.join('|').toLowerCase();
}
function fingerprint(value){
  try{return JSON.stringify(value,Object.keys(value||{}).sort());}catch{return JSON.stringify(value??null);}
}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(kv,key,value){if(!kv?.put)return false;await kv.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});return true;}

function summarizeMarket(market={}){
  return {
    name:marketName(market),
    period:market.period??market.segment??market.scope??null,
    team:market.team??market.teamName??null,
    player:market.player??market.playerName??null,
    line:market.line??market.hdp??market.handicap??null,
    updatedAt:market.updatedAt??market.timestamp??null,
    odds:Array.isArray(market.odds)?market.odds:[]
  };
}

async function recordBet365MarketOpenings(env={},snapshot={},nowMs=Date.now()){
  const kv=store(env);
  if(!kv?.put)return {ok:false,reason:'BET365_OPENING_LEDGER_STORE_UNAVAILABLE'};
  const eventId=text(snapshot.eventId);
  if(!eventId)return {ok:false,reason:'BET365_OPENING_LEDGER_EVENT_ID_MISSING'};
  const markets=Array.isArray(snapshot.markets)?snapshot.markets:[];
  const eventKey=`${PREFIX}${keySafe(eventId)}`;
  const previous=await readJson(kv,eventKey);
  const existing=new Map((Array.isArray(previous?.markets)?previous.markets:[]).map(row=>[text(row.identity),row]));
  const at=new Date(nowMs).toISOString();
  const born=[];
  const changed=[];
  const next=[];
  for(const market of markets.slice(0,MAX_MARKETS_PER_EVENT)){
    const identity=marketIdentity(market);
    const summary=summarizeMarket(market);
    const fp=fingerprint(summary);
    const old=existing.get(identity);
    if(!old){
      born.push({identity,name:summary.name});
      next.push({identity,name:summary.name,firstSeenAt:at,lastSeenAt:at,lastChangedAt:at,changeCount:0,opening:summary,current:summary,lastFingerprint:fp});
      continue;
    }
    const moved=text(old.lastFingerprint)!==fp;
    if(moved)changed.push({identity,name:summary.name});
    next.push({...old,name:summary.name,lastSeenAt:at,lastChangedAt:moved?at:(old.lastChangedAt||old.firstSeenAt),changeCount:(Number(old.changeCount)||0)+(moved?1:0),current:summary,lastFingerprint:fp});
  }
  const record={schemaVersion:1,bookmaker:'Bet365',sport:'football',eventId,homeTeam:snapshot.homeTeam||null,awayTeam:snapshot.awayTeam||null,startsAt:snapshot.startsAt||null,status:snapshot.status||null,updatedAt:at,markets:next,bornThisCapture:born,changedThisCapture:changed};
  await putJson(kv,eventKey,record);
  const index=await readJson(kv,INDEX_KEY);
  const rows=Array.isArray(index?.events)?index.events:[];
  const indexRow={eventId,homeTeam:record.homeTeam,awayTeam:record.awayTeam,startsAt:record.startsAt,status:record.status,updatedAt:at,marketCount:next.length,newMarkets:born.length,changedMarkets:changed.length};
  await putJson(kv,INDEX_KEY,{schemaVersion:1,updatedAt:at,events:[indexRow,...rows.filter(row=>text(row.eventId)!==eventId)].slice(0,MAX_INDEX_EVENTS)});
  return {ok:true,eventId,marketCount:next.length,newMarkets:born.length,changedMarkets:changed.length,born,changed};
}

async function readBet365OpeningEvent(env={},eventId){return readJson(store(env),`${PREFIX}${keySafe(eventId)}`);}
async function readBet365OpeningIndex(env={}){return readJson(store(env),INDEX_KEY);}

export {PREFIX,INDEX_KEY,TTL_SECONDS,MAX_MARKETS_PER_EVENT,MAX_INDEX_EVENTS,marketName,marketIdentity,fingerprint,summarizeMarket,recordBet365MarketOpenings,readBet365OpeningEvent,readBet365OpeningIndex};
export default {recordBet365MarketOpenings,readBet365OpeningEvent,readBet365OpeningIndex};
