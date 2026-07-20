const { fetchApiFootballThirdBookmaker } = require('./api-football-third-bookmaker');

const BASE_URL='https://api.odds-api.io/v3';
const MAX_SCAN_LIMIT=12;
const MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS=2;
const ACCOUNT_SELECTED_PEER_ALLOWLIST=Object.freeze(['Winamax FR']);
const INSTALL_MARK=Symbol.for('betpro.oddsApiIoSelectedConsensusInstalled');
function clean(value){return String(value??'').trim();}
function uniqueNames(values=[]){return [...new Map(values.map(clean).filter(Boolean).map(name=>[name.toLowerCase(),name])).values()];}
function collectNames(value,depth=0){
  if(depth>4||value===null||value===undefined)return [];
  if(typeof value==='string')return value.split(',').map(clean).filter(Boolean);
  if(Array.isArray(value))return value.flatMap(item=>{
    if(typeof item==='string')return [item];
    if(item&&typeof item==='object')return [item.name,item.bookmaker,item.label,item.slug].map(clean).filter(Boolean).concat(collectNames(item.bookmakers,depth+1));
    return [];
  });
  if(typeof value!=='object')return [];
  const nested=['bookmakers','selected','selectedBookmakers','data','items','result','results'].flatMap(key=>collectNames(value[key],depth+1));
  if(nested.length)return nested;
  return Object.entries(value).flatMap(([key,item])=>{
    if(item===true||item===1||item==='true')return [key];
    if(item&&typeof item==='object'&&(item.selected===true||item.active===true))return [item.name||item.bookmaker||key];
    return [];
  });
}
function extractSelectedBookmakers(payload){return uniqueNames(collectNames(payload));}
function apiUrl(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const [key,value] of Object.entries(params))if(value!==undefined&&value!==null&&value!=='')url.searchParams.set(key,value);return url.toString();}
async function readJson(response){try{return await response.json();}catch{return null;}}
async function requestJson(url,fetchImpl=fetch){const response=await fetchImpl(url,{headers:{accept:'application/json'}});return {ok:response?.ok===true,status:Number(response?.status||0),body:await readJson(response)};}
function selectedConsensusNames(requested=[],selected=[]){
  const selectedMap=new Map(selected.map(name=>[clean(name).toLowerCase(),clean(name)]));
  const requestedAllowed=uniqueNames(requested).flatMap(name=>selectedMap.has(name.toLowerCase())?[selectedMap.get(name.toLowerCase())]:[]);
  const governedSelectedPeers=ACCOUNT_SELECTED_PEER_ALLOWLIST.flatMap(name=>selectedMap.has(name.toLowerCase())?[selectedMap.get(name.toLowerCase())]:[]);
  const allowed=uniqueNames([...requestedAllowed,...governedSelectedPeers]);
  if(!allowed.some(name=>name.toLowerCase()==='bet365')&&selectedMap.has('bet365'))allowed.unshift(selectedMap.get('bet365'));
  allowed.sort((a,b)=>(a.toLowerCase()==='bet365'?-1:b.toLowerCase()==='bet365'?1:0));
  return allowed;
}
function bookmakerSet(odds=[]){return new Set(odds.filter(row=>clean(row?.market)==='match_winner').map(row=>clean(row?.bookmaker).toLowerCase()).filter(Boolean));}
async function fetchSelectedBookmakerConsensus(adapter,env={},fetchImpl=fetch,nowMs=Date.now(),events=[],requestedBookmakers=[]){
  const apiKey=clean(env.BETPRO_ODDS_API_IO_KEY),candidates=Array.isArray(events)?events:[],requested=uniqueNames(requestedBookmakers);
  const discovery={attempted:true,selectedEndpointStatus:null,requestedBookmakers:requested,selectedBookmakers:[],usableBookmakers:[],governedSelectedPeerAllowlist:[...ACCOUNT_SELECTED_PEER_ALLOWLIST],candidatesReceived:candidates.length,candidatesExamined:0,eventsAccepted:0,rateLimited:false,capabilityBlocked:false,selectionInsufficient:false,thirdBookmakerRequired:false,additionalBookmakersRequired:0,apiFootballThirdSourceAttempts:0,apiFootballThirdBookmaker:null,apiFootballThirdBookmakers:[],failures:[]};
  if(!apiKey){discovery.capabilityBlocked=true;discovery.failures.push({reason:'provider_missing_env_BETPRO_ODDS_API_IO_KEY'});return{events:[],discovery};}
  const selectedResponse=await requestJson(apiUrl('/bookmakers/selected',{apiKey}),fetchImpl);
  discovery.selectedEndpointStatus=selectedResponse.status;
  if(!selectedResponse.ok){
    discovery.rateLimited=selectedResponse.status===429;
    discovery.capabilityBlocked=selectedResponse.status===401||selectedResponse.status===403;
    discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:`odds_api_io_http_${selectedResponse.status||'unknown'}`});
    return {events:[],discovery};
  }
  const selected=extractSelectedBookmakers(selectedResponse.body),usable=selectedConsensusNames(requested,selected);
  discovery.selectedBookmakers=selected;discovery.usableBookmakers=usable;
  if(!usable.some(name=>name.toLowerCase()==='bet365')){
    discovery.selectionInsufficient=true;
    discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:'BET365_NOT_SELECTED',available:selected,usable,minimumSelectedRequired:1});
    return {events:[],discovery};
  }
  discovery.thirdBookmakerRequired=usable.length<3;
  if(discovery.thirdBookmakerRequired&&!clean(env.BETPRO_API_FOOTBALL_KEY)){
    discovery.selectionInsufficient=true;
    discovery.additionalBookmakersRequired=Math.max(1,3-usable.length);
    discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:'API_FOOTBALL_KEY_REQUIRED_FOR_ADDITIONAL_BOOKMAKERS',available:selected,usable,additionalBookmakersRequired:discovery.additionalBookmakersRequired});
    return {events:[],discovery};
  }
  const accepted=[];
  for(const event of candidates.slice(0,MAX_SCAN_LIMIT)){
    discovery.candidatesExamined++;
    const oddsResponse=await requestJson(apiUrl('/odds',{apiKey,eventId:event.id,bookmakers:usable.join(',')}),fetchImpl);
    if(!oddsResponse.ok){
      const reason=`odds_api_io_http_${oddsResponse.status||'unknown'}`;
      discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,reason,bookmakers:usable});
      if(oddsResponse.status===429){discovery.rateLimited=true;break;}
      if(oddsResponse.status===401||oddsResponse.status===403){discovery.capabilityBlocked=true;break;}
      continue;
    }
    const providerOdds=adapter.mergeConsensusOdds(adapter.normalizeAllMoneylines(event,oddsResponse.body,nowMs),adapter.normalizeBet365Markets(event,oddsResponse.body,nowMs));
    let candidate={...event,odds:adapter.mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],providerOdds)},books=bookmakerSet(candidate.odds);
    if(books.has('bet365')&&books.size>=3){accepted.push(candidate);discovery.eventsAccepted=1;break;}
    if(books.has('bet365')&&books.size<3&&discovery.apiFootballThirdSourceAttempts<MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS){
      const requiredBookmakers=Math.max(1,3-books.size);
      discovery.additionalBookmakersRequired=Math.max(discovery.additionalBookmakersRequired,requiredBookmakers);
      discovery.apiFootballThirdSourceAttempts++;
      const third=await fetchApiFootballThirdBookmaker(env,fetchImpl,nowMs,candidate,[...books],{requiredBookmakers});
      discovery.apiFootballThirdBookmaker=third.diagnostics;
      discovery.apiFootballThirdBookmakers.push({eventId:event.id||null,...third.diagnostics});
      if(third.event){
        candidate={...candidate,...third.event,odds:adapter.mergeConsensusOdds(candidate.odds,third.odds)};
        books=bookmakerSet(candidate.odds);
        if(books.has('bet365')&&books.size>=3){accepted.push(candidate);discovery.eventsAccepted=1;break;}
      }
      if(third.diagnostics?.rateLimited){discovery.rateLimited=true;break;}
    }
    discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,reason:books.has('bet365')?'ADDITIONAL_BOOKMAKERS_UNAVAILABLE':'BET365_MISSING',bookmakersAvailable:[...books],minimumBookmakersRequired:3});
  }
  if(!accepted.length&&discovery.thirdBookmakerRequired)discovery.selectionInsufficient=true;
  return {events:accepted,discovery};
}
function failedRecovery(error,candidateCount=0){
  return {attempted:true,selectedEndpointStatus:null,requestedBookmakers:[],selectedBookmakers:[],usableBookmakers:[],governedSelectedPeerAllowlist:[...ACCOUNT_SELECTED_PEER_ALLOWLIST],candidatesReceived:candidateCount,candidatesExamined:0,eventsAccepted:0,rateLimited:false,capabilityBlocked:false,selectionInsufficient:false,thirdBookmakerRequired:false,additionalBookmakersRequired:0,apiFootballThirdSourceAttempts:0,apiFootballThirdBookmaker:null,apiFootballThirdBookmakers:[],failures:[{stage:'SELECTED_BOOKMAKERS',reason:'SELECTED_BOOKMAKER_RECOVERY_FAILED',detail:clean(error?.message||error).slice(0,160)}]};
}
function installSelectedConsensusRecovery(adapter){
  if(!adapter||adapter[INSTALL_MARK]===true)return adapter;
  const original=adapter.fetchOddsApiIoConsensusFeed;
  if(typeof original!=='function')return adapter;
  adapter.fetchOddsApiIoConsensusFeed=async function(env={},fetchImpl=fetch,nowMs=Date.now(),candidatesInput=null){
    const feed=await original.call(adapter,env,fetchImpl,nowMs,candidatesInput);
    if(Array.isArray(feed?.events)&&feed.events.length)return feed;
    if(feed?.discovery?.capabilityBlocked!==true)return feed;
    const candidates=Array.isArray(candidatesInput)?candidatesInput:[];
    try{
      const recovery=await fetchSelectedBookmakerConsensus(adapter,env,fetchImpl,nowMs,candidates,feed.discovery.requestedBookmakers||[]);
      const mode=recovery.events.length
        ?(recovery.discovery.apiFootballThirdSourceAttempts>0?'cross_provider_three_bookmaker_consensus':'account_selected_multi_bookmaker_consensus')
        :feed.discovery.mode;
      return {...feed,events:recovery.events,discovery:{...feed.discovery,selectedBookmakerConsensus:recovery.discovery,eventsAccepted:recovery.events.length,capabilityBlocked:recovery.events.length?false:feed.discovery.capabilityBlocked,mode}};
    }catch(error){
      return {...feed,discovery:{...feed.discovery,selectedBookmakerConsensus:failedRecovery(error,candidates.length)}};
    }
  };
  Object.defineProperty(adapter,INSTALL_MARK,{value:true,enumerable:false});
  return adapter;
}
module.exports={BASE_URL,MAX_SCAN_LIMIT,MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,ACCOUNT_SELECTED_PEER_ALLOWLIST,collectNames,extractSelectedBookmakers,selectedConsensusNames,fetchSelectedBookmakerConsensus,installSelectedConsensusRecovery};
