const BASE_URL = 'https://api.odds-api.io/v3';
const MAX_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const DEFAULT_EVENT_LIMIT = 200;
const MAX_EVENT_LIMIT = 250;
const DEFAULT_CONSENSUS_BOOKMAKERS = 'Bet365,SingBet,Unibet,William Hill,Betway';
const REFERENCE_CACHE_TTL_MS = 60 * 1000;
const CATALOG_CACHE_KEY = 'provider:odds-api-io:bet365-catalog:v1';
const CATALOG_FRESH_TTL_MS = 10 * 60 * 1000;
const CATALOG_STALE_FALLBACK_TTL_MS = 6 * 60 * 60 * 1000;
const MARKET_ALIASES = Object.freeze({
  ML:'match_winner', MONEYLINE:'match_winner', 'MATCH WINNER':'match_winner', '1X2':'match_winner',
  BTTS:'btts', 'BOTH TEAMS TO SCORE':'btts',
  OU:'total_goals', TOTAL:'total_goals', TOTALS:'total_goals', 'TOTAL GOALS':'total_goals', 'OVER/UNDER':'total_goals',
  AH:'asian_handicap', 'ASIAN HANDICAP':'asian_handicap', HANDICAP:'asian_handicap', SPREAD:'asian_handicap',
  CORNERS:'total_corners', 'TOTAL CORNERS':'total_corners',
  CARDS:'total_cards', 'TOTAL CARDS':'total_cards'
});
const OUTCOME_KEYS = Object.freeze(['home','draw','away','yes','no','over','under']);
let pendingConsensusReferenceFeed = null;

