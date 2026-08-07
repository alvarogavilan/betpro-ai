const { fetchApiFootballThirdBookmaker } = require('./api-football-third-bookmaker');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');

const BASE_URL='https://api.odds-api.io/v3';
// Issue #837 CTO directive 2026-08-07 (second round): real evidence -- two separate real scans
// both showed /bookmakers/selected succeeding, immediately followed (same cycle, no gap) by the
// per-candidate /odds call for that exact real roster getting odds_api_io_http_429. The account's
// real selected-bookmaker roster is effectively static operational metadata (confirmed unchanged
// -- Bet365 + Winamax FR -- across this entire multi-hour session), so caching it removes one of
// the two back-to-back real odds-api.io calls entirely for any cycle within the cache window,
// leaving only the single real price-fetch call. Mirrors the exact TTL shape already proven for
// the Bet365 catalog cache (odds-api-io-bet365-adapter.js CATALOG_FRESH_TTL_MS/
// CATALOG_STALE_FALLBACK_TTL_MS).
const SELECTED_BOOKMAKERS_CACHE_KEY='provider:odds-api-io:selected-bookmakers:v1';
const SELECTED_BOOKMAKERS_FRESH_TTL_MS=10*60*1000;
const SELECTED_BOOKMAKERS_STALE_FALLBACK_TTL_MS=6*60*60*1000;
const MAX_SCAN_LIMIT=12;
// 2026-08-04: briefly raised to 8 after real evidence that a cap of 2 stopped the search after
// only 2 of 10 real candidates. Reverted back to 2 after the very next real scan in a clean
// (non-cron) window showed the higher cap alone was enough to exhaust API-Football's real
// per-minute budget within a single scan (ALL_PROVIDERS_FAILED, MINUTE_RATE_LIMITED) -- a
// self-inflicted regression, not an improvement. The real next blocker (see issue #837 follow-up)
// is that the PRIMARY api-football provider attempt in provider-orchestrator.js fails 100% of the
// time across every real scan observed this session (0 successes, 13-16 requests, ~60s to time
// out) before ever falling back -- that is the actual budget being wasted, and needs its own fix
// before this cap is raised again.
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
// Provenance (issue #837 CTO directive): for the exact accepted market/line, show which real
// canonical bookmaker came from which provider -- e.g. {"odds-api-io":["bet365","winamax fr"],
// "api-football":["unibet"]} -- and the total distinct canonical count, so the CEO's requested
// bookmakersByProvider/canonicalDistinctBookmakers fields are never guessed after the fact.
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
// Issue #837 req 6 (CEO 2026-08-04 directive): every attempt logged during selected-consensus
// discovery carries the same real, non-secret fixture identity -- competition, teams, kickoff --
// so a human auditing candidate selection can see exactly which fixture/market/bookmaker was
// tried and why it was accepted or rejected, without re-deriving it from raw odds rows.
function attemptContext(event={}){return{competition:clean(event.competition)||null,homeTeam:clean(event.homeTeam)||null,awayTeam:clean(event.awayTeam)||null,kickoffAt:event.startsAt||null};}
function ageSeconds(ageMs){return Number.isFinite(ageMs)?Math.max(0,Math.round(ageMs/1000)):null;}
// Issue #837 req 3 (and the CEO's 2026-08-04 candidate-prioritization directive): once the
// match_winner-specific third-bookmaker attempt below can't complete it, look for the next
// fixed-line governed market (double_chance/both_teams_to_score/draw_no_bet/total_goals_over_2_5,
// in GOVERNED_PREMATCH_MARKETS' own priority order) where Bet365 already agrees with exactly one
// other bookmaker and only a third is missing. Line-grouped/fragmented families (asian_handicap,
// european_handicap, total_corners, total_cards) are deliberately never considered here -- a real
// API-Football call is never spent chasing them, per explicit CEO instruction ("no gastes
// llamadas en mercados fragmentados"); they can still be accepted organically by
// governedConsensusMarket() if a real 3-bookmaker consensus already exists without any extra
// call. Never invents a market Bet365 doesn't already quote, and never lowers
// MIN_VALID_BOOKMAKERS=3 or the Bet365-mandatory gate -- completeBookmakersForMarket() still
// requires bet365 in the returned set.
// API-Football's own market normalizer (bet365-market-normalizer.js, shared with the rest of the
// pipeline) tags these two families 'btts'/'total_goals' -- odds-api.io-sourced quotes only carry
// the governed names 'both_teams_to_score'/'total_goals_over_2_5' after passing through this
// adapter's own pipelineCanonicalQuote(). Every other governed market name is already identical
// between both providers' normalizers. Querying API-Football with the wrong name would silently
// never match a single row, so the third-bookmaker fetch has to ask for the name API-Football
// actually uses, then pipelineCanonicalQuote() below renames the result back before it is ever
// compared against candidate.odds again.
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
async function fetchSelectedBookmakerConsensus(adapter,env={},fetchImpl=fetch,nowMs=Date.now(),events=[],requestedBookmakers=[]){
  const apiKey=clean(env.BETPRO_ODDS_API_IO_KEY),candidates=Array.isArray(events)?events:[],requested=uniqueNames(requestedBookmakers);
  const discovery={attempted:true,selectedEndpointStatus:null,selectedBookmakersSource:null,requestedBookmakers:requested,selectedBookmakers:[],usableBookmakers:[],governedSelectedPeerAllowlist:[...ACCOUNT_SELECTED_PEER_ALLOWLIST],candidatesReceived:candidates.length,candidatesExamined:0,eventsAccepted:0,acceptedMarket:null,rateLimited:false,capabilityBlocked:false,selectionInsufficient:false,thirdBookmakerRequired:false,apiFootballThirdSourceAttempts:0,apiFootballThirdBookmaker:null,apiFootballThirdBookmakers:[],failures:[]};
  if(!apiKey){discovery.capabilityBlocked=true;discovery.failures.push({reason:'provider_missing_env_BETPRO_ODDS_API_IO_KEY'});return{events:[],discovery};}
  const rosterResult=await accountSelectedBookmakers(env,fetchImpl,nowMs,discovery);
  if(!rosterResult.ok){discovery.rateLimited=rosterResult.status===429;discovery.capabilityBlocked=rosterResult.status===401||rosterResult.status===403;discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:`odds_api_io_http_${rosterResult.status||'unknown'}`});return{events:[],discovery};}
  const selected=rosterResult.selected,usable=selectedConsensusNames(requested,selected);discovery.selectedBookmakers=selected;discovery.usableBookmakers=usable;
  // Issue #837 CTO directive 2026-08-07: Bet365 alone (no real peer selected on the account) is
  // still a usable real reference -- the remaining bookmaker(s) can come from API-Football (see
  // requiredAdditionalBookmakers in api-football-third-bookmaker.js, which already asks for as
  // many as are missing, not just one). Only a genuinely missing Bet365 selection is insufficient.
  if(!usable.some(name=>name.toLowerCase()==='bet365')){discovery.selectionInsufficient=true;discovery.failures.push({stage:'SELECTED_BOOKMAKERS',reason:'SELECTED_BOOKMAKERS_INSUFFICIENT',available:selected,usable,minimumSelectedRequired:1});return{events:[],discovery};}
  discovery.thirdBookmakerRequired=usable.length<3;
  const accepted=[];
  // Phase 1 (issue #837, CEO 2026-08-06 directive: "la prioridad del presupuesto debe seguir
  // al candidato, no el orden del escaneo"): make the cheap odds-api.io lookup for every scanned
  // candidate first, WITHOUT spending any real API-Football call yet. Organic (already-3-real-
  // bookmaker) consensus is still accepted immediately here -- it never touches the API-Football
  // budget, so it can never be reordered out of turn.
  const pending=[];
  for(const event of candidates.slice(0,MAX_SCAN_LIMIT)){
    discovery.candidatesExamined++;
    const oddsResponse=await requestJson(apiUrl('/odds',{apiKey,eventId:event.id,bookmakers:usable.join(',')}),fetchImpl);
    if(!oddsResponse.ok){const reason=`odds_api_io_http_${oddsResponse.status||'unknown'}`;discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,...attemptContext(event),reason,bookmakers:usable});if(oddsResponse.status===429){discovery.rateLimited=true;break;}if(oddsResponse.status===401||oddsResponse.status===403){discovery.capabilityBlocked=true;break;}continue;}
    const providerOdds=adapter.normalizeAllGovernedMarkets(event,oddsResponse.body,nowMs);
    const candidate={...event,odds:adapter.mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],providerOdds)};
    const consensus=adapter.governedConsensusMarket(candidate.odds);
    if(consensus){const bookmakersByProvider=bookmakersByProviderFromOdds(candidate.odds,consensus.market,consensus.line??null);accepted.push({...candidate,consensusMarket:consensus.market,discardedMarketConsensus:adapter?.discardedMarketConsensus?.(candidate.odds,consensus.market,consensus.line??null)||[],bookmakersByProvider,canonicalDistinctBookmakers:canonicalDistinctBookmakerCount(bookmakersByProvider),exactMarketKey:exactMarketKey(event.id,consensus.market,consensus.line??null)});discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;break;}
    const matchWinnerBooks=bookmakerSet(candidate.odds,adapter);
    const needsMatchWinnerThird=matchWinnerBooks.has('bet365')&&matchWinnerBooks.size<3;
    const otherMarketNeed=needsMatchWinnerThird?null:marketNeedingThirdBookmaker(adapter,candidate.odds);
    if(!needsMatchWinnerThird&&!otherMarketNeed){discovery.failures.push({stage:'SELECTED_CONSENSUS',eventId:event.id,...attemptContext(event),reason:anyBet365Coverage(adapter,candidate.odds)?'THIRD_BOOKMAKER_UNAVAILABLE':'BET365_MISSING',bookmakersAvailable:allBookmakers(candidate.odds),matchWinnerBookmakers:[...matchWinnerBooks]});continue;}
    // existingBookmakerCount: how close this candidate already is to MIN_VALID_BOOKMAKERS=3
    // before any API-Football spend -- used only to ORDER the limited real third-bookmaker
    // attempts below (a candidate that already has Bet365 + one real peer is far more likely to
    // reach 3 with a single extra call than one that still needs two). Never relaxes
    // MIN_VALID_BOOKMAKERS=3, Bet365-mandatory, market identity or the 900s freshness gate.
    const existingBookmakerCount=needsMatchWinnerThird?matchWinnerBooks.size:2;
    pending.push({event,candidate,matchWinnerBooks,needsMatchWinnerThird,existingBookmakerCount});
  }
  // Phase 2: spend the bounded real API-Football third-bookmaker budget on whichever pending
  // candidates are objectively closest to 3 real bookmakers first. A stable sort keeps the
  // original scan (liquidity/kickoff) order as the tie-breaker between equally-close candidates.
  const prioritized=[...pending].sort((a,b)=>b.existingBookmakerCount-a.existingBookmakerCount);
  for(const item of prioritized){
    const {event}=item;
    let {candidate,matchWinnerBooks,needsMatchWinnerThird}=item;
    let consensus=null;
    if(needsMatchWinnerThird&&discovery.apiFootballThirdSourceAttempts<MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS){
      discovery.apiFootballThirdSourceAttempts++;
      const third=await fetchApiFootballThirdBookmaker(env,fetchImpl,nowMs,candidate,[...matchWinnerBooks]);
      discovery.apiFootballThirdBookmaker=third.diagnostics;discovery.apiFootballThirdBookmakers.push({eventId:event.id||null,...attemptContext(event),maxQuoteAgeSeconds:ageSeconds(third.diagnostics?.maxQuoteAgeMs),...third.diagnostics});
      if(third.event){candidate={...candidate,...third.event,odds:adapter.mergeConsensusOdds(candidate.odds,third.odds)};consensus=adapter.governedConsensusMarket(candidate.odds);if(consensus){const bookmakersByProvider=bookmakersByProviderFromOdds(candidate.odds,consensus.market,consensus.line??null);accepted.push({...candidate,consensusMarket:consensus.market,discardedMarketConsensus:adapter?.discardedMarketConsensus?.(candidate.odds,consensus.market,consensus.line??null)||[],bookmakersByProvider,canonicalDistinctBookmakers:canonicalDistinctBookmakerCount(bookmakersByProvider),exactMarketKey:exactMarketKey(event.id,consensus.market,consensus.line??null)});discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;break;}}
      if(third.diagnostics?.rateLimited){discovery.rateLimited=true;break;}
      matchWinnerBooks=bookmakerSet(candidate.odds,adapter);
    }
    if(!consensus){
      const otherMarketNeed=marketNeedingThirdBookmaker(adapter,candidate.odds);
      if(otherMarketNeed&&discovery.apiFootballThirdSourceAttempts<MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS){
        discovery.apiFootballThirdSourceAttempts++;
        // Query API-Football using its own market name for these two families (apiFootballMarket)
        // -- otherMarketNeed.market stays the governed name for candidate.odds lookups. mergeConsensusOdds()
        // below already runs every merged row through the adapter's own pipelineCanonicalQuote(), the
        // exact function that renames odds-api.io's quotes into the governed names, so third.odds is
        // renamed back (or dropped if it fails re-validation) before governedConsensusMarket() sees it.
        const third=await fetchApiFootballThirdBookmaker(env,fetchImpl,nowMs,candidate,otherMarketNeed.existing,{market:otherMarketNeed.apiFootballMarket,line:otherMarketNeed.line,requiredSelections:otherMarketNeed.requiredSelections});
        discovery.apiFootballThirdBookmaker=discovery.apiFootballThirdBookmaker||third.diagnostics;discovery.apiFootballThirdBookmakers.push({eventId:event.id||null,...attemptContext(event),maxQuoteAgeSeconds:ageSeconds(third.diagnostics?.maxQuoteAgeMs),...third.diagnostics});
        if(third.event){candidate={...candidate,apiFootballFixture:third.event.apiFootballFixture,odds:adapter.mergeConsensusOdds(candidate.odds,third.odds)};consensus=adapter.governedConsensusMarket(candidate.odds);if(consensus){const bookmakersByProvider=bookmakersByProviderFromOdds(candidate.odds,consensus.market,consensus.line??null);accepted.push({...candidate,consensusMarket:consensus.market,discardedMarketConsensus:adapter?.discardedMarketConsensus?.(candidate.odds,consensus.market,consensus.line??null)||[],bookmakersByProvider,canonicalDistinctBookmakers:canonicalDistinctBookmakerCount(bookmakersByProvider),exactMarketKey:exactMarketKey(event.id,consensus.market,consensus.line??null)});discovery.eventsAccepted=1;discovery.acceptedMarket=consensus.market;break;}}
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
      bookmakerRequests:1+discovery.candidatesExamined,
      bet365ReferenceRequests:0,
      multiBookmakerFallbackRequests:0,
      rateLimited:discovery.rateLimited,
      capabilityBlocked:discovery.capabilityBlocked,
      failures:discovery.failures,
      selectedBookmakerConsensus:discovery,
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
    // Issue #837 CTO directive 2026-08-07: real evidence (audit-only scan runs 31170928056 and
    // 31171800249, both minutes after the LIVE-lane coordination fix in PR #862 deployed) showed
    // the OLD wasteful bundle-of-6-bookmaker request 429'd the account even though the account's
    // own Bet365 catalog fetch had *just* succeeded moments earlier in the same cycle -- the
    // account's own real, tight per-request quota, not a coordination bug. The lean path above
    // (fetchSelectedBookmakerConsensus) asks the account only for the bookmakers it genuinely has
    // selected in ONE combined request, then fills any remaining slot(s) from API-Football --
    // never the wasteful 6-name bundle -- so it is now the PRIMARY path. The old bundle request is
    // only ever attempted as a last resort, when the account's real Bet365 reference genuinely
    // could not be established this way (its own /bookmakers/selected call failed outright or came
    // back without a usable Bet365 selection) -- never merely because a candidate didn't reach 3
    // bookmakers, and never after a rate limit (that would just spend more of the same tight quota
    // for nothing, exactly the mistake this fix removes).
    const bet365ReferenceUnavailable=!recovery||(recovery.discovery.rateLimited!==true&&(recovery.discovery.capabilityBlocked===true||recovery.discovery.selectionInsufficient===true));
    if(!bet365ReferenceUnavailable)return selectedConsensusFeedShape(adapter,candidates,requestedBookmakers,recovery,nowMs);
    const feed=await original.call(adapter,env,fetchImpl,nowMs,candidatesInput);
    return{...feed,discovery:{...feed.discovery,selectedBookmakerAttempt:recovery?recovery.discovery:null,recoveryTriggeredBy:'bet365_reference_unavailable_via_selected_bookmakers'}};
  };
  Object.defineProperty(adapter,INSTALL_MARK,{value:true,enumerable:false});return adapter;
}
module.exports={BASE_URL,MAX_SCAN_LIMIT,MAX_API_FOOTBALL_THIRD_SOURCE_ATTEMPTS,ACCOUNT_SELECTED_PEER_ALLOWLIST,RECOVERABLE_CONSENSUS_FAILURES,SELECTED_BOOKMAKERS_CACHE_KEY,SELECTED_BOOKMAKERS_FRESH_TTL_MS,SELECTED_BOOKMAKERS_STALE_FALLBACK_TTL_MS,collectNames,extractSelectedBookmakers,selectedConsensusNames,bookmakerSet,allBookmakers,anyBet365Coverage,failureReason,attemptContext,ageSeconds,marketNeedingThirdBookmaker,shouldAttemptSelectedConsensusRecovery,readSelectedBookmakersCache,writeSelectedBookmakersCache,accountSelectedBookmakers,fetchSelectedBookmakerConsensus,installSelectedConsensusRecovery,exactMarketKey,bookmakersByProviderFromOdds,canonicalDistinctBookmakerCount};