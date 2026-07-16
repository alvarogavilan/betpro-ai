const BASE_URL='https://api.odds-api.io/v3';
const DEFAULT_LIMIT=100;

function text(value){ return typeof value==='string' ? value.trim() : ''; }
function key(env={}){ const value=text(env.BETPRO_ODDS_API_IO_KEY); if(!value) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY'); return value; }
function normalizeName(value){ return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(fc|cf|sc|afc|club|deportivo|calcio)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim(); }
function eventTeams(event={}){ return { home:normalizeName(event.home || event.homeTeam || event.teams?.home?.name), away:normalizeName(event.away || event.awayTeam || event.teams?.away?.name) }; }
function apiUrl(path,params={}){ const url=new URL(`${BASE_URL}${path}`); for(const [name,value] of Object.entries(params)) if(value!==undefined&&value!==null&&value!=='') url.searchParams.set(name,value); return url.toString(); }
async function fetchJson(url,fetchImpl=fetch){ const response=await fetchImpl(url,{ headers:{ accept:'application/json' } }); if(!response?.ok) throw new Error(`odds_api_io_http_${response?.status||'unknown'}`); return response.json().catch(()=>{ throw new Error('odds_api_io_invalid_json'); }); }
function distinctiveTokens(value){ return normalizeName(value).split(' ').filter(token=>token.length>=5); }
function conservativeTeamAlias(left,right){
  const a=normalizeName(left),b=normalizeName(right);
  if(!a||!b) return false;
  if(a===b) return true;
  const shorter=a.length<=b.length?a:b;
  const longer=a.length<=b.length?b:a;
  const tokens=distinctiveTokens(shorter);
  return tokens.length>0 && tokens.every(token=>longer.split(' ').includes(token));
}
function sameTeams(left={},right={}){ const a=eventTeams(left),b=eventTeams(right); return conservativeTeamAlias(a.home,b.home)&&conservativeTeamAlias(a.away,b.away); }
function matchLiveEvent(fixture={},events=[]){ const matches=events.filter(event=>sameTeams(fixture,event)); if(matches.length===1) return { matched:true,event:matches[0],reason:null }; if(matches.length>1) return { matched:false,event:null,reason:'BET365_LIVE_EVENT_AMBIGUOUS' }; return { matched:false,event:null,reason:'BET365_LIVE_EVENT_NOT_FOUND' }; }
async function fetchLiveCatalog(env={},fetchImpl=fetch){
  const apiKey=key(env);
  const statuses=[...new Set([text(env.BETPRO_ODDS_API_IO_LIVE_STATUS)||'live','inplay'])];
  const events=[];
  const attempts=[];
  for(const status of statuses){
    try{
      const payload=await fetchJson(apiUrl('/events',{ apiKey,sport:'football',status,limit:Math.max(1,Math.min(250,Number(env.BETPRO_ODDS_API_IO_LIVE_EVENT_LIMIT||DEFAULT_LIMIT))) }),fetchImpl);
      attempts.push({ status,ok:true,count:Array.isArray(payload)?payload.length:0 });
      if(Array.isArray(payload)) events.push(...payload);
      if(events.length) break;
    }catch(error){ attempts.push({ status,ok:false,error:String(error?.message||error) }); }
  }
  return { events,attempts };
}
async function fetchBet365LivePayloads(env={},fixtures=[],fetchImpl=fetch){
  const apiKey=key(env);
  const catalog=await fetchLiveCatalog(env,fetchImpl);
  const payloads={};
  const matches=[];
  for(const fixture of fixtures){
    const fixtureId=fixture?.fixtureId;
    const matched=matchLiveEvent(fixture,catalog.events);
    if(!fixtureId||!matched.matched){ matches.push({ fixtureId,matched:false,reason:matched.reason }); continue; }
    try{
      const payload=await fetchJson(apiUrl('/odds',{ apiKey,eventId:matched.event.id,bookmakers:'Bet365' }),fetchImpl);
      payloads[String(fixtureId)]=payload;
      matches.push({ fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:true });
    }catch(error){ matches.push({ fixtureId,matched:true,eventId:String(matched.event.id),bet365Payload:false,reason:String(error?.message||error) }); }
  }
  return { payloads,diagnostics:{ provider:'odds-api-io-bet365-live',catalogEvents:catalog.events.length,catalogAttempts:catalog.attempts,matches } };
}

module.exports={ BASE_URL,normalizeName,eventTeams,distinctiveTokens,conservativeTeamAlias,sameTeams,matchLiveEvent,fetchLiveCatalog,fetchBet365LivePayloads };