function clean(value) { return String(value || '').trim(); }
function nowIso(nowMs = Date.now()) { return new Date(nowMs).toISOString(); }
function requireKey(env = {}) { const key=clean(env.BETPRO_ODDS_API_IO_KEY); if(!key) throw new Error('provider_missing_env_BETPRO_ODDS_API_IO_KEY'); return key; }
function eventLimit(env = {}) { return Math.max(1,Math.min(MAX_EVENT_LIMIT,Number(env.BETPRO_ODDS_API_IO_EVENT_LIMIT||DEFAULT_EVENT_LIMIT))); }
function consensusBookmakers(env = {}) {
  const configured=clean(env.BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS);
  const bookmakers=(configured||DEFAULT_CONSENSUS_BOOKMAKERS).split(',').map(clean).filter(Boolean);
  if(!bookmakers.some(name=>name.toLowerCase()==='bet365')) bookmakers.unshift('Bet365');
  const unique=[...new Map(bookmakers.map(name=>[name.toLowerCase(),name])).values()];
  unique.sort((a,b)=>(a.toLowerCase()==='bet365'?-1:b.toLowerCase()==='bet365'?1:0));
  return unique;
}
function apiUrl(path,params={}) { const url=new URL(`${BASE_URL}${path}`); for(const [key,value] of Object.entries(params)) if(value!==undefined&&value!==null&&value!=='') url.searchParams.set(key,value); return url.toString(); }
async function fetchJson(url,fetchImpl=fetch) { const response=await fetchImpl(url,{headers:{accept:'application/json'}}); if(!response?.ok) throw new Error(`odds_api_io_http_${response?.status||'unknown'}`); return response.json().catch(()=>{throw new Error('odds_api_io_invalid_json');}); }
function insidePrematchWindow(event,nowMs=Date.now()) { const kickoffMs=Date.parse(event?.date||event?.startsAt||''); const untilKickoff=kickoffMs-nowMs; return Number.isFinite(kickoffMs)&&untilKickoff>=0&&untilKickoff<=MAX_PREMATCH_HORIZON_MS; }
function normalizeCatalogEvent(event={}) { return {id:clean(event.id),sport:'football',competition:clean(event.league?.name||event.league||event.competition||''),startsAt:event.date||event.startsAt,homeTeam:clean(event.home||event.homeTeam),awayTeam:clean(event.away||event.awayTeam),status:'scheduled'}; }
function catalogStore(env={}) { return env?.LIVE_KV||env?.BETPRO_MEMORY||null; }
async function readCatalogCache(env={}) { const store=catalogStore(env); if(!store?.get) return null; try { const raw=await store.get(CATALOG_CACHE_KEY); const parsed=raw?JSON.parse(raw):null; return parsed&&Array.isArray(parsed.events)&&Number.isFinite(Date.parse(parsed.fetchedAt||''))?parsed:null; } catch(_){ return null; } }
async function writeCatalogCache(env={},events=[],nowMs=Date.now()) { const store=catalogStore(env); if(!store?.put) return; try { await store.put(CATALOG_CACHE_KEY,JSON.stringify({fetchedAt:nowIso(nowMs),events}),{expirationTtl:Math.ceil(CATALOG_STALE_FALLBACK_TTL_MS/1000)}); } catch(_){} }
function usableCachedCatalog(cached,nowMs=Date.now(),maxAgeMs=CATALOG_FRESH_TTL_MS) { if(!cached) return null; const ageMs=nowMs-Date.parse(cached.fetchedAt||''); if(!Number.isFinite(ageMs)||ageMs<0||ageMs>maxAgeMs) return null; return cached.events.filter(event=>insidePrematchWindow(event,nowMs)).map(normalizeCatalogEvent); }
async function fetchBet365PrematchEvents(env={},fetchImpl=fetch,nowMs=Date.now()) {
  requireKey(env); const cached=await readCatalogCache(env); const freshCached=usableCachedCatalog(cached,nowMs,CATALOG_FRESH_TTL_MS); if(freshCached) return freshCached;
  try { const payload=await fetchJson(apiUrl('/events',{apiKey:requireKey(env),sport:'football',status:'pending',limit:eventLimit(env)}),fetchImpl); if(!Array.isArray(payload)) throw new Error('odds_api_io_invalid_events_response'); const events=payload.filter(event=>insidePrematchWindow(event,nowMs)).map(normalizeCatalogEvent); await writeCatalogCache(env,events,nowMs); return events; }
  catch(error){ if(clean(error?.message||error)==='odds_api_io_http_429'){ const staleCached=usableCachedCatalog(cached,nowMs,CATALOG_STALE_FALLBACK_TTL_MS); if(staleCached) return staleCached; } throw error; }
}
function parseTimestamp(value){ if(Number.isFinite(Number(value))){ const n=Number(value); return n<10_000_000_000?n*1000:n; } return Date.parse(value||''); }
function freshMarketTimestamp(market={},payload={},nowMs=Date.now(),row={}) { const updatedAt=row?.updatedAt||row?.timestamp||market?.updatedAt||market?.timestamp||payload?.updatedAt||payload?.timestamp||null; const parsed=parseTimestamp(updatedAt); const ageMs=nowMs-parsed; return Number.isFinite(parsed)&&ageMs>=0&&ageMs<=MAX_QUOTE_AGE_MS?new Date(parsed).toISOString():null; }
function canonicalMarket(value){ const normalized=clean(value).toUpperCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim(); if(MARKET_ALIASES[normalized]) return MARKET_ALIASES[normalized]; if(/BOTH TEAMS/.test(normalized)&&/SCORE/.test(normalized)) return 'btts'; if(/ASIAN/.test(normalized)&&/HANDICAP/.test(normalized)) return 'asian_handicap'; if(/TOTAL/.test(normalized)&&/GOALS?/.test(normalized)) return 'total_goals'; if(/TOTAL/.test(normalized)&&/CORNERS?/.test(normalized)) return 'total_corners'; if(/TOTAL/.test(normalized)&&/CARDS?/.test(normalized)) return 'total_cards'; return null; }
function canonicalSelection(value){ const normalized=clean(value).toLowerCase().replace(/\s+/g,'_'); const aliases={'1':'home','x':'draw','2':'away','home':'home','draw':'draw','away':'away','yes':'yes','no':'no','over':'over','under':'under'}; return aliases[normalized]||normalized||null; }
function marketRows(market={}) { if(Array.isArray(market.odds)) return market.odds; if(Array.isArray(market.selections)) return market.selections; if(market.odds&&typeof market.odds==='object') return [market.odds]; return []; }
function expandOutcomeRow(row={}) { const explicit=row.selection??row.name??row.outcome??row.side; if(explicit!==undefined&&explicit!==null) return [row]; const expanded=[]; for(const key of OUTCOME_KEYS){ const decimalOdd=Number(row[key]); if(Number.isFinite(decimalOdd)&&decimalOdd>1) expanded.push({...row,selection:key,decimalOdd}); } return expanded; }
function normalizeMarketRow(row={},marketName,bookmaker,timestamp){ const decimalOdd=Number(row.decimalOdd??row.odds??row.price??row.odd); const selection=canonicalSelection(row.selection??row.name??row.outcome??row.side); const lineValue=row.line??row.handicap??row.total??row.hdp; const line=lineValue===undefined||lineValue===null||lineValue===''?null:Number(lineValue); if(!selection||!Number.isFinite(decimalOdd)||decimalOdd<=1||!timestamp) return null; return {market:marketName,selection,line:Number.isFinite(line)?line:null,decimalOdd,bookmaker:clean(bookmaker),timestamp}; }
function normalizeBookmakerMarkets(payload={},bookmakerName='Bet365',nowMs=Date.now()) {
  const bookmakers=payload?.bookmakers||{}; const key=Object.keys(bookmakers).find(name=>name.toLowerCase()===clean(bookmakerName).toLowerCase()); const markets=key?bookmakers[key]:null; if(!Array.isArray(markets)) return [];
  const quotes=[]; for(const market of markets){ const marketName=canonicalMarket(market?.name||market?.market); if(!marketName) continue; for(const row of marketRows(market)){ for(const expanded of expandOutcomeRow(row)){ const timestamp=freshMarketTimestamp(market,payload,nowMs,expanded); const quote=normalizeMarketRow(expanded,marketName,key,timestamp); if(quote) quotes.push(quote); } } }
  return quotes;
}
function normalizeBet365Markets(event,payload,nowMs=Date.now()){ return normalizeBookmakerMarkets(payload,'Bet365',nowMs); }
function normalizeMoneyline(event,payload,nowMs=Date.now()){ return normalizeBet365Markets(event,payload,nowMs).filter(quote=>quote.market==='match_winner'); }
function normalizeAllMoneylines(event,payload,nowMs=Date.now()){ const quotes=[]; for(const bookmaker of Object.keys(payload?.bookmakers||{})) quotes.push(...normalizeBookmakerMarkets(payload,bookmaker,nowMs).filter(quote=>quote.market==='match_winner')); return quotes; }
function mergeConsensusOdds(existingOdds=[],bet365Odds=[]) { const merged=new Map(); for(const quote of [...existingOdds,...bet365Odds]){ const bookmaker=clean(quote?.bookmaker),market=clean(quote?.market),selection=clean(quote?.selection),decimalOdd=Number(quote?.decimalOdd); if(!bookmaker||!market||!selection||!Number.isFinite(decimalOdd)||decimalOdd<=1) continue; const line=quote?.line??'none'; merged.set(`${bookmaker.toLowerCase()}|${market}|${selection}|${line}`,{...quote,bookmaker,decimalOdd}); } return [...merged.values()]; }
function takeConsensusReferenceFeed(apiKey,nowMs=Date.now()) { const cached=pendingConsensusReferenceFeed; pendingConsensusReferenceFeed=null; if(!cached||cached.apiKey!==apiKey||cached.expiresAt<nowMs) return null; return cached.feed; }
async function fetchBet365PrematchFeed(env={},fetchImpl=fetch,nowMs=Date.now()) { const apiKey=requireKey(env); const cachedFeed=takeConsensusReferenceFeed(apiKey,nowMs); if(cachedFeed) return cachedFeed; const candidates=await fetchBet365PrematchEvents(env,fetchImpl,nowMs); const events=[]; for(const event of candidates){ const oddsPayload=await fetchJson(apiUrl('/odds',{apiKey,eventId:event.id,bookmakers:'Bet365'}),fetchImpl); const odds=normalizeBet365Markets(event,oddsPayload,nowMs); if(odds.length) events.push({...event,odds}); } return {source:'odds-api-io-bet365',fetchedAt:nowIso(nowMs),events}; }
function consensusLimits(env={},candidateCount=0) { return {acceptedLimit:Math.max(1,Math.min(10,Number(env.BETPRO_ODDS_API_IO_CONSENSUS_EVENT_LIMIT||5))),scanLimit:Math.max(1,Math.min(20,Number(env.BETPRO_ODDS_API_IO_CONSENSUS_SCAN_LIMIT||candidateCount||20)))}; }
async function fetchBet365Reference(apiKey,event,fetchImpl=fetch) { const payload=await fetchJson(apiUrl('/odds',{apiKey,eventId:event.id,bookmakers:'Bet365'}),fetchImpl); return {payload,requests:[{bookmakers:['Bet365'],ok:true}]}; }
async function fetchMultiBookmakerConsensus(apiKey,event,requestedBookmakers,fetchImpl=fetch) { const bookmakers=requestedBookmakers.join(','); const payload=await fetchJson(apiUrl('/odds',{apiKey,eventId:event.id,bookmakers}),fetchImpl); return {payload,requests:[{bookmakers:requestedBookmakers,ok:true}]}; }
async function fetchOddsApiIoConsensusFeed(env={},fetchImpl=fetch,nowMs=Date.now(),candidatesInput=null) {
  const apiKey=requireKey(env),requestedBookmakers=consensusBookmakers(env),candidates=Array.isArray(candidatesInput)?candidatesInput:await fetchBet365PrematchEvents(env,fetchImpl,nowMs),{acceptedLimit,scanLimit}=consensusLimits(env,candidates.length),events=[],failures=[]; let candidatesExamined=0,bookmakerRequests=0,rateLimited=false,capabilityBlocked=false;
  for(const event of candidates.slice(0,scanLimit)){ if(events.length>=acceptedLimit||rateLimited||capabilityBlocked) break; candidatesExamined++; try { const {payload:oddsPayload,requests}=await fetchBet365Reference(apiKey,event,fetchImpl); bookmakerRequests+=requests.length; const bet365Odds=normalizeBet365Markets(event,oddsPayload,nowMs); const odds=mergeConsensusOdds(Array.isArray(event?.odds)?event.odds:[],bet365Odds); const bookmakers=new Set(odds.map(quote=>quote.bookmaker.toLowerCase())); const hasBet365=bookmakers.has('bet365'); if(hasBet365&&bookmakers.size>=3) events.push({...event,odds}); else failures.push({eventId:event.id,reason:hasBet365?'insufficient_bookmakers':'bet365_missing',bookmakerRequests:requests,bookmakersAvailable:[...bookmakers]}); }
    catch(error){ bookmakerRequests++; const reason=clean(error?.message||error); failures.push({eventId:event.id,reason,bookmakerRequests:[{bookmakers:['Bet365'],ok:false,reason}]}); if(reason==='odds_api_io_http_429') rateLimited=true; if(reason==='odds_api_io_http_403') capabilityBlocked=true; }
  }
  const feed={source:'odds-api-io-consensus',fetchedAt:nowIso(nowMs),events,discovery:{mode:'active_consensus_plus_bet365_reference',candidatesReceived:candidates.length,candidatesExamined,acceptedLimit,scanLimit:Math.min(scanLimit,candidates.length),eventsAccepted:events.length,requestedBookmakers,bet365RequestOnly:true,bookmakerRequests,rateLimited,capabilityBlocked,failures}}; if(events.length) pendingConsensusReferenceFeed={apiKey,expiresAt:nowMs+REFERENCE_CACHE_TTL_MS,feed:{source:'odds-api-io-bet365',fetchedAt:feed.fetchedAt,events}}; return feed;
}
function providerStatus(env={}) { return {providerId:'odds-api-io-bet365',configured:!!clean(env.BETPRO_ODDS_API_IO_KEY),bookmaker:'Bet365',sport:'football',prematchHorizonHours:24,maxQuoteAgeMinutes:15,supportedMarkets:[...new Set(Object.values(MARKET_ALIASES))],externalEffects:false}; }

module.exports={BASE_URL,MAX_PREMATCH_HORIZON_MS,MAX_QUOTE_AGE_MS,DEFAULT_EVENT_LIMIT,MAX_EVENT_LIMIT,DEFAULT_CONSENSUS_BOOKMAKERS,REFERENCE_CACHE_TTL_MS,CATALOG_CACHE_KEY,CATALOG_FRESH_TTL_MS,CATALOG_STALE_FALLBACK_TTL_MS,MARKET_ALIASES,OUTCOME_KEYS,fetchBet365PrematchEvents,fetchBet365PrematchFeed,fetchOddsApiIoConsensusFeed,fetchBet365Reference,fetchMultiBookmakerConsensus,mergeConsensusOdds,normalizeCatalogEvent,normalizeMoneyline,normalizeAllMoneylines,normalizeBet365Markets,normalizeBookmakerMarkets,canonicalMarket,canonicalSelection,marketRows,expandOutcomeRow,insidePrematchWindow,eventLimit,consensusLimits,consensusBookmakers,providerStatus};