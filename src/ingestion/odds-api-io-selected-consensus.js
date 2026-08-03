const { fetchApiFootballThirdBookmaker } = require('./api-football-third-bookmaker');

const BASE_URL='https://api.odds-api.io/v3';
const MAX_SCAN_LIMIT=12;
const MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS=2;
const ACCOUNT_SELECTED_PEER_ALLOWLIST=Object.freeze(['Winamax FR','Unibet']);
const INSTALL_MARK=Symbol.for('betpro.oddsApiIoSelectedConsensusInstalled');
const RECOVERABLE_CONSENSUS_FAILURES=Object.freeze(new Set(['insufficient_bookmakers','bet365_missing','THIRD_BOOKMAKER_UNAVAILABLE','BET365_MISSING']));
function clean(value){return String(value??'').trim();}
function uniqueNames(values=[]){return [...new Map(values.map(clean).filter(Boolean).map(name=>[name.toLowerCase(),name])).values()];}
function collectNames(value,depth=0){
  if(depth>4||value===null||value===undefined)return [];
  if(typeof value==='string')return value.split(',').map(clean).filter(Boolean);
  if(Array.isArray(value))return value.flatMap(item=>{if(typeof item==='string')return[item];if(item&&typeof item==='object')return[item.name,item.bookmaker,item.label,item.slug].map(clean).filter(Boolean).concat(collectNames(item.bookmakers,depth+1));return[];});
  if(typeof value!=='object')return [];
  const nested=['bookmakers','selected','selectedBookmakers','data','items','result','results'].flatMap(key=>collectNames(value[key],depth+1));
  if(nested.length)return nested;
  return Object.entries(value).flatMap(([key,item])=>{if(item===true||item===1||item==='true')return[key];if(item&&typeof item==='object'&&(item.selected===true||item.active===true))return[item.name||item.bookmaker||key];return[];});
}
function extractSelectedBookmakers(payload){return uniqueNames(collectNames(payload));}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const [key,value] of Object.entries(params))if(value!==undefined&&value!==null&&value!=='')url.searchParams.set(key,value);return url.toString();}
async function readJson(response){try{return await response.json();}catch{return null;}}
async function requestJson(url,fetchImpl=fetch){const response=await fetchImpl(url,{headers:{accept:'application/json'}});return{ok:response?.ok===true,status:Number(response?.status||0),body:await readJson(response)};}
function selectedConsensusNames(requested=[],selected=[]){const selectedMap=new Map(selected.map(name=>[clean(name).toLowerCase(),clean(name)])),requestedAllowed=uniqueNames(requested).flatMap(name=>selectedMap.has(name.toLowerCase())?[selectedMap.get(name.toLowerCase())]:[]),governedSelectedPeers=ACCOUNT_SELECTED_PEER_ALLOWLIST.flatMap(name=>selectedMap.has(name.toLowerCase())?[selectedMap.get(name.toLowerCase())]:[]),allowed=uniqueNames([...requestedAllowed,...governedSelectedPeers]);if(!allowed.some(name=>name.toLowerCase()==='bet365')&&selectedMap.has('bet365'))allowed.unshift(selectedMap.get('bet365'));allowed.sort((a,b)=>(a.toLowerCase()==='bet365'?-1:b.toLowerCase()==='bet365'?1:0));return allowed;}
function bookmakerSet(odds=[],adapter=null){
  if(adapter?.completeBookmakersForMarket)return adapter.completeBookmakersForMarket(odds,'match_winner');
  return new Set(odds.filter(row=>clean(row?.market)==='match_winner').map(row=>clean(row?.bookmaker).toLowerCase()).filter(Boolean));
}
function allBookmakers(odds=[]){return [...new Set((Array.isArray(odds)?odds:[]).map(row=>clean(row?.bookmaker).toLowerCase()).filter(Boolean))];}
function anyBet365Coverage(adapter,odds=[]){return [...(adapter?.GOVERNED_PREMATCH_MARKETS||[])].some(market=>adapter.completeBookmakersForMarket(odds,market).has('bet365'));}
function failureReason(failure={}){return clean(failure.reason||failure.code||failure.detail);}
function shouldAttemptSelectedConsensusRecovery(feed={}){
  if(Array.isArray(feed?.events)&&feed.events.length)return false;
  if(feed?.discovery?.capabilityBlocked===true)return true;
  return (Array.isArray(feed?.discovery?.failures)?feed.discovery.failures:[]).some(failure=>RECOVERABLE_CONSENSUS_FAILURES.has(failureReason(failure)));
}
async function fetchSelectedBookmakerConsensus(adapter,env={},fetchImpl=fetch,nowMs=Date.now(),events=[],requestedBookmakers=[]){
  const apiKey=clean(env.BETPRO_ODDS_API_IO_KEY),candidates=Array.isArray(events)?events:[],requested=uniqueNames(requestedBookmakers);
  const discovery={attempted:true,selectedEndpointStatus:null,requestedBookmakers:requested,selectedBookmakers:[],usableBookmakers:[],governedSelectedPeerAllowlist:[...ACCOUNT_SELECTED_PEER_ALLOWLIST],candidatesReceived:candidates.length,candidatesExamined:0,eventsAccepted:0,acceptedMarket:null,rateLimited:false,capabilityBlocked:false,selectionInsufficient:false,thirdBookmakerRequired:false,apiFootballThirdSourceAttempts:0,apiFootballThirdBookmaker:null,apiFootballThirdBookmakers:[],failures:[]};
  if(!apiKey){discovery.capabilityBlocked=true;discovery.failures.push({reason:'provider_missing_env_BETPRO_ODDS_API_IO_KEY'});return{events:[],discovery};}
  const selectedResponse=await requestJson(apiUrl('/bookmakers/selected',{apiKey}),fetchImpl);discovery.selectedEndpointStatus=selectedResponse.status;
  if(!selectedResponse.ok){discovery.rateLimited=selectedResponse.status===429;discovery.capabilityBlocked=selectedResponse.status===401||selectedResponse.status===403;discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:`odds_api_io_http_${selectedResponse.status||'unknown'}`});return{events:[],discovery};}
  const selected=extractSelectedBookmakers(selectedResponse.body),usable=selectedConsensusNames(requested,selected);discovery.selectedBookmakers=selected;discovery.usableBookmakers=usable;
  if(!usable.some(name=>name.toLowerCase()==='bet365')||usable.length<2){discovery.selectionInsufficient=true;discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:'SELECTED_BOOKMAKERS_INSUFFICIENT',available:selected,usable,minimumSelectedRequired:2});return{events:[],discovery};}
  discovery.thirdBookmakerRequired=usable.length<3;
  const accepted=[];
  for(const event of candidates.slice(0,MAX_SCAN_LIMIT)){
    discovery.candidatesExamined++;
    const oddsResponse=await requestJson(apiUrl('/odds',{apiKey,eventId:event.id,bookmakers:usable.join(',')}),fetchImpl);
    if(!oddsResponse.ok){const reason=`odds_api_io_http_${oddsResponse.status||'unknown'}`;discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,reason,bookmakers:usable});if(oddsResponse.status===429){discovery.rateLimited=true;break;}if(oddsResponse.status===401||oddsResponse.status===403){discovery.capabilityBlocked=true;break;}continue;}
    const providerOdds=adapter.normalizeAllGovernedMarkets(event,oddsResponse.body,nowMs);
    let candidate={...event,odds:adapter.mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],providerOdds)};
    let consensus=adapter.governedConsensusMarket(candidate.odds);
    if(consensus){accepted.push({...candidate,consensusMarket:consensus.market,discardedMarketConsensus:adapter?.discardedMarketConsensus?.(candidate.odds,consensus.market,consensus.line??null)||[]});discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;break;}
    let matchWinnerBooks=bookmakerSet(candidate.odds,adapter);
    if(matchWinnerBooks.has('bet365')&&matchWinnerBooks.size<3&&discovery.apiFootballThirdSourceAttempts<MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS){
      discovery.apiFootballThirdSourceAttempts++;
      const third=await fetchApiFootballThirdBookmaker(env,fetchImpl,nowMs,candidate,[...matchWinnerBooks]);
      discovery.apiFootballThirdBookmaker=third.diagnostics;discovery.apiFootballThirdBookmakers.push({eventId:event.id||null,...third.diagnostics});
      if(third.event){candidate={...candidate,...third.event,odds:adapter.mergeConsensusOdds(candidate.odds,third.odds)};consensus=adapter.governedConsensusMarket(candidate.odds);if(consensus){accepted.push({...candidate,consensusMarket:consensus.market,discardedMarketConsensus:adapter?.discardedMarketConsensus?.(candidate.odds,consensus.market,consensus.line??null)||[]});discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;break;}}
      if(third.diagnostics?.rateLimited){discovery.rateLimited=true;break;}
      matchWinnerBooks=bookmakerSet(candidate.odds,adapter);
    }
    discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,reason:anyBet365Coverage(adapter,candidate.odds)?'THIRD_BOOKMAKER_UNAVAILABLE':'BET365_MISSING',bookmakersAvailable:allBookmakers(candidate.odds),matchWinnerBookmakers:[...matchWinnerBooks]});
  }
  if(!accepted.length&&discovery.thirdBookmakerRequired)discovery.selectionInsufficient=true;
  return{events:accepted,discovery};
}
function failedRecovery(error,candidateCount=0){return{attempted:true,selectedEndpointStatus:null,requestedBookmakers:[],selectedBookmakers:[],usableBookmakers:[],governedSelectedPeerAllowlist:[...ACCOUNT_SELECTED_PEER_ALLOWLIST],candidatesReceived:candidateCount,candidatesExamined:0,eventsAccepted:0,acceptedMarket:null,rateLimited:false,capabilityBlocked:false,selectionInsufficient:false,thirdBookmakerRequired:false,apiFootballThirdSourceAttempts:0,apiFootballThirdBookmaker:null,apiFootballThirdBookmakers:[],failures:[{stage:'SELECTED_BOOKMAKERS',reason:'SELECTED_BOOKMAKER_RECOVERY_FAILED',detail:clean(error?.message||error).slice(0,160)}]};}
function installSelectedConsensusRecovery(adapter){
  if(!adapter||adapter[INSTALL_MARK]===true)return adapter;
  const original=adapter.fetchOddsApiIoConsensusFeed;if(typeof original!=='function')return adapter;
  adapter.fetchOddsApiIoConsensusFeed=async function(env={},fetchImpl=fetch,nowMs=Date.now(),candidatesInput=null){
    const feed=await original.call(adapter,env,fetchImpl,nowMs,candidatesInput);
    if(!shouldAttemptSelectedConsensusRecovery(feed))return feed;
    const candidates=Array.isArray(candidatesInput)?candidatesInput:[];
    try{const recovery=await fetchSelectedBookmakerConsensus(adapter,env,fetchImpl,nowMs,candidates,feed.discovery.requestedBookmakers||[]);const mode=recovery.events.length?(recovery.discovery.apiFootballThirdSourceAttempts>0?'cross_provider_three_bookmaker_consensus':'account_selected_multi_bookmaker_consensus'):feed.discovery.mode;return{...feed,events:recovery.events,discovery:{...feed.discovery,selectedBookmakerConsensus:recovery.discovery,eventsAccepted:recovery.events.length,capabilityBlocked:recovery.events.length?false:feed.discovery.capabilityBlocked,mode,recoveryTriggeredBy:feed.discovery.capabilityBlocked===true?'capability_blocked':'insufficient_bookmakers'}};}catch(error){return{...feed,discovery:{...feed.discovery,selectedBookmakerConsensus:failedRecovery(error,candidates.length),recoveryTriggeredBy:feed.discovery.capabilityBlocked===true?'capability_blocked':'insufficient_bookmakers'}};}
  };
  Object.defineProperty(adapter,INSTALL_MARK,{value:true,enumerable:false});return adapter;
}
module.exports={BASE_URL,MAX_SCAN_LIMIT,MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,ACCOUNT_SELECTED_PEER_ALLOWLIST,RECOVERABLE_CONSENSUS_FAILURES,collectNames,extractSelectedBookmakers,selectedConsensusNames,bookmakerSet,allBookmakers,anyBet365Coverage,failureReason,shouldAttemptSelectedConsensusRecovery,fetchSelectedBookmakerConsensus,installSelectedConsensusRecovery};