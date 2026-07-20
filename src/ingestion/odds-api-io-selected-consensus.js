const BASE_URL='https://api.odds-api.io/v3';
const MAX_SCAN_LIMIT=12;
const REFERENCE_HANDOFF_TTL_MS=3*60*1000;
const INSTALL_MARK=Symbol.for('betpro.oddsApiIoSelectedConsensusInstalled');
let pendingEmbeddedReferenceFeed=null;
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
  const allowed=uniqueNames(requested).flatMap(name=>selectedMap.has(name.toLowerCase())?[selectedMap.get(name.toLowerCase())]:[]);
  if(!allowed.some(name=>name.toLowerCase()==='bet365')&&selectedMap.has('bet365'))allowed.unshift(selectedMap.get('bet365'));
  const result=uniqueNames(allowed);
  result.sort((a,b)=>(a.toLowerCase()==='bet365'?-1:b.toLowerCase()==='bet365'?1:0));
  return result;
}
function bookmakerSet(odds=[]){return new Set(odds.filter(row=>clean(row?.market)==='match_winner').map(row=>clean(row?.bookmaker).toLowerCase()).filter(Boolean));}
function hasBet365Odds(event={}){return (Array.isArray(event?.odds)?event.odds:[]).some(row=>clean(row?.bookmaker).toLowerCase()==='bet365'&&Number(row?.decimalOdd)>1&&clean(row?.timestamp||row?.quoteTimestamp));}
function stageEmbeddedBet365Feed(env={},events=[],nowMs=Date.now(),source='embedded_provider_feed'){
  const apiKey=clean(env.BETPRO_ODDS_API_IO_KEY),accepted=(Array.isArray(events)?events:[]).filter(hasBet365Odds);
  if(!apiKey||!accepted.length)return false;
  pendingEmbeddedReferenceFeed={apiKey,expiresAt:nowMs+REFERENCE_HANDOFF_TTL_MS,feed:{source,fetchedAt:new Date(nowMs).toISOString(),events:accepted,embeddedReferenceReuse:true}};
  return true;
}
function takeEmbeddedBet365Feed(env={},nowMs=Date.now()){
  const cached=pendingEmbeddedReferenceFeed;
  pendingEmbeddedReferenceFeed=null;
  if(!cached||cached.apiKey!==clean(env.BETPRO_ODDS_API_IO_KEY)||cached.expiresAt<nowMs)return null;
  return cached.feed;
}
async function fetchSelectedBookmakerConsensus(adapter,env={},fetchImpl=fetch,nowMs=Date.now(),events=[],requestedBookmakers=[]){
  const apiKey=clean(env.BETPRO_ODDS_API_IO_KEY),candidates=Array.isArray(events)?events:[],requested=uniqueNames(requestedBookmakers);
  const discovery={attempted:true,selectedEndpointStatus:null,requestedBookmakers:requested,selectedBookmakers:[],usableBookmakers:[],candidatesReceived:candidates.length,candidatesExamined:0,eventsAccepted:0,rateLimited:false,capabilityBlocked:false,selectionInsufficient:false,failures:[]};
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
  if(!usable.some(name=>name.toLowerCase()==='bet365')||usable.length<3){
    discovery.selectionInsufficient=true;
    discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:'SELECTED_BOOKMAKERS_INSUFFICIENT',available:selected,usable});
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
    const odds=adapter.mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],providerOdds),books=bookmakerSet(odds);
    if(books.has('bet365')&&books.size>=3){accepted.push({...event,odds});discovery.eventsAccepted=1;break;}
    discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,reason:books.has('bet365')?'INSUFFICIENT_BOOKMAKERS':'BET365_MISSING',bookmakersAvailable:[...books]});
  }
  return {events:accepted,discovery};
}
function failedRecovery(error,candidateCount=0){
  return {attempted:true,selectedEndpointStatus:null,requestedBookmakers:[],selectedBookmakers:[],usableBookmakers:[],candidatesReceived:candidateCount,candidatesExamined:0,eventsAccepted:0,rateLimited:false,capabilityBlocked:false,selectionInsufficient:false,failures:[{stage:'SELECTED_BOOKMAKERS',reason:'SELECTED_BOOKMAKER_RECOVERY_FAILED',detail:clean(error?.message||error).slice(0,160)}]};
}
function installSelectedConsensusRecovery(adapter){
  if(!adapter||adapter[INSTALL_MARK]===true)return adapter;
  const originalConsensus=adapter.fetchOddsApiIoConsensusFeed,originalPrematchFeed=adapter.fetchBet365PrematchFeed;
  if(typeof originalConsensus!=='function'||typeof originalPrematchFeed!=='function')return adapter;
  adapter.fetchOddsApiIoConsensusFeed=async function(env={},fetchImpl=fetch,nowMs=Date.now(),candidatesInput=null){
    const feed=await originalConsensus.call(adapter,env,fetchImpl,nowMs,candidatesInput);
    if(Array.isArray(feed?.events)&&feed.events.length)return feed;
    if(feed?.discovery?.capabilityBlocked!==true)return feed;
    const candidates=Array.isArray(candidatesInput)?candidatesInput:[];
    try{
      const recovery=await fetchSelectedBookmakerConsensus(adapter,env,fetchImpl,nowMs,candidates,feed.discovery.requestedBookmakers||[]);
      if(recovery.events.length)stageEmbeddedBet365Feed(env,recovery.events,nowMs,'odds-api-io-selected-consensus');
      return {...feed,events:recovery.events,discovery:{...feed.discovery,selectedBookmakerConsensus:recovery.discovery,eventsAccepted:recovery.events.length,capabilityBlocked:recovery.events.length?false:feed.discovery.capabilityBlocked,mode:recovery.events.length?'account_selected_multi_bookmaker_consensus':feed.discovery.mode}};
    }catch(error){
      return {...feed,discovery:{...feed.discovery,selectedBookmakerConsensus:failedRecovery(error,candidates.length)}};
    }
  };
  adapter.fetchBet365PrematchFeed=async function(env={},fetchImpl=fetch,nowMs=Date.now()){
    const embedded=takeEmbeddedBet365Feed(env,nowMs);
    if(embedded)return embedded;
    return originalPrematchFeed.call(adapter,env,fetchImpl,nowMs);
  };
  Object.defineProperty(adapter,INSTALL_MARK,{value:true,enumerable:false});
  return adapter;
}
module.exports={BASE_URL,MAX_SCAN_LIMIT,REFERENCE_HANDOFF_TTL_MS,collectNames,extractSelectedBookmakers,selectedConsensusNames,fetchSelectedBookmakerConsensus,stageEmbeddedBet365Feed,takeEmbeddedBet365Feed,installSelectedConsensusRecovery};