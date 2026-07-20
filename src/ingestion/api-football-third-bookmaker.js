const { fromApiFootball } = require('./provider-adapters');

const DEFAULT_API_BASE='https://v3.football.api-sports.io';
const MAX_KICKOFF_DELTA_MS=20*60*1000;
const MAX_THIRD_QUOTE_AGE_MS=15*60*1000;
const MAX_ADDITIONAL_BOOKMAKERS=2;
const REQUIRED_SELECTIONS=Object.freeze(['home','draw','away']);
function clean(value){return String(value??'').trim();}
function dateMs(value){const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:null;}
function apiBase(env={}){
  const configured=clean(env.BETPRO_API_FOOTBALL_URL);
  if(!configured)return DEFAULT_API_BASE;
  try{const url=new URL(configured);return `${url.protocol}//${url.host}`;}catch{return DEFAULT_API_BASE;}
}
function apiUrl(base,path,params={}){const url=new URL(path,`${base}/`);for(const [key,value] of Object.entries(params))if(value!==undefined&&value!==null&&value!=='')url.searchParams.set(key,String(value));return url.toString();}
function canonicalTeam(value){return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|cf|sc|afc|club|football|futbol|fk|pfc|ac|cd)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function teamCompatible(left,right){
  const a=canonicalTeam(left),b=canonicalTeam(right);
  if(!a||!b)return false;
  if(a===b)return true;
  const aTokens=a.split(' ').filter(Boolean),bTokens=b.split(' ').filter(Boolean),smaller=aTokens.length<=bTokens.length?aTokens:bTokens,larger=new Set(aTokens.length<=bTokens.length?bTokens:aTokens),distinctive=smaller.filter(token=>token.length>=5);
  return distinctive.length>0&&smaller.every(token=>larger.has(token));
}
function fixtureHome(row={}){return clean(row?.teams?.home?.name||row?.homeTeam||row?.home);}
function fixtureAway(row={}){return clean(row?.teams?.away?.name||row?.awayTeam||row?.away);}
function fixtureKickoff(row={}){return dateMs(row?.fixture?.date||row?.startsAt||row?.kickoff||row?.startTime);}
function eventHome(event={}){return clean(event.homeTeam||event.home);}
function eventAway(event={}){return clean(event.awayTeam||event.away);}
function eventKickoff(event={}){return dateMs(event.startsAt||event.kickoff||event.startTime||event.commenceTime);}
function exactFixtureMatch(event={},fixtures=[]){
  const kickoff=eventKickoff(event);
  if(!Number.isFinite(kickoff))return null;
  const matches=(Array.isArray(fixtures)?fixtures:[]).flatMap(row=>{
    const candidateKickoff=fixtureKickoff(row);
    if(!Number.isFinite(candidateKickoff)||Math.abs(candidateKickoff-kickoff)>MAX_KICKOFF_DELTA_MS)return[];
    if(!teamCompatible(eventHome(event),fixtureHome(row))||!teamCompatible(eventAway(event),fixtureAway(row)))return[];
    return[{row,deltaMs:Math.abs(candidateKickoff-kickoff)}];
  }).sort((a,b)=>a.deltaMs-b.deltaMs);
  return matches[0]?.row||null;
}
function errorText(body){
  const errors=body?.errors;
  if(typeof errors==='string')return clean(errors);
  if(errors&&typeof errors==='object')return Object.values(errors).flat().map(clean).filter(Boolean).join(' | ');
  return clean(body?.message||body?.error);
}
async function requestJson(fetchImpl,url,apiKey){
  const response=await fetchImpl(url,{headers:{accept:'application/json','x-apisports-key':apiKey}});
  let body=null;try{body=await response.json();}catch{}
  const detail=errorText(body),rateLimited=Number(response?.status)===429||/rate|too many requests/i.test(detail);
  return{ok:response?.ok===true&&!detail,status:Number(response?.status||0),body,detail,rateLimited};
}
function completeBookmakerGroups(odds=[],excludedBookmakers=[],options={}){
  const excluded=new Set(excludedBookmakers.map(value=>clean(value).toLowerCase()).filter(Boolean)),groups=new Map(),nowMs=Number(options.nowMs),maxQuoteAgeMs=Number(options.maxQuoteAgeMs),enforceFreshness=Number.isFinite(nowMs)&&Number.isFinite(maxQuoteAgeMs);
  for(const row of Array.isArray(odds)?odds:[]){
    if(clean(row?.market)!=='match_winner')continue;
    const name=clean(row?.bookmaker),key=name.toLowerCase(),selection=clean(row?.selection).toLowerCase();
    if(!name||excluded.has(key)||!REQUIRED_SELECTIONS.includes(selection)||!(Number(row?.decimalOdd)>1))continue;
    if(!groups.has(key))groups.set(key,{name,rows:new Map(),freshestAt:0,oldestAt:Number.MAX_SAFE_INTEGER});
    const group=groups.get(key),stamp=dateMs(row?.timestamp||row?.quoteTimestamp)||0;
    const previous=group.rows.get(selection),previousStamp=dateMs(previous?.timestamp||previous?.quoteTimestamp)||0;
    if(!previous||stamp>=previousStamp)group.rows.set(selection,row);
    group.freshestAt=Math.max(group.freshestAt,stamp);
    if(stamp>0)group.oldestAt=Math.min(group.oldestAt,stamp);
  }
  return [...groups.values()].flatMap(group=>{
    if(!REQUIRED_SELECTIONS.every(selection=>group.rows.has(selection)))return[];
    const timestamps=REQUIRED_SELECTIONS.map(selection=>dateMs(group.rows.get(selection)?.timestamp||group.rows.get(selection)?.quoteTimestamp)),validTimestamps=timestamps.every(Number.isFinite),maxObservedQuoteAgeMs=validTimestamps?Math.max(...timestamps.map(stamp=>nowMs-stamp)):null,minObservedQuoteAgeMs=validTimestamps?Math.min(...timestamps.map(stamp=>nowMs-stamp)):null,fresh=!enforceFreshness||(validTimestamps&&minObservedQuoteAgeMs>=0&&maxObservedQuoteAgeMs<=maxQuoteAgeMs);
    return[{...group,oldestAt:group.oldestAt===Number.MAX_SAFE_INTEGER?0:group.oldestAt,maxObservedQuoteAgeMs,minObservedQuoteAgeMs,fresh}];
  }).filter(group=>group.fresh).sort((a,b)=>b.freshestAt-a.freshestAt||a.name.localeCompare(b.name));
}
function completeBookmakerDiagnostics(odds=[],excludedBookmakers=[],nowMs=Date.now()){
  const groups=completeBookmakerGroups(odds,excludedBookmakers);
  return groups.map(group=>({bookmaker:group.name,latestQuoteAt:group.freshestAt?new Date(group.freshestAt).toISOString():null,oldestQuoteAt:group.oldestAt?new Date(group.oldestAt).toISOString():null,maxQuoteAgeMs:group.oldestAt?nowMs-group.oldestAt:null,fresh:group.oldestAt>0&&nowMs-group.oldestAt>=0&&nowMs-group.oldestAt<=MAX_THIRD_QUOTE_AGE_MS}));
}
function requestedAdditionalBookmakers(options={}){
  const parsed=Math.floor(Number(options.requiredBookmakers||1));
  return Math.max(1,Math.min(MAX_ADDITIONAL_BOOKMAKERS,Number.isFinite(parsed)?parsed:1));
}
function mergeFixtureIntoOddsRow(oddsRow={},fixtureRow={}){
  return{...oddsRow,fixture:fixtureRow.fixture,teams:fixtureRow.teams,league:oddsRow.league||fixtureRow.league};
}
function compactFixture(row={}){
  return{fixture:{id:row?.fixture?.id??null,date:row?.fixture?.date??null,status:row?.fixture?.status??null,venue:row?.fixture?.venue??null,referee:row?.fixture?.referee??null},league:row?.league??null,teams:row?.teams??null};
}

