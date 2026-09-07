const BASE_URL='https://api.odds-api.io/v3';
const SPORT='esports';
const PREFIX='operations:bet365-esports-settled-history:v1:';
const TTL_SECONDS=30*24*60*60;
const MAX_EVENTS=1000;
const text=v=>String(v??'').trim();
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
const store=env=>env?.LIVE_KV||env?.BETPRO_MEMORY||null;
const keyFrom=env=>text(env?.BETPRO_ODDS_API_IO_KEY);
const safe=v=>encodeURIComponent(text(v).toLowerCase().replace(/[^a-z0-9._-]+/g,'-'));
const indexKey=()=>`${PREFIX}index`;
const eventKey=id=>`${PREFIX}event:${safe(id)}`;
function apiUrl(path,params={}){const u=new URL(`${BASE_URL}${path}`);for(const[k,v]of Object.entries(params))if(v!==undefined&&v!==null&&v!=='')u.searchParams.set(k,v);return u.toString();}
async function jsonRequest(url,fetchImpl=fetch){const r=await fetchImpl(url,{headers:{accept:'application/json'}});let body=null;try{body=await r.json();}catch{}if(!r?.ok){const e=new Error(`odds_api_io_http_${r?.status||'unknown'}`);e.status=Number(r?.status)||null;throw e;}return body;}
function parseParticipant(label){const raw=text(label);const m=raw.match(/^(.*?)\s*\(([^()]+)\)\s*$/);return m?{display:raw,team:text(m[1]),nickname:text(m[2])}:{display:raw,team:raw,nickname:null};}
function explicitScorePair(event={}){
  const candidates=[
    [event.homeScore,event.awayScore,'homeScore_awayScore'],
    [event?.score?.home,event?.score?.away,'score.home_away'],
    [event?.scores?.home,event?.scores?.away,'scores.home_away'],
    [event?.result?.home,event?.result?.away,'result.home_away'],
    [event?.periods?.ft?.home,event?.periods?.ft?.away,'periods.ft.home_away'],
    [event?.periods?.fulltime?.home,event?.periods?.fulltime?.away,'periods.fulltime.home_away']
  ];
  for(const[a,b,source]of candidates){const home=num(a),away=num(b);if(home!==null&&away!==null&&home>=0&&away>=0)return{home,away,total:home+away,source};}
  return null;
}
function inferGameFamily(event={}){const s=text(event?.league?.name||event?.league||event?.competition||event?.tournament).toLowerCase();if(/efootball|e-soccer|esoccer|ea sports fc|fifa|battle.*(8|12).*min/.test(s))return'EA_FC_QUICK';if(/counter[- ]?strike|\bcs2\b/.test(s))return'CS2';if(/league of legends|\blol\b/.test(s))return'LOL';if(/dota/.test(s))return'DOTA2';if(/valorant/.test(s))return'VALORANT';return'UNCLASSIFIED';}
function normalizeSettledEvent(event={},capturedAt=new Date().toISOString()){
  const id=text(event.id||event.eventId);if(!id)return null;
  const home=parseParticipant(event.home||event.homeTeam),away=parseParticipant(event.away||event.awayTeam),score=explicitScorePair(event);
  return{schemaVersion:1,source:'odds-api.io',sport:SPORT,eventId:id,status:text(event.status).toLowerCase(),competition:text(event?.league?.name||event?.league||event?.competition),leagueSlug:text(event?.league?.slug||event?.leagueSlug),startsAt:event.date||event.startsAt||null,capturedAt,gameFamily:inferGameFamily(event),home,away,score,settledScoreUsable:Boolean(score),raw:event};
}
async function readJson(kv,key){try{const raw=await kv?.get?.(key);return raw?JSON.parse(raw):null;}catch{return null;}}
async function putJson(kv,key,value){if(!kv?.put)throw new Error('esports_settled_history_store_unavailable');await kv.put(key,JSON.stringify(value),{expirationTtl:TTL_SECONDS});}
async function persistSettledEvent(env,event,nowMs=Date.now()){
  const kv=store(env),normalized=normalizeSettledEvent(event,new Date(nowMs).toISOString());if(!normalized)return null;await putJson(kv,eventKey(normalized.eventId),normalized);
  const current=await readJson(kv,indexKey()),rows=Array.isArray(current?.events)?current.events:[],row={eventId:normalized.eventId,competition:normalized.competition,leagueSlug:normalized.leagueSlug,startsAt:normalized.startsAt,capturedAt:normalized.capturedAt,gameFamily:normalized.gameFamily,home:normalized.home,away:normalized.away,score:normalized.score,settledScoreUsable:normalized.settledScoreUsable};
  await putJson(kv,indexKey(),{schemaVersion:1,sport:SPORT,updatedAt:normalized.capturedAt,events:[row,...rows.filter(x=>text(x.eventId)!==normalized.eventId)].slice(0,MAX_EVENTS)});return normalized;
}
async function backfillRecentSettledEsports(env={},options={}){
  const apiKey=keyFrom(env);if(!apiKey)return{ok:false,reason:'BETPRO_ODDS_API_IO_KEY_MISSING',eventsDiscovered:0,eventsPersisted:0,usableScores:0};
  const limit=Math.max(1,Math.min(100,Math.floor(Number(options.limit)||50))),nowMs=Number(options.nowMs??Date.now()),fetchImpl=options.fetchImpl||fetch;
  const body=await jsonRequest(apiUrl('/events',{apiKey,sport:SPORT,status:'settled',limit}),fetchImpl),events=Array.isArray(body)?body:[];
  let persisted=0,usableScores=0;const gameFamilies={},leagues=new Map(),samples=[];
  for(const event of events){const row=await persistSettledEvent(env,event,nowMs);if(!row)continue;persisted++;if(row.settledScoreUsable)usableScores++;gameFamilies[row.gameFamily]=(gameFamilies[row.gameFamily]||0)+1;if(row.leagueSlug||row.competition){const k=row.leagueSlug||row.competition;leagues.set(k,{leagueSlug:row.leagueSlug||null,competition:row.competition||null,gameFamily:row.gameFamily});}samples.push({eventId:row.eventId,competition:row.competition,gameFamily:row.gameFamily,home:row.home,away:row.away,score:row.score,startsAt:row.startsAt});}
  return{ok:true,at:new Date(nowMs).toISOString(),eventsDiscovered:events.length,eventsPersisted:persisted,usableScores,unusableScores:persisted-usableScores,gameFamilies,leagues:[...leagues.values()],samples:samples.slice(0,20)};
}
async function readSettledEsportsIndex(env={}){return readJson(store(env),indexKey());}
export{BASE_URL,SPORT,PREFIX,TTL_SECONDS,MAX_EVENTS,parseParticipant,explicitScorePair,inferGameFamily,normalizeSettledEvent,persistSettledEvent,backfillRecentSettledEsports,readSettledEsportsIndex};
export default{backfillRecentSettledEsports,readSettledEsportsIndex};
