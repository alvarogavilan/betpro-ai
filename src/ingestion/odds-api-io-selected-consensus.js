const { fetchApiFootballThirdBookmaker } = require('./api-football-third-bookmaker');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');

const BASE_URL='https://api.odds-api.io/v3';
const SELECTED_BOOKMAKERS_CACHE_KEY='provider:odds-api-io:selected-bookmakers:v1';
const SELECTED_BOOKMAKERS_FRESH_TTL_MS=10*60*1000;
const SELECTED_BOOKMAKERS_STALE_FALLBACK_TTL_MS=6*60*60*1000;
const MAX_SCAN_LIMIT=12;
const MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS=2;
// 2026-08-12 CEO architectural directive: BetPro already pays for API-Football (75,000
// req/day budget) but this ceiling previously matched odds-api.io's free-tier scarcity
// (4), meaning even a full governed cycle of MAX_SCAN_LIMIT candidates could only ever get
// a real API-Football Bet365 attempt for the first 4 -- the rest silently never got a
// chance at the paid provider at all. Raised to match MAX_SCAN_LIMIT so every candidate
// actually scanned this cycle gets a real attempt; still explicitly bounded (never
// unlimited) and still only ever consulted for candidates genuinely missing a third book.
const MAX_CONFIGURED_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS=12;
const ACCOUNT_SELECTED_PEER_ALLOWLIST=Object.freeze(['Winamax FR','Unibet']);
const INSTALL_MARK=Symbol.for('betpro.oddsApiIoSelectedConsensusInstalled');
const RECOVERABLE_CONSENSUS_FAILURES=Object.freeze(new Set(['insufficient_bookmakers','bet365_missing','THIRD_BOOKMAKER_UNAVAILABLE','BET365_MISSING']));
function clean(value){return String(value??'').trim();}
function uniqueNames(values=[]){return [...new Map(values.map(clean).filter(Boolean).map(name=>[name.toLowerCase(),name])).values()];}
function apiFootballThirdSourceAttemptLimit(env={}){const configured=Number(env.BETPRO_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS);if(!Number.isFinite(configured))return MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS;return Math.max(1,Math.min(MAX_CONFIGURED_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,Math.floor(configured)));}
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
function exactMarketKey(eventId,market,line,period='full_match'){return [clean(eventId).toLowerCase(),clean(market),clean(period),line===null||line===undefined?'':String(line)].join('|');}
function bookmakersByProviderFromOdds(odds=[],market,line=null){
  const byProvider=new Map(),seen=new Set();
  for(const row of Array.isArray(odds)?odds:[]){
    if(clean(row?.market)!==market)continue;
    if(line!==null&&line!==undefined&&Number(row?.line)!==Number(line))continue;
    const canonical=canonicalBookmakerKey(row?.bookmaker);if(!canonical)continue;
    const provider=clean(row?.sourceProvider)||'unknown';
    const dedupeKey=`${provider}|${canonical}`;if(seen.has(dedupeKey))continue;seen.add(dedupeKey);
    if(!byProvider.has(provider))byProvider.set(provider,new Set());
    byProvider.get(provider).add(canonical);
  }
  return Object.fromEntries([...byProvider.entries()].map(([provider,names])=>[provider,[...names].sort()]));
}
function canonicalDistinctBookmakerCount(bookmakersByProvider={}){return new Set(Object.values(bookmakersByProvider).flat()).size;}
function anyBet365Coverage(adapter,odds=[]){return [...(adapter?.GOVERNED_PREMATCH_MARKETS||[])].some(market=>adapter.completeBookmakersForMarket(odds,market).has('bet365'));}
function failureReason(failure={}){return clean(failure.reason||failure.code||failure.detail);}
function attemptContext(event={}){return{competition:clean(event.competition)||null,homeTeam:clean(event.homeTeam)||null,awayTeam:clean(event.awayTeam)||null,kickoffAt:event.startsAt||null};}
function ageSeconds(ageMs){return Number.isFinite(ageMs)?Math.max(0,Math.round(ageMs/1000)):null;}
const GOVERNED_MARKET_TO_API_FOOTBALL_MARKET=Object.freeze({both_teams_to_score:'btts',total_goals_over_2_5:'total_goals'});
const GOVERNED_MARKET_FIXED_LINE=Object.freeze({total_goals_over_2_5:2.5});
function marketNeedingThirdBookmaker(adapter,odds=[]){
  if(!adapter?.completeBookmakersForMarket||!adapter?.GOVERNED_PREMATCH_MARKETS)return null;
  for(const market of adapter.GOVERNED_PREMATCH_MARKETS){
    if(market==='match_winner')continue;
    if(adapter.LINE_GROUPED_MARKETS?.has?.(market)===true)continue;
    const books=adapter.completeBookmakersForMarket(odds,market);
    if(!books.has('bet365')||books.size!==2)continue;
    const requiredSelections=adapter.requiredSelectionsFor?.(market);
    if(!requiredSelections)continue;
    return{market,apiFootballMarket:GOVERNED_MARKET_TO_API_FOOTBALL_MARKET[market]||market,line:GOVERNED_MARKET_FIXED_LINE[market]??null,requiredSelections,existing:[...books]};
  }
  return null;
}
function shouldAttemptSelectedConsensusRecovery(feed={}){
  if(Array.isArray(feed?.events)&&feed.events.length)return false;
  if(feed?.discovery?.capabilityBlocked===true)return true;
  return (Array.isArray(feed?.discovery?.failures)?feed.discovery.failures:[]).some(failure=>RECOVERABLE_CONSENSUS_FAILURES.has(failureReason(failure)));
}
function selectedBookmakersStore(env={}){return env?.LIVE_KV||env?.BETPRO_MEMORY||null;}
async function readSelectedBookmakersCache(env={}){
  const store=selectedBookmakersStore(env);
  if(!store?.get)return null;
  try{
    const raw=await store.get(SELECTED_BOOKMAKERS_CACHE_KEY);
    const parsed=raw?JSON.parse(raw):null;
    return parsed&&Array.isArray(parsed.selected)&&Number.isFinite(Date.parse(parsed.fetchedAt||''))?parsed:null;
  }catch(_){return null;}
}
async function writeSelectedBookmakersCache(env={},selected=[],nowMs=Date.now()){
  const store=selectedBookmakersStore(env);
  if(!store?.put)return;
  try{await store.put(SELECTED_BOOKMAKERS_CACHE_KEY,JSON.stringify({fetchedAt:new Date(nowMs).toISOString(),selected}),{expirationTtl:Math.ceil(SELECTED_BOOKMAKERS_STALE_FALLBACK_TTL_MS/1000)});}catch(_){}
}
function usableCachedSelectedBookmakers(cached,nowMs=Date.now(),maxAgeMs=SELECTED_BOOKMAKERS_FRESH_TTL_MS){
  if(!cached)return null;
  const ageMs=nowMs-Date.parse(cached.fetchedAt||'');
  if(!Number.isFinite(ageMs)||ageMs<0||ageMs>maxAgeMs)return null;
  return cached.selected;
}
async function accountSelectedBookmakers(env,fetchImpl,nowMs,discovery){
  const cached=await readSelectedBookmakersCache(env);
  const fresh=usableCachedSelectedBookmakers(cached,nowMs,SELECTED_BOOKMAKERS_FRESH_TTL_MS);
  if(fresh){discovery.selectedEndpointStatus=200;discovery.selectedBookmakersSource='cache';return{ok:true,selected:fresh};}
  const selectedResponse=await requestJson(apiUrl('/bookmakers/selected',{apiKey:clean(env.BETPRO_ODDS_API_IO_KEY)}),fetchImpl);
  discovery.selectedEndpointStatus=selectedResponse.status;
  discovery.selectedBookmakersSource='live';
  if(!selectedResponse.ok){
    const stale=usableCachedSelectedBookmakers(cached,nowMs,SELECTED_BOOKMAKERS_STALE_FALLBACK_TTL_MS);
    if(stale&&selectedResponse.status===429){discovery.selectedBookmakersSource='stale_cache_after_rate_limit';return{ok:true,selected:stale};}
    return{ok:false,status:selectedResponse.status};
  }
  const selected=extractSelectedBookmakers(selectedResponse.body);
  await writeSelectedBookmakersCache(env,selected,nowMs);
  return{ok:true,selected};
}
function acceptedCandidate(adapter,event,candidate,consensus){
  const bookmakersByProvider=bookmakersByProviderFromOdds(candidate.odds,consensus.market,consensus.line??null);
  return {...candidate,consensusMarket:consensus.market,discardedMarketConsensus:adapter?.discardedMarketConsensus?.(candidate.odds,consensus.market,consensus.line??null)||[],bookmakersByProvider,canonicalDistinctBookmakers:canonicalDistinctBookmakerCount(bookmakersByProvider),exactMarketKey:exactMarketKey(event.id,consensus.market,consensus.line??null)};
}
function queueCandidateForThirdBookmaker(adapter,discovery,pending,event,candidate){
  const matchWinnerBooks=bookmakerSet(candidate.odds,adapter);
  const needsMatchWinnerThird=matchWinnerBooks.has('bet365')&&matchWinnerBooks.size<3;
  const otherMarketNeed=needsMatchWinnerThird?null:marketNeedingThirdBookmaker(adapter,candidate.odds);
  if(!needsMatchWinnerThird&&!otherMarketNeed){discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,...attemptContext(event),reason:anyBet365Coverage(adapter,candidate.odds)?'THIRD_BOOKMAKER_UNAVAILABLE':'BET365_MISSING',bookmakersAvailable:allBookmakers(candidate.odds),matchWinnerBookmakers:[...matchWinnerBooks]});return;}
  const existingBookmakerCount=needsMatchWinnerThird?matchWinnerBooks.size:2;
  pending.push({event,candidate,matchWinnerBooks,needsMatchWinnerThird,existingBookmakerCount});
}
function processOddsPayload(adapter,discovery,pending,accepted,event,oddsPayload,nowMs,requestMeta){
  discovery.candidatesExamined++;
  const providerOdds=adapter.normalizeAllGovernedMarkets(event,oddsPayload,nowMs);
  const candidate={...event,odds:adapter.mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],providerOdds)};
  const consensus=adapter.governedConsensusMarket(candidate.odds);
  if(consensus){accepted.push(acceptedCandidate(adapter,event,candidate,consensus));discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;return true;}
  queueCandidateForThirdBookmaker(adapter,discovery,pending,event,candidate);
  return false;
}
async function fetchSelectedBookmakerConsensus(adapter,env={},fetchImpl=fetch,nowMs=Date.now(),events=[],requestedBookmakers=[]){
  const apiKey=clean(env.BETPRO_ODDS_API_IO_KEY),candidates=Array.isArray(events)?events:[],requested=uniqueNames(requestedBookmakers),thirdSourceAttemptLimit=apiFootballThirdSourceAttemptLimit(env);
  const discovery={attempted:true,selectedEndpointStatus:null,selectedBookmakersSource:null,requestedBookmakers:requested,selectedBookmakers:[],usableBookmakers:[],governedSelectedPeerAllowlist:[...ACCOUNT_SELECTED_PEER_ALLOWLIST],candidatesReceived:candidates.length,candidatesExamined:0,eventsAccepted:0,acceptedMarket:null,rateLimited:false,capabilityBlocked:false,selectionInsufficient:false,thirdBookmakerRequired:false,apiFootballThirdSourceAttemptLimit:thirdSourceAttemptLimit,apiFootballThirdSourceAttempts:0,apiFootballThirdBookmaker:null,apiFootballThirdBookmakers:[],oddsApiIoPriceRequests:0,batchRequest:false,failures:[]};
  if(!apiKey){discovery.capabilityBlocked=true;discovery.failures.push({reason:'provider_missing_env_BETPRO_ODDS_API_IO_KEY'});return{events:[],discovery};}
  const rosterResult=await accountSelectedBookmakers(env,fetchImpl,nowMs,discovery);
  if(!rosterResult.ok){discovery.rateLimited=rosterResult.status===429;discovery.capabilityBlocked=rosterResult.status===401||rosterResult.status===403;discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:`odds_api_io_http_${rosterResult.status||'unknown'}`});return{events:[],discovery};}
  const selected=rosterResult.selected,usable=selectedConsensusNames(requested,selected);discovery.selectedBookmakers=selected;discovery.usableBookmakers=usable;
  if(!usable.some(name=>name.toLowerCase()==='bet365')){discovery.selectionInsufficient=true;discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:'SELECTED_BOOKMAKERS_INSUFFICIENT',available:selected,usable,minimumSelectedRequired:1});return{events:[],discovery};}
  discovery.thirdBookmakerRequired=usable.length<3;
  const accepted=[],pending=[],scanCandidates=candidates.slice(0,MAX_SCAN_LIMIT);

  const multiLimit=Math.max(1,Number(adapter?.MAX_MULTI_EVENT_IDS)||10);
  if(scanCandidates.length>=multiLimit&&typeof adapter?.fetchMultiEventConsensus==='function'){
    discovery.batchRequest=true;
    for(let offset=0;offset<scanCandidates.length;offset+=multiLimit){
      if(accepted.length||discovery.rateLimited||discovery.capabilityBlocked)break;
      const batch=scanCandidates.slice(offset,offset+multiLimit);
      try{
        discovery.oddsApiIoPriceRequests++;
        const result=await adapter.fetchMultiEventConsensus(apiKey,batch,usable,fetchImpl);
        const byId=new Map((Array.isArray(result?.payload)?result.payload:[]).map(item=>[clean(item?.id),item]).filter(([id])=>id));
        for(const event of batch){
          if(accepted.length)break;
          const oddsPayload=byId.get(clean(event?.id));
          if(!oddsPayload){discovery.candidatesExamined++;discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,...attemptContext(event),reason:'odds_payload_missing',bookmakers:usable,batchRequest:true});continue;}
          processOddsPayload(adapter,discovery,pending,accepted,event,oddsPayload,nowMs,{batchRequest:true});
        }
      }catch(error){
        const reason=clean(error?.message||error);
        discovery.failures.push({stage:'SELECTED_CONSENSUS',eventIds:batch.map(event=>event.id),reason,bookmakers:usable,batchRequest:true});
        if(reason==='odds_api_io_http_429'){
          discovery.rateLimited=true;
          const recoveryCandidates=scanCandidates.slice(offset).sort((left,right)=>{
            const leftBooks=bookmakerSet(left?.odds||[],adapter),rightBooks=bookmakerSet(right?.odds||[],adapter);
            const leftScore=(leftBooks.has('bet365')?100:0)+leftBooks.size;
            const rightScore=(rightBooks.has('bet365')?100:0)+rightBooks.size;
            return rightScore-leftScore;
          });
          for(const recoveryEvent of recoveryCandidates){
            if(discovery.apiFootballThirdSourceAttempts>=thirdSourceAttemptLimit)break;
            discovery.apiFootballThirdSourceAttempts++;
            const existing=[...bookmakerSet(recoveryEvent.odds||[],adapter)];
            const third=await fetchApiFootballThirdBookmaker(env,fetchImpl,nowMs,recoveryEvent,existing);
            discovery.apiFootballThirdBookmaker=third.diagnostics;
            discovery.apiFootballThirdBookmakers.push({eventId:recoveryEvent.id||null,...attemptContext(recoveryEvent),maxQuoteAgeSeconds:ageSeconds(third.diagnostics?.maxQuoteAgeMs),...third.diagnostics});
            if(third.event){
              const candidate={...recoveryEvent,...third.event,odds:adapter.mergeConsensusOdds(Array.isArray(recoveryEvent?.odds)?recoveryEvent.odds:[],third.odds)};
              const consensus=adapter.governedConsensusMarket(candidate.odds);
              if(consensus){accepted.push(acceptedCandidate(adapter,recoveryEvent,candidate,consensus));discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;break;}
            }
            if(third.diagnostics?.rateLimited)break;
          }
        }
        if(reason==='odds_api_io_http_401'||reason==='odds_api_io_http_403')discovery.capabilityBlocked=true;
        if(!discovery.rateLimited&&!discovery.capabilityBlocked)continue;
      }
    }
  }else{
    for(const event of scanCandidates){
      discovery.oddsApiIoPriceRequests++;
      const oddsResponse=await requestJson(apiUrl('/odds',{apiKey,eventId:event.id,bookmakers:usable.join(',')}),fetchImpl);
      if(!oddsResponse.ok){
        const reason=`odds_api_io_http_${oddsResponse.status||'unknown'}`;
        discovery.candidatesExamined++;
        discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,...attemptContext(event),reason,bookmakers:usable});
        if(oddsResponse.status===429){
          discovery.rateLimited=true;
          const startIndex=Math.max(0,scanCandidates.indexOf(event));
          const recoveryCandidates=scanCandidates.slice(startIndex).sort((left,right)=>{
            const leftBooks=bookmakerSet(left?.odds||[],adapter),rightBooks=bookmakerSet(right?.odds||[],adapter);
            const leftScore=(leftBooks.has('bet365')?100:0)+leftBooks.size;
            const rightScore=(rightBooks.has('bet365')?100:0)+rightBooks.size;
            return rightScore-leftScore;
          });
          for(const recoveryEvent of recoveryCandidates){
            if(discovery.apiFootballThirdSourceAttempts>=thirdSourceAttemptLimit)break;
            discovery.apiFootballThirdSourceAttempts++;
            const existing=[...bookmakerSet(recoveryEvent.odds||[],adapter)];
            const third=await fetchApiFootballThirdBookmaker(env,fetchImpl,nowMs,recoveryEvent,existing);
            discovery.apiFootballThirdBookmaker=third.diagnostics;
            discovery.apiFootballThirdBookmakers.push({eventId:recoveryEvent.id||null,...attemptContext(recoveryEvent),maxQuoteAgeSeconds:ageSeconds(third.diagnostics?.maxQuoteAgeMs),...third.diagnostics});
            if(third.event){
              const candidate={...recoveryEvent,...third.event,odds:adapter.mergeConsensusOdds(Array.isArray(recoveryEvent?.odds)?recoveryEvent.odds:[],third.odds)};
              const consensus=adapter.governedConsensusMarket(candidate.odds);
              if(consensus){
                accepted.push(acceptedCandidate(adapter,recoveryEvent,candidate,consensus));
                discovery.eventsAccepted=1;
                discovery.acceptedMarket=consensus.market;
                break;
              }
            }
            if(third.diagnostics?.rateLimited)break;
          }
          break;
        }
        if(oddsResponse.status===401||oddsResponse.status===403){discovery.capabilityBlocked=true;break;}
        continue;
      }
      if(processOddsPayload(adapter,discovery,pending,accepted,event,oddsResponse.body,nowMs,{batchRequest:false}))break;
    }
  }

  const prioritized=[...pending].sort((a,b)=>b.existingBookmakerCount-a.existingBookmakerCount);
  for(const item of prioritized){
    const {event}=item;
    let {candidate,matchWinnerBooks,needsMatchWinnerThird}=item;
    let consensus=null;
    if(needsMatchWinnerThird&&discovery.apiFootballThirdSourceAttempts<thirdSourceAttemptLimit){
      discovery.apiFootballThirdSourceAttempts++;
      const third=await fetchApiFootballThirdBookmaker(env,fetchImpl,nowMs,candidate,[...matchWinnerBooks]);
      discovery.apiFootballThirdBookmaker=third.diagnostics;discovery.apiFootballThirdBookmakers.push({eventId:event.id||null,...attemptContext(event),maxQuoteAgeSeconds:ageSeconds(third.diagnostics?.maxQuoteAgeMs),...third.diagnostics});
      if(third.event){candidate={...candidate,...third.event,odds:adapter.mergeConsensusOdds(candidate.odds,third.odds)};consensus=adapter.governedConsensusMarket(candidate.odds);if(consensus){accepted.push(acceptedCandidate(adapter,event,candidate,consensus));discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;break;}}
      if(third.diagnostics?.rateLimited){discovery.rateLimited=true;break;}
      matchWinnerBooks=bookmakerSet(candidate.odds,adapter);
    }
    if(!consensus){
      const otherMarketNeed=marketNeedingThirdBookmaker(adapter,candidate.odds);
      if(otherMarketNeed&&discovery.apiFootballThirdSourceAttempts<thirdSourceAttemptLimit){
        discovery.apiFootballThirdSourceAttempts++;
        const third=await fetchApiFootballThirdBookmaker(env,fetchImpl,nowMs,candidate,otherMarketNeed.existing,{market:otherMarketNeed.apiFootballMarket,line:otherMarketNeed.line,requiredSelections:otherMarketNeed.requiredSelections});
        discovery.apiFootballThirdBookmaker=discovery.apiFootballThirdBookmaker||third.diagnostics;discovery.apiFootballThirdBookmakers.push({eventId:event.id||null,...attemptContext(event),maxQuoteAgeSeconds:ageSeconds(third.diagnostics?.maxQuoteAgeMs),...third.diagnostics});
        if(third.event){candidate={...candidate,apiFootballFixture:third.event.apiFootballFixture,odds:adapter.mergeConsensusOdds(candidate.odds,third.odds)};consensus=adapter.governedConsensusMarket(candidate.odds);if(consensus){accepted.push(acceptedCandidate(adapter,event,candidate,consensus));discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;break;}}
        if(third.diagnostics?.rateLimited){discovery.rateLimited=true;break;}
      }
    }
    discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,...attemptContext(event),reason:anyBet365Coverage(adapter,candidate.odds)?'THIRD_BOOKMAKER_UNAVAILABLE':'BET365_MISSING',bookmakersAvailable:allBookmakers(candidate.odds),matchWinnerBookmakers:[...matchWinnerBooks]});
  }
  if(!accepted.length&&discovery.thirdBookmakerRequired)discovery.selectionInsufficient=true;
  return{events:accepted,discovery};
}
function selectedConsensusFeedShape(adapter,candidates,requestedBookmakers,recovery,nowMs){
  const discovery=recovery.discovery;
  const mode=discovery.eventsAccepted>0
    ?(discovery.apiFootballThirdSourceAttempts>0?'cross_provider_three_bookmaker_consensus':'account_selected_multi_bookmaker_consensus')
    :(discovery.selectionInsufficient?'account_selected_bookmakers_insufficient':'account_selected_consensus_no_candidate_completed');
  const rosterRequests=discovery.selectedBookmakersSource==='live'?1:0;
  return{
    source:'odds-api-io-consensus',
    fetchedAt:new Date(nowMs).toISOString(),
    events:recovery.events,
    discovery:{
      mode,
      candidatesReceived:candidates.length,
      candidatesExamined:discovery.candidatesExamined,
      acceptedLimit:candidates.length,
      scanLimit:candidates.length,
      eventsAccepted:discovery.eventsAccepted,
      requestedBookmakers,
      governedMarkets:Array.isArray(adapter?.GOVERNED_PREMATCH_MARKETS)?[...adapter.GOVERNED_PREMATCH_MARKETS]:[...(adapter?.GOVERNED_PREMATCH_MARKETS||[])],
      bet365RequestOnly:true,
      bookmakerRequests:rosterRequests+discovery.oddsApiIoPriceRequests,
      bet365ReferenceRequests:0,
      multiBookmakerFallbackRequests:0,
      rateLimited:discovery.rateLimited,
      capabilityBlocked:discovery.capabilityBlocked,
      failures:discovery.failures,
      selectedBookmakerConsensus:discovery,
      batchRequest:discovery.batchRequest,
      oddsApiIoPriceRequests:discovery.oddsApiIoPriceRequests,
      recoveryTriggeredBy:'primary_account_selected_consensus'
    }
  };
}
function installSelectedConsensusRecovery(adapter){
  if(!adapter||adapter[INSTALL_MARK]===true)return adapter;
  const original=adapter.fetchOddsApiIoConsensusFeed;if(typeof original!=='function')return adapter;
  adapter.fetchOddsApiIoConsensusFeed=async function(env={},fetchImpl=fetch,nowMs=Date.now(),candidatesInput=null){
    const candidates=Array.isArray(candidatesInput)?candidatesInput:[];
    const requestedBookmakers=typeof adapter.consensusBookmakers==='function'?adapter.consensusBookmakers(env):[];
    let recovery=null;
    try{recovery=await fetchSelectedBookmakerConsensus(adapter,env,fetchImpl,nowMs,candidates,requestedBookmakers);}catch(_){recovery=null;}
    const bet365ReferenceUnavailable=!recovery||(recovery.discovery.rateLimited!==true&&(recovery.discovery.capabilityBlocked===true||recovery.discovery.selectionInsufficient===true));
    if(!bet365ReferenceUnavailable)return selectedConsensusFeedShape(adapter,candidates,requestedBookmakers,recovery,nowMs);
    const feed=await original.call(adapter,env,fetchImpl,nowMs,candidatesInput);
    return{...feed,discovery:{...feed.discovery,selectedBookmakerAttempt:recovery?recovery.discovery:null,recoveryTriggeredBy:'bet365_reference_unavailable_via_selected_bookmakers'}};
  };
  Object.defineProperty(adapter,INSTALL_MARK,{value:true,enumerable:false});return adapter;
}
module.exports={BASE_URL,MAX_SCAN_LIMIT,MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,MAX_CONFIGURED_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,ACCOUNT_SELECTED_PEER_ALLOWLIST,RECOVERABLE_CONSENSUS_FAILURES,SELECTED_BOOKMAKERS_CACHE_KEY,SELECTED_BOOKMAKERS_FRESH_TTL_MS,SELECTED_BOOKMAKERS_STALE_FALLBACK_TTL_MS,collectNames,extractSelectedBookmakers,selectedConsensusNames,apiFootballThirdSourceAttemptLimit,bookmakerSet,allBookmakers,anyBet365Coverage,failureReason,attemptContext,ageSeconds,marketNeedingThirdBookmaker,shouldAttemptSelectedConsensusRecovery,readSelectedBookmakersCache,writeSelectedBookmakersCache,accountSelectedBookmakers,fetchSelectedBookmakerConsensus,installSelectedConsensusRecovery,exactMarketKey,bookmakersByProviderFromOdds,canonicalDistinctBookmakerCount};