async function fetchApiFootballThirdBookmaker(env={},fetchImpl=fetch,nowMs=Date.now(),event={},excludedBookmakers=[],options={}){
  const requiredBookmakers=requestedAdditionalBookmakers(options),apiKey=clean(env.BETPRO_API_FOOTBALL_KEY),base=apiBase(env),diagnostics={attempted:false,apiBase:base,fixtureDate:null,fixturesReceived:0,fixtureMatched:false,fixtureId:null,oddsRowsReceived:0,requiredBookmakers,bookmakersReturned:0,bookmaker:null,bookmakers:[],quoteTimestamp:null,maxQuoteAgeMs:null,maxAllowedQuoteAgeMs:MAX_THIRD_QUOTE_AGE_MS,completeBookmakers:[],rateLimited:false,failures:[]};
  if(!apiKey){diagnostics.failures.push({stage:'CONFIGURATION',reason:'API_FOOTBALL_KEY_REQUIRED'});return{event:null,odds:[],diagnostics};}
  const kickoff=eventKickoff(event);
  if(!Number.isFinite(kickoff)){diagnostics.failures.push({stage:'FIXTURE_MATCH',reason:'VALID_KICKOFF_REQUIRED'});return{event:null,odds:[],diagnostics};}
  diagnostics.attempted=true;
  diagnostics.fixtureDate=new Date(kickoff).toISOString().slice(0,10);
  const fixturesResponse=await requestJson(fetchImpl,apiUrl(base,'/fixtures',{date:diagnostics.fixtureDate,timezone:'UTC'}),apiKey);
  if(!fixturesResponse.ok){diagnostics.rateLimited=fixturesResponse.rateLimited;diagnostics.failures.push({stage:'FIXTURES',reason:fixturesResponse.rateLimited?'API_FOOTBALL_RATE_LIMITED':`API_FOOTBALL_FIXTURES_HTTP_${fixturesResponse.status||'UNKNOWN'}`,detail:fixturesResponse.detail||null});return{event:null,odds:[],diagnostics};}
  const fixtures=Array.isArray(fixturesResponse.body?.response)?fixturesResponse.body.response:[];
  diagnostics.fixturesReceived=fixtures.length;
  const matched=exactFixtureMatch(event,fixtures);
  if(!matched){diagnostics.failures.push({stage:'FIXTURE_MATCH',reason:'API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND'});return{event:null,odds:[],diagnostics};}
  diagnostics.fixtureMatched=true;
  diagnostics.fixtureId=matched?.fixture?.id??null;
  if(!diagnostics.fixtureId){diagnostics.failures.push({stage:'FIXTURE_MATCH',reason:'API_FOOTBALL_FIXTURE_ID_REQUIRED'});return{event:null,odds:[],diagnostics};}
  const oddsResponse=await requestJson(fetchImpl,apiUrl(base,'/odds',{fixture:diagnostics.fixtureId,page:1}),apiKey);
  if(!oddsResponse.ok){diagnostics.rateLimited=oddsResponse.rateLimited;diagnostics.failures.push({stage:'ODDS',reason:oddsResponse.rateLimited?'API_FOOTBALL_RATE_LIMITED':`API_FOOTBALL_ODDS_HTTP_${oddsResponse.status||'UNKNOWN'}`,detail:oddsResponse.detail||null});return{event:null,odds:[],diagnostics};}
  const rows=Array.isArray(oddsResponse.body?.response)?oddsResponse.body.response:[];
  diagnostics.oddsRowsReceived=rows.length;
  const normalized=fromApiFootball({source:'api-football-third-bookmaker',fetchedAt:new Date(nowMs).toISOString(),response:rows.map(row=>mergeFixtureIntoOddsRow(row,matched))}),normalizedOdds=normalized.events?.[0]?.odds||[];
  diagnostics.completeBookmakers=completeBookmakerDiagnostics(normalizedOdds,excludedBookmakers,nowMs);
  const groups=completeBookmakerGroups(normalizedOdds,excludedBookmakers,{nowMs,maxQuoteAgeMs:MAX_THIRD_QUOTE_AGE_MS});
  if(groups.length<requiredBookmakers){
    const stale=diagnostics.completeBookmakers.some(item=>item.fresh===false);
    diagnostics.failures.push({stage:'ODDS',reason:stale?'API_FOOTBALL_THIRD_BOOKMAKER_QUOTES_STALE':'API_FOOTBALL_ADDITIONAL_BOOKMAKERS_INSUFFICIENT',requiredBookmakers,availableFreshBookmakers:groups.length});
    return{event:null,odds:[],diagnostics};
  }
  const selected=groups.slice(0,requiredBookmakers),odds=selected.flatMap(group=>REQUIRED_SELECTIONS.map(selection=>group.rows.get(selection))),oldestAt=Math.min(...selected.map(group=>group.oldestAt).filter(value=>value>0)),maxQuoteAgeMs=Math.max(...selected.map(group=>Number(group.maxObservedQuoteAgeMs)||0));
  diagnostics.bookmaker=selected[0].name;
  diagnostics.bookmakers=selected.map(group=>group.name);
  diagnostics.bookmakersReturned=selected.length;
  diagnostics.quoteTimestamp=Number.isFinite(oldestAt)?new Date(oldestAt).toISOString():null;
  diagnostics.maxQuoteAgeMs=maxQuoteAgeMs;
  return{event:{...event,apiFootballFixture:compactFixture(matched),odds:[...(Array.isArray(event.odds)?event.odds:[]),...odds]},odds,diagnostics};
}

module.exports={DEFAULT_API_BASE,MAX_KICKOFF_DELTA_MS,MAX_THIRD_QUOTE_AGE_MS,MAX_ADDITIONAL_BOOKMAKERS,REQUIRED_SELECTIONS,canonicalTeam,teamCompatible,exactFixtureMatch,completeBookmakerGroups,completeBookmakerDiagnostics,requestedAdditionalBookmakers,compactFixture,fetchApiFootballThirdBookmaker};
