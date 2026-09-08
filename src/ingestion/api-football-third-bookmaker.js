const { fromApiFootball } = require('./provider-adapters');
const { requestApiFootballRows } = require('../intelligence/api-football-backpressure');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');
const { resolveApiFootballBaseUrl } = require('./api-football-proxy-base-url');

const DEFAULT_API_BASE='https://v3.football.api-sports.io';
const MAX_KICKOFF_DELTA_MS=20*60*1000;
const MAX_THIRD_QUOTE_AGE_MS=15*60*1000;
const MAX_API_FOOTBALL_BOOKMAKERS=2;
const MAX_TARGETED_ODDS_PAGES=3;
const REQUIRED_SELECTIONS=Object.freeze(['home','draw','away']);
const DEFAULT_MARKET='match_winner';
const FIXTURE_CYCLE_CACHE=new WeakMap();
const AGE_BUCKETS=Object.freeze([[MAX_THIRD_QUOTE_AGE_MS,'fresh_0_15m'],[60*60*1000,'stale_15m_1h'],[4*60*60*1000,'stale_1h_4h'],[Infinity,'stale_4h_plus']]);
function ageBucket(ageMs){if(!Number.isFinite(ageMs)||ageMs<0)return'unknown';for(const[maxMs,label] of AGE_BUCKETS)if(ageMs<=maxMs)return label;return'stale_4h_plus';}
function clean(value){return String(value??'').trim();}
function dateMs(value){const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:null;}
function legacyApiBase(env={}){const configured=clean(env.BETPRO_API_FOOTBALL_URL);if(!configured)return DEFAULT_API_BASE;try{const url=new URL(configured);return `${url.protocol}//${url.host}`;}catch{return DEFAULT_API_BASE;}}
function apiBase(env={}){return resolveApiFootballBaseUrl(env,legacyApiBase(env));}
function apiUrl(base,path,params={}){const url=new URL(path,`${base}/`);for(const [key,value] of Object.entries(params))if(value!==undefined&&value!==null&&value!=='')url.searchParams.set(key,String(value));return url.toString();}
function canonicalTeam(value){return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|cf|sc|afc|club|football|futbol|fk|pfc|ac|cd)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function oneEditApart(left,right){const a=clean(left),b=clean(right);if(a===b)return true;if(Math.abs(a.length-b.length)>1||Math.min(a.length,b.length)<4)return false;if(a.length===b.length){let differences=0;for(let i=0;i<a.length;i+=1){if(a[i]!==b[i]&&++differences>1)return false;}return differences===1;}const shorter=a.length<b.length?a:b,longer=a.length<b.length?b:a;let i=0,j=0,skips=0;while(i<shorter.length&&j<longer.length){if(shorter[i]===longer[j]){i+=1;j+=1;continue;}if(++skips>1)return false;j+=1;}return true;}
function teamCompatible(left,right){const a=canonicalTeam(left),b=canonicalTeam(right);if(!a||!b)return false;if(a===b)return true;const aTokens=a.split(' ').filter(Boolean),bTokens=b.split(' ').filter(Boolean),smaller=aTokens.length<=bTokens.length?aTokens:bTokens,largerTokens=aTokens.length<=bTokens.length?bTokens:aTokens,larger=new Set(largerTokens),distinctive=smaller.filter(token=>token.length>=5);if(distinctive.length>0&&smaller.every(token=>larger.has(token)))return true;if(aTokens.length!==bTokens.length)return false;let exactTokens=0;for(let i=0;i<aTokens.length;i+=1){if(aTokens[i]===bTokens[i]){exactTokens+=1;continue;}if(!oneEditApart(aTokens[i],bTokens[i]))return false;}return exactTokens>0||aTokens.length===1;}
function fixtureHome(row={}){return clean(row?.teams?.home?.name||row?.homeTeam||row?.home);}
function fixtureAway(row={}){return clean(row?.teams?.away?.name||row?.awayTeam||row?.away);}
function fixtureKickoff(row={}){return dateMs(row?.fixture?.date||row?.startsAt||row?.kickoff||row?.startTime);}
function eventHome(event={}){return clean(event.homeTeam||event.home);}
function eventAway(event={}){return clean(event.awayTeam||event.away);}
function eventKickoff(event={}){return dateMs(event.startsAt||event.kickoff||event.startTime||event.commenceTime);}
function exactFixtureMatch(event={},fixtures=[]){const kickoff=eventKickoff(event);if(!Number.isFinite(kickoff))return null;const matches=(Array.isArray(fixtures)?fixtures:[]).flatMap(row=>{const candidateKickoff=fixtureKickoff(row);if(!Number.isFinite(candidateKickoff)||Math.abs(candidateKickoff-kickoff)>MAX_KICKOFF_DELTA_MS)return[];if(!teamCompatible(eventHome(event),fixtureHome(row))||!teamCompatible(eventAway(event),fixtureAway(row)))return[];return[{row,deltaMs:Math.abs(candidateKickoff-kickoff)}];}).sort((a,b)=>a.deltaMs-b.deltaMs);return matches[0]?.row||null;}
async function requestJson(fetchImpl,url,apiKey){
  try{
    // returnPayload:true keeps the full API-Football envelope (paging included), not just the
    // extracted response rows -- the odds pagination loop below needs paging.total to know when a
    // real page is the last one instead of always retrying up to the hard cap.
    // lane:'prematch' -- this module's only real caller (odds-api-io-selected-consensus.js's
    // fetchApiFootballThirdBookmaker) is itself only reachable from feed-pipeline.js's real
    // PREMATCH cycle (verified: fetchSelectedBookmakerConsensus is invoked exclusively from
    // fetchOddsApiIoConsensusBatch, which enrichRawWithConsensus gates on source==='remote').
    const payload=await requestApiFootballRows({url,headers:{accept:'application/json','x-apisports-key':apiKey},fetchImpl,returnPayload:true,lane:'prematch'});
    return{ok:true,status:200,body:payload,detail:null,rateLimited:false};
  }catch(error){
    const detail=clean(error?.message||error),rateLimited=error?.rateLimited===true||/rate|too many requests/i.test(detail);
    return{ok:false,status:rateLimited?429:0,body:null,detail,rateLimited};
  }
}
function fixtureCycleStore(fetchImpl,nowMs){
  if(typeof fetchImpl!=='function')return null;
  const existing=FIXTURE_CYCLE_CACHE.get(fetchImpl);
  if(existing?.nowMs===nowMs)return existing.responses;
  const responses=new Map();
  FIXTURE_CYCLE_CACHE.set(fetchImpl,{nowMs,responses});
  return responses;
}
function marketRows(odds=[],market,line){return(Array.isArray(odds)?odds:[]).filter(row=>{if(clean(row?.market)!==market)return false;if(line!==null&&line!==undefined&&Number(row?.line)!==Number(line))return false;return true;});}
function completeBookmakerGroups(odds=[],excludedBookmakers=[],options={}){const excluded=new Set(excludedBookmakers.map(value=>canonicalBookmakerKey(value)).filter(Boolean)),groups=new Map(),nowMs=Number(options.nowMs),maxQuoteAgeMs=Number(options.maxQuoteAgeMs),enforceFreshness=Number.isFinite(nowMs)&&Number.isFinite(maxQuoteAgeMs),market=clean(options.market)||DEFAULT_MARKET,line=options.line===undefined?null:options.line,requiredSelections=Array.isArray(options.requiredSelections)&&options.requiredSelections.length?options.requiredSelections:REQUIRED_SELECTIONS;for(const row of marketRows(odds,market,line)){const name=clean(row?.bookmaker),key=canonicalBookmakerKey(name),selection=clean(row?.selection).toLowerCase();if(!name||excluded.has(key)||!requiredSelections.includes(selection)||!(Number(row?.decimalOdd)>1))continue;if(!groups.has(key))groups.set(key,{name,rows:new Map(),freshestAt:0,oldestAt:Number.MAX_SAFE_INTEGER});const group=groups.get(key),stamp=dateMs(row?.timestamp||row?.quoteTimestamp)||0;const previous=group.rows.get(selection),previousStamp=dateMs(previous?.timestamp||previous?.quoteTimestamp)||0;if(!previous||stamp>=previousStamp)group.rows.set(selection,row);group.freshestAt=Math.max(group.freshestAt,stamp);if(stamp>0)group.oldestAt=Math.min(group.oldestAt,stamp);}return[...groups.values()].flatMap(group=>{if(!requiredSelections.every(selection=>group.rows.has(selection)))return[];const timestamps=requiredSelections.map(selection=>dateMs(group.rows.get(selection)?.timestamp||group.rows.get(selection)?.quoteTimestamp)),validTimestamps=timestamps.every(Number.isFinite),maxObservedQuoteAgeMs=validTimestamps?Math.max(...timestamps.map(stamp=>nowMs-stamp)):null,minObservedQuoteAgeMs=validTimestamps?Math.min(...timestamps.map(stamp=>nowMs-stamp)):null,fresh=!enforceFreshness||(validTimestamps&&minObservedQuoteAgeMs>=0&&maxObservedQuoteAgeMs<=maxQuoteAgeMs);return[{...group,oldestAt:group.oldestAt===Number.MAX_SAFE_INTEGER?0:group.oldestAt,maxObservedQuoteAgeMs,minObservedQuoteAgeMs,fresh}];}).filter(group=>group.fresh).sort((a,b)=>b.freshestAt-a.freshestAt||a.name.localeCompare(b.name));}
function completeBookmakerDiagnostics(odds=[],excludedBookmakers=[],nowMs=Date.now(),options={}){const{market,line,requiredSelections}=options,groups=completeBookmakerGroups(odds,excludedBookmakers,{market,line,requiredSelections});const maxAge=Number.isFinite(Number(options.maxQuoteAgeMs))?Number(options.maxQuoteAgeMs):MAX_THIRD_QUOTE_AGE_MS;return groups.map(group=>({bookmaker:group.name,latestQuoteAt:group.freshestAt?new Date(group.freshestAt).toISOString():null,oldestQuoteAt:group.oldestAt?new Date(group.oldestAt).toISOString():null,maxQuoteAgeMs:group.oldestAt?nowMs-group.oldestAt:null,fresh:group.oldestAt>0&&nowMs-group.oldestAt>=0&&nowMs-group.oldestAt<=maxAge}));}
function rejectedQuoteDiagnostics(odds=[],excludedBookmakers=[],options={}){
  const excluded=new Set(excludedBookmakers.map(value=>canonicalBookmakerKey(value)).filter(Boolean)),market=clean(options.market)||DEFAULT_MARKET,line=options.line===undefined?null:options.line,requiredSelections=Array.isArray(options.requiredSelections)&&options.requiredSelections.length?options.requiredSelections:REQUIRED_SELECTIONS,nowMs=Number(options.nowMs),maxQuoteAgeMs=Number.isFinite(Number(options.maxQuoteAgeMs))?Number(options.maxQuoteAgeMs):MAX_THIRD_QUOTE_AGE_MS;
  const accepted=new Set(completeBookmakerGroups(odds,excludedBookmakers,options).map(group=>canonicalBookmakerKey(group.name)));
  const byBookmaker=new Map();
  for(const row of Array.isArray(odds)?odds:[]){const name=clean(row?.bookmaker);if(!name)continue;const key=canonicalBookmakerKey(name);if(!byBookmaker.has(key))byBookmaker.set(key,{name,matchingRows:[],anyRows:0});const entry=byBookmaker.get(key);entry.anyRows+=1;if(clean(row?.market)===market&&(line===null||line===undefined||Number(row?.line)===Number(line))&&Number(row?.decimalOdd)>1)entry.matchingRows.push(row);}
  return[...byBookmaker.values()].map(entry=>{
    const key=canonicalBookmakerKey(entry.name),freshestStamp=entry.matchingRows.reduce((max,row)=>Math.max(max,dateMs(row?.timestamp||row?.quoteTimestamp)||0),0),ageMs=freshestStamp&&Number.isFinite(nowMs)?nowMs-freshestStamp:null;
    let rejectionReason=null;
    if(accepted.has(key))rejectionReason=null;
    else if(excluded.has(key))rejectionReason='EXCLUDED_ALREADY_COUNTED';
    else if(!entry.matchingRows.length)rejectionReason='WRONG_MARKET_OR_LINE';
    else{const selectionsPresent=new Set(entry.matchingRows.map(row=>clean(row?.selection).toLowerCase()));if(!requiredSelections.every(selection=>selectionsPresent.has(selection)))rejectionReason='INCOMPLETE_SELECTIONS';else if(Number.isFinite(ageMs)&&ageMs>maxQuoteAgeMs)rejectionReason='STALE_QUOTE';else rejectionReason='REJECTED_OTHER';}
    return{bookmaker:entry.name,ageBucket:ageBucket(ageMs),exactIdentityMatch:entry.matchingRows.length>0&&requiredSelections.every(selection=>entry.matchingRows.some(row=>clean(row?.selection).toLowerCase()===selection)),rejectionReason};
  }).sort((a,b)=>a.bookmaker.localeCompare(b.bookmaker));
}
function mergeFixtureIntoOddsRow(oddsRow={},fixtureRow={}){return{...oddsRow,fixture:fixtureRow.fixture,teams:fixtureRow.teams,league:oddsRow.league||fixtureRow.league};}
function compactFixture(row={}){return{fixture:{id:row?.fixture?.id??null,date:row?.fixture?.date??null,status:row?.fixture?.status??null,venue:row?.fixture?.venue??null,referee:row?.fixture?.referee??null},league:row?.league??null,teams:row?.teams??null};}
function requiredAdditionalBookmakers(excludedBookmakers=[]){const existing=new Set(excludedBookmakers.map(value=>canonicalBookmakerKey(value)).filter(Boolean)).size;return Math.max(1,Math.min(MAX_API_FOOTBALL_BOOKMAKERS,3-existing));}
function normalizedOddsAcrossRows(normalized={}){return(Array.isArray(normalized?.events)?normalized.events:[]).flatMap(item=>Array.isArray(item?.odds)?item.odds:[]);}

