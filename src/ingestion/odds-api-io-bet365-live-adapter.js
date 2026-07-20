const BASE_URL='https://api.odds-api.io/v3';
const DEFAULT_LIMIT=100;
const SAFE_ALIAS_NOISE=new Set(['ff','denmark']);
const RATE_LIMIT_COOLDOWN_KEY='provider:odds-api-io:verify-cooldown:v1';
const DEFAULT_RATE_LIMIT_COOLDOWN_MS=15*60*1000;

function text(value){ return typeof value==='string' ? value.trim() : ''; }
function key(env={}){ const value=text(env.BETPRO_ODDS_API_IO_KEY); if(!value) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY'); return value; }
function normalizeName(value){ return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(fc|cf|sc|afc|club|deportivo|calcio)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim(); }
function eventTeams(event={}){ return { home:normalizeName(event.home || event.homeTeam || event.teams?.home?.name), away:normalizeName(event.away || event.awayTeam || event.teams?.away?.name) }; }
function apiUrl(path,params={}){ const url=new URL(`${BASE_URL}${path}`); for(const [name,value] of Object.entries(params)) if(value!==undefined&&value!==null&&value!=='') url.searchParams.set(name,value); return url.toString(); }
async function fetchJson(url,fetchImpl=fetch){ const response=await fetchImpl(url,{ headers:{ accept:'application/json' } }); if(!response?.ok) throw new Error(`odds_api_io_http_${response?.status||'unknown'}`); return response.json().catch(()=>{ throw new Error('odds_api_io_invalid_json'); }); }
function aliasTokens(value){ return normalizeName(value).split(' ').filter(Boolean).filter(token=>!SAFE_ALIAS_NOISE.has(token)); }
function contiguousMultiTokenAlias(shorter,longer){
  if(shorter.length<2||shorter.length>=longer.length) return false;
  for(let start=0;start<=longer.length-shorter.length;start+=1){
    if(shorter.every((token,index)=>token===longer[start+index])) return true;
  }
  return false;
}
function conservativeTeamAlias(left,right){
  const a=aliasTokens(left),b=aliasTokens(right);
  if(!a.length||!b.length) return false;
  if(a.length===b.length) return a.every((token,index)=>token===b[index]);
  return a.length<b.length ? contiguousMultiTokenAlias(a,b) : contiguousMultiTokenAlias(b,a);
}
function sameTeams(left={},right={}){ const a=eventTeams(left),b=eventTeams(right); return conservativeTeamAlias(a.home,b.home)&&conservativeTeamAlias(a.away,b.away); }
function tokenSimilarity(left,right){
  const a=new Set(aliasTokens(left));
  const b=new Set(aliasTokens(right));
  if(!a.size||!b.size) return 0;
  let overlap=0;
  for(const token of a) if(b.has(token)) overlap+=1;
  return overlap/Math.max(a.size,b.size);
}
function candidateScore(fixture={},event={}){
  const left=eventTeams(fixture),right=eventTeams(event);
  return Number(((tokenSimilarity(left.home,right.home)+tokenSimilarity(left.away,right.away))/2).toFixed(3));
}
function nearestLiveCandidates(fixture={},events=[],limit=3){
  return events
    .map(event=>({ eventId:String(event?.id||''),...eventTeams(event),score:candidateScore(fixture,event) }))
    .filter(item=>item.eventId&&item.score>0)
    .sort((a,b)=>b.score-a.score||a.eventId.localeCompare(b.eventId))
    .slice(0,Math.max(1,Math.min(5,Number(limit)||3)));
}
function matchLiveEvent(fixture={},events=[]){ const matches=events.filter(event=>sameTeams(fixture,event)); if(matches.length===1) return { matched:true,event:matches[0],reason:null }; if(matches.length>1) return { matched:false,event:null,reason:'BET365_LIVE_EVENT_AMBIGUOUS' }; return { matched:false,event:null,reason:'BET365_LIVE_EVENT_NOT_FOUND' }; }
function store(env={}){ return env.LIVE_KV || env.BETPRO_MEMORY || null; }
function cooldownDuration(env={}){ const configured=Number(env.BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS); return Number.isFinite(configured)&&configured>=0?Math.min(6*60*60*1000,configured):DEFAULT_RATE_LIMIT_COOLDOWN_MS; }
async function readCooldown(env={},nowMs=Date.now()){
  const kv=store(env);
  if(!kv?.get) return null;
  try{
    const raw=await kv.get(RATE_LIMIT_COOLDOWN_KEY);
    const parsed=raw?JSON.parse(raw):null;
    const untilMs=Date.parse(parsed?.until||'');
    if(!Number.isFinite(untilMs)||untilMs<=nowMs) return null;
    return { until:new Date(untilMs).toISOString(),remainingMs:untilMs-nowMs,reason:'ODDS_API_IO_RATE_LIMITED' };
  }catch(_){ return null; }
}
async function writeCooldown(env={},nowMs=Date.now()){
  const kv=store(env);
  const durationMs=cooldownDuration(env);
  const until=new Date(nowMs+durationMs).toISOString();
  if(kv?.put){
    try{ await kv.put(RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({ until,reason:'ODDS_API_IO_RATE_LIMITED' }),{ expirationTtl:Math.max(60,Math.ceil(durationMs/1000)) }); }catch(_){}
  }
  return { until,remainingMs:durationMs,reason:'ODDS_API_IO_RATE_LIMITED' };
}
async function fetchLiveCatalog(env={},fetchImpl=fetch){
  const apiKey=key(env);
  const activeCooldown=await readCooldown(env);
  if(activeCooldown) return { events:[],attempts:[],cooldown:activeCooldown,suppressed:true };
  const statuses=[...new Set([text(env.BETPRO_ODDS_API_IO_LIVE_STATUS)||'live','inplay'])];
  const events=[];
  const attempts=[];
  let cooldown=null;
  for(const status of statuses){
    try{
      const payload=await fetchJson(apiUrl('/events',{ apiKey,sport:'football',status,limit:Math.max(1,Math.min(250,Number(env.BETPRO_ODDS_API_IO_LIVE_EVENT_LIMIT||DEFAULT_LIMIT))) }),fetchImpl);
      attempts.push({ status,ok:true,count:Array.isArray(payload)?payload.length:0 });
      if(Array.isArray(payload)) events.push(...payload);
      if(events.length) break;
    }catch(error){
      const message=String(error?.message||error);
      attempts.push({ status,ok:false,error:message });
      if(/429|rate/i.test(message)){
        cooldown=await writeCooldown(env);
        break;
      }
    }
  }
  return { events,attempts,cooldown,suppressed:false };
}
async function fetchBet365LivePayloads(env={},fixtures=[],fetchImpl=fetch){
  const apiKey=key(env);
  const catalog=await fetchLiveCatalog(env,fetchImpl);
  const payloads={};
  const matches=[];
  for(const fixture of fixtures){
    const fixtureId=fixture?.fixtureId;
    const matched=matchLiveEvent(fixture,catalog.events);
    if(!fixtureId||!matched.matched){ matches.push({ fixtureId,matched:false,reason:matched.reason,nearestCandidates:nearestLiveCandidates(fixture,catalog.events) }); continue; }
    try{
      const payload=await fetchJson(apiUrl('/odds',{ apiKey,eventId:matched.event.id,bookmakers:'Bet365' }),fetchImpl);
      payloads[String(fixtureId)]=payload;
      matches.push({ fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:true });
    }catch(error){ matches.push({ fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:false,reason:String(error?.message||error) }); }
  }
  return { payloads,diagnostics:{ provider:'odds-api-io-bet365-live',catalogEvents:catalog.events.length,catalogAttempts:catalog.attempts,cooldown:catalog.cooldown||null,suppressedByCooldown:catalog.suppressed===true,matches } };
}

module.exports={ BASE_URL,RATE_LIMIT_COOLDOWN_KEY,normalizeName,eventTeams,aliasTokens,contiguousMultiTokenAlias,conservativeTeamAlias,sameTeams,tokenSimilarity,candidateScore,nearestLiveCandidates,matchLiveEvent,readCooldown,writeCooldown,fetchLiveCatalog,fetchBet365LivePayloads };