async function fetchApiFootballThirdBookmaker(env={},fetchImpl=fetch,nowMs=Date.now(),event={},excludedBookmakers=[],marketSpec={}){
  const market=clean(marketSpec.market)||DEFAULT_MARKET,line=marketSpec.line===undefined?null:marketSpec.line,requiredSelections=Array.isArray(marketSpec.requiredSelections)&&marketSpec.requiredSelections.length?marketSpec.requiredSelections:REQUIRED_SELECTIONS;
  const apiKey=clean(env.BETPRO_API_FOOTBALL_KEY),base=apiBase(env),requiredBookmakers=requiredAdditionalBookmakers(excludedBookmakers),diagnostics={attempted:false,apiBase:base,market,line,fixtureDate:null,fixturesReceived:0,fixturesSource:null,fixtureMatched:false,fixtureId:null,oddsRowsReceived:0,oddsPagesRequested:0,bookmaker:null,bookmakers:[],requiredBookmakers,selectedBookmakers:0,quoteTimestamp:null,maxQuoteAgeMs:null,maxAllowedQuoteAgeMs:MAX_THIRD_QUOTE_AGE_MS,completeBookmakers:[],rejectedQuotes:[],rateLimited:false,backpressure:true,failures:[]};
  if(!apiKey){diagnostics.failures.push({stage:'CONFIGURATION',reason:'API_FOOTBALL_KEY_REQUIRED'});return{event:null,odds:[],diagnostics};}
  const kickoff=eventKickoff(event);if(!Number.isFinite(kickoff)){diagnostics.failures.push({stage:'FIXTURE_MATCH',reason:'VALID_KICKOFF_REQUIRED'});return{event:null,odds:[],diagnostics};}
  diagnostics.attempted=true;diagnostics.fixtureDate=new Date(kickoff).toISOString().slice(0,10);
  const fixtureUrl=apiUrl(base,'/fixtures',{date:diagnostics.fixtureDate,timezone:'UTC'}),cycleStore=fixtureCycleStore(fetchImpl,nowMs);
  let fixturesResponse=cycleStore?.get(fixtureUrl)||null;
  diagnostics.fixturesSource=fixturesResponse?'cycle_cache':'remote';
  if(!fixturesResponse){
    fixturesResponse=await requestJson(fetchImpl,fixtureUrl,apiKey);
    const fixtureRows=Array.isArray(fixturesResponse.body?.response)?fixturesResponse.body.response:[];
    if(fixturesResponse.ok&&fixtureRows.length>1)cycleStore?.set(fixtureUrl,fixturesResponse);
  }
  if(!fixturesResponse.ok){diagnostics.rateLimited=fixturesResponse.rateLimited;diagnostics.failures.push({stage:'FIXTURES',reason:fixturesResponse.rateLimited?'API_FOOTBALL_RATE_LIMITED':`API_FOOTBALL_FIXTURES_HTTP_${fixturesResponse.status||'UNKNOWN'}`,detail:fixturesResponse.detail||null});return{event:null,odds:[],diagnostics};}
  const fixtures=Array.isArray(fixturesResponse.body?.response)?fixturesResponse.body.response:[];diagnostics.fixturesReceived=fixtures.length;
  const matched=exactFixtureMatch(event,fixtures);if(!matched){diagnostics.failures.push({stage:'FIXTURE_MATCH',reason:'API_FOOTBALL_EXACT_FIXTURE_NOT_FOUND'});return{event:null,odds:[],diagnostics};}
  diagnostics.fixtureMatched=true;diagnostics.fixtureId=matched?.fixture?.id??null;if(!diagnostics.fixtureId){diagnostics.failures.push({stage:'FIXTURE_MATCH',reason:'API_FOOTBALL_FIXTURE_ID_REQUIRED'});return{event:null,odds:[],diagnostics};}
  const accumulatedRows=[];
  const groupOptions={nowMs,maxQuoteAgeMs:MAX_THIRD_QUOTE_AGE_MS,market,line,requiredSelections};
  for(let page=1;page<=MAX_TARGETED_ODDS_PAGES;page++){
    diagnostics.oddsPagesRequested++;
    const oddsResponse=await requestJson(fetchImpl,apiUrl(base,'/odds',{fixture:diagnostics.fixtureId,page}),apiKey);
    if(!oddsResponse.ok){diagnostics.rateLimited=oddsResponse.rateLimited;diagnostics.failures.push({stage:'ODDS',page,reason:oddsResponse.rateLimited?'API_FOOTBALL_RATE_LIMITED':`API_FOOTBALL_ODDS_HTTP_${oddsResponse.status||'UNKNOWN'}`,detail:oddsResponse.detail||null});return{event:null,odds:[],diagnostics};}
    const pageRows=Array.isArray(oddsResponse.body?.response)?oddsResponse.body.response:[];
    if(!pageRows.length)break;
    accumulatedRows.push(...pageRows);
    const pageNormalized=fromApiFootball({source:'api-football-third-bookmaker',fetchedAt:new Date(nowMs).toISOString(),response:accumulatedRows.map(row=>mergeFixtureIntoOddsRow(row,matched))}),pageOdds=normalizedOddsAcrossRows(pageNormalized);
    if(completeBookmakerGroups(pageOdds,excludedBookmakers,groupOptions).length>=requiredBookmakers)break;
    // Real evidence (issue #837): a genuinely single-page fixture (e.g. a stale-only quote that can
    // never satisfy freshness regardless of how many times it's re-requested) was being re-fetched up
    // to MAX_TARGETED_ODDS_PAGES times even though API-Football's own response already reports there is
    // no further page -- wasting real, rate-limited requests. Stop as soon as the provider's own
    // paging.total says this was the last real page; a missing/invalid paging.total (never observed on
    // a real API-Football response, but defensive here) leaves the existing hard-cap loop unchanged.
    const totalPages=Number(oddsResponse.body?.paging?.total);
    if(Number.isFinite(totalPages)&&totalPages>0&&page>=totalPages)break;
  }
  diagnostics.oddsRowsReceived=accumulatedRows.length;
  const normalized=fromApiFootball({source:'api-football-third-bookmaker',fetchedAt:new Date(nowMs).toISOString(),response:accumulatedRows.map(row=>mergeFixtureIntoOddsRow(row,matched))}),normalizedOdds=normalizedOddsAcrossRows(normalized);
  diagnostics.completeBookmakers=completeBookmakerDiagnostics(normalizedOdds,excludedBookmakers,nowMs,groupOptions);
  diagnostics.rejectedQuotes=rejectedQuoteDiagnostics(normalizedOdds,excludedBookmakers,groupOptions);
  const groups=completeBookmakerGroups(normalizedOdds,excludedBookmakers,groupOptions);
  if(groups.length<requiredBookmakers){const stale=diagnostics.completeBookmakers.some(item=>item.fresh===false);diagnostics.failures.push({stage:'ODDS',reason:groups.length===0&&stale?'API_FOOTBALL_THIRD_BOOKMAKER_QUOTES_STALE':'API_FOOTBALL_COMPLETE_BOOKMAKERS_INSUFFICIENT',requiredBookmakers,availableBookmakers:groups.map(group=>group.name)});return{event:null,odds:[],diagnostics};}
  const selected=groups.slice(0,requiredBookmakers),odds=selected.flatMap(group=>requiredSelections.map(selection=>({...group.rows.get(selection),sourceProvider:'api-football'})));
  diagnostics.bookmaker=selected[0].name;diagnostics.bookmakers=selected.map(group=>group.name);diagnostics.selectedBookmakers=selected.length;
  const oldest=Math.min(...selected.map(group=>group.oldestAt).filter(value=>value>0));diagnostics.quoteTimestamp=Number.isFinite(oldest)?new Date(oldest).toISOString():null;diagnostics.maxQuoteAgeMs=Math.max(...selected.map(group=>group.maxObservedQuoteAgeMs).filter(Number.isFinite));
  return{event:{...event,apiFootballFixture:compactFixture(matched),odds:[...(Array.isArray(event.odds)?event.odds:[]),...odds]},odds,diagnostics};
}

module.exports={DEFAULT_API_BASE,MAX_KICKOFF_DELTA_MS,MAX_THIRD_QUOTE_AGE_MS,MAX_API_FOOTBALL_BOOKMAKERS,MAX_TARGETED_ODDS_PAGES,REQUIRED_SELECTIONS,DEFAULT_MARKET,canonicalTeam,teamCompatible,exactFixtureMatch,requestJson,fixtureCycleStore,completeBookmakerGroups,completeBookmakerDiagnostics,rejectedQuoteDiagnostics,compactFixture,requiredAdditionalBookmakers,fetchApiFootballThirdBookmaker};