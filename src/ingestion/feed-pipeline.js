const { orchestratePickPipeline } = require('../orchestration/pick-pipeline-orchestrator');
const { buildFixtureFeed } = require('./feed-fixtures');
const { fetchProviderFeed, providerStatus } = require('./provider-adapters');
const { registry, orchestrateProviderFetch } = require('./provider-orchestrator');
const bet365Adapter = require('./odds-api-io-bet365-adapter');
const { joinBet365Feed } = require('./bet365-reference-joiner');
const { joinIntelligenceEvidence } = require('../intelligence/intelligence-evidence-join');
const taxonomy = require('./prematch-market-taxonomy');
const marketNormalizer = require('./bet365-market-normalizer');
const { reserveCriticalWindow } = require('../intelligence/api-football-priority-reservation');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');

const ALLOWED_MARKETS = new Set([...taxonomy.AUTO_ELIGIBLE_PREMATCH_MARKET_FAMILIES, 'total_goals_over_2_5', 'both_teams_to_score']);
const ALLOWED_STATUS = new Set(['scheduled', 'not_started', 'pre_match']);
const MARKET_SELECTIONS = Object.freeze({match_winner:['home','draw','away'],total_goals_over_2_5:['over','under'],both_teams_to_score:['yes','no']});
const MIN_VALID_BOOKMAKERS = 3;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const MAX_CONSENSUS_STDDEV_PCT = 8;
const MAX_CONSENSUS_RANGE_PCT = 15;
const CACHE_KEY = 'feed:ingestion:last-preview:v1';
// Must comfortably outlive the gap between prematch feed ingestion (only PREMATCH_CRON,
// hourly, re-runs it -- LIVE_CRON deliberately bypasses it, see BETPRO_LIVE_SKIP_PREMATCH_FEED)
// and the next LIVE_CRON follow-up retry (every 15 minutes) that reads this same cache in
// cached-prematch-review-followup.js, or a fresh candidate never gets a second chance to clear
// enrichPickWithApiFootballCurrentTeamNews() before official lineups are published.
const PICK_PREVIEW_CACHE_TTL_SECONDS = 1200;

function round2(value){return Math.round(Number(value||0)*100)/100;}
function mean(values){return values.reduce((sum,value)=>sum+value,0)/(values.length||1);}
function stddev(values){const average=mean(values);return Math.sqrt(mean(values.map(value=>(value-average)**2)));}
function canonicalSelection(value){
  const normalized=String(value||'').trim().toLowerCase().replace(/\s+/g,'_');
  const aliases={h:'home',home_team:'home',local:'home','1':'home',d:'draw',tie:'draw',x:'draw','0':'draw',a:'away',away_team:'away',visitante:'away','2':'away',over_2_5:'over',over25:'over',over:'over',under_2_5:'under',under25:'under',under:'under',btts_yes:'yes',yes:'yes',si:'yes',true:'yes',btts_no:'no',no:'no',false:'no','1x':'home_or_draw',x2:'away_or_draw','12':'home_or_away'};
  return aliases[normalized]||marketNormalizer.canonicalSelection(normalized);
}
// Markets with no concept of a line (match_winner, double_chance, btts, ...) must
// never carry a stray numeric line through identity or rendering, even a literal
// 0 -- see NO_LINE_FAMILIES in orchestration/pick-review-handoff.js for the same
// invariant enforced again at the review chokepoint.
const NO_LINE_MARKET_FAMILIES=new Set(['match_winner','h2h','double_chance','draw_no_bet','btts','both_teams_to_score']);
function quoteDimensions(item={}){const market=String(item.market||item.family||'').trim(),period=String(item.period||'full_match').trim(),team=String(item.team||'').trim(),player=String(item.player||'').trim(),family=taxonomy.canonicalMarketFamily(item.family||market),line=Number(item.line);return{market,family,period,line:NO_LINE_MARKET_FAMILIES.has(family)?null:(Number.isFinite(line)?line:null),team:team||null,player:player||null};}
function canonicalPipelineMarket(item={}){const dimensions=quoteDimensions(item);if(dimensions.family==='total_goals'&&dimensions.period==='full_match'&&dimensions.line===2.5)return'total_goals_over_2_5';if(dimensions.family==='btts'&&dimensions.period==='full_match')return'both_teams_to_score';return dimensions.family;}
function consensusKey(item){return[String(item.eventId).toLowerCase(),taxonomy.marketIdentity(item)].join('|');}
// 2026-08-07 real evidence (audit-only scan run 31160295991, event 72115554, Yokohama F Marinos
// vs Kashima Antlers): the-odds-api's own raw feed listed both "Bet365" and "Bet365 (no latency)"
// as separate bookmaker titles for the exact same match_winner/home selection, with byte-identical
// decimalOdd (3.40) and noVigProbabilityPct (27.46%) -- real independent price-setters do not
// coincide exactly like this; it is the same underlying Bet365 price surfaced under two feed-tier
// labels. buildMarketConsensus() grouped bookmakers by exact lowercased title, so this counted as
// 2 distinct books instead of 1, letting Bet365 + Winamax FR (only 2 real independent bookmakers)
// fake its way past MIN_VALID_BOOKMAKERS=3. Only a trailing parenthetical qualifier on the Bet365
// name itself is collapsed here (e.g. "Bet365 (no latency)", "Bet365 (delayed)") -- any other
// bookmaker's own parenthetical suffix is left untouched, since there is no evidence any other
// brand exhibits this duplicate-feed-tier pattern. Shared with the cross-provider third-
// bookmaker consensus (odds-api-io-bet365-adapter.js, api-football-third-bookmaker.js) via
// bookmaker-canonicalization.js so the same brand is never double-counted regardless of which
// provider supplied which row.
function quoteAgeMs(timestamp,nowMs=Date.now()){return nowMs-Date.parse(timestamp);}
function dedupKey(item){return[item.eventId,taxonomy.marketIdentity(item),item.selection,item.bookmaker].map(value=>String(value).toLowerCase()).join('|');}
function reject(rejections,reason,item){rejections.push({reason,item});}
function nowIso(){return new Date().toISOString();}
function validDate(value){const time=Date.parse(value);return Number.isFinite(time)?new Date(time).toISOString():null;}
function coverageEventKey(item={}){return[item.eventId,item.homeTeam,item.awayTeam,item.kickoff||item.startTime].map(value=>String(value||'').trim().toLowerCase()).join('|');}
function hasValidBet365Reference(item={}){const odd=Number(item.bet365Reference?.decimalOdd);return item.bet365Reference?.bookmaker==='Bet365'&&Number.isFinite(odd)&&odd>1&&!!item.bet365Reference?.quoteTimestamp;}
function governedConsensusCandidate(item={}){return item?.radarState!=='BLOCKED'&&item?.ruleStatus!=='BLOCKED';}
function crossProviderCoverage(accepted=[],{required=false}={}){const all=Array.isArray(accepted)?accepted:[],covered=required?all.filter(hasValidBet365Reference):all,rejected=required?all.filter(item=>!hasValidBet365Reference(item)):[],events=values=>new Set(values.map(coverageEventKey)).size;return{covered,rejected,metrics:{required,candidatesReceived:all.length,eventsReceived:events(all),candidatesCovered:covered.length,eventsCovered:events(covered),candidatesRejected:rejected.length,eventsRejected:events(rejected),reason:rejected.length?'BET365_REFERENCE_NOT_COVERED':null}};}
function requiredSelections(item={}){return taxonomy.requiredSelectionsForMarket(item);}

// FASE 6 root cause (2026-07-30): line-bearing families (totals, handicap) fragment
// consensus grouping by the exact numeric line, so a fixed pool of bookmakers splits across
// many line-buckets and rarely reaches MIN_VALID_BOOKMAKERS in any single one, while 1X2/BTTS/
// draw-no-bet/double-chance never fragment and clear the same bar easily. Bet365-line-first:
// since Bet365 verification is mandatory for every candidate downstream anyway (a candidate on
// a line Bet365 never quotes can never pass BET365_REFERENCE_NOT_COVERED later), candidate
// generation is restricted to the exact line Bet365 itself quotes for that event/family/period
// -- never merging distinct lines as equal, never lowering MIN_VALID_BOOKMAKERS, never touching
// NO_LINE_MARKET_FAMILIES (which were never fragmented and are left untouched). When Bet365
// doesn't quote that market at all, every line is still considered, exactly as before.
function bet365CanonicalLines(accepted=[]){
  const lines=new Map();
  for(const item of accepted){
    if(String(item.bookmaker||'').trim().toLowerCase()!=='bet365')continue;
    const dimensions=quoteDimensions(item);
    if(dimensions.line===null)continue;
    const key=[String(item.eventId).toLowerCase(),dimensions.family,dimensions.period].join('|');
    if(!lines.has(key))lines.set(key,dimensions.line);
  }
  return lines;
}
function buildMarketConsensus(accepted,rejected,nowMs=Date.now()){
  const output=[],blockedKeys=new Set(),grouped=new Map(),bet365Lines=bet365CanonicalLines(accepted);
  function addBlocked(item,reason){const key=dedupKey(item);if(blockedKeys.has(key))return;blockedKeys.add(key);const codes=[...new Set([reason.toUpperCase(),'MODEL_METRICS_MISSING','DEMO_METRICS_BLOCKED'])];output.push({...item,radarState:'BLOCKED',ruleStatus:'BLOCKED',confidence:0,expectedValue:0,expectedEdge:0,dataQuality:0,risk:100,modelProbabilityPct:undefined,fairOdd:undefined,reasonCodes:codes,blockedReasons:codes,metricsSource:{odds:'provider',modelProbabilityPct:'missing',confidence:'missing',expectedValue:'missing',expectedEdge:'missing',dataQuality:'missing',risk:'missing',mode:`blocked_market_consensus_${reason}`}});}
  for(const item of accepted){const required=requiredSelections(item);if(!required||!taxonomy.autoEligibleMarketQuote(item)){reject(rejected,'market_exploratory_only',item);continue;}const selection=canonicalSelection(item.selection);if(!required.includes(selection)){reject(rejected,'market_incomplete',item);continue;}const ageMs=quoteAgeMs(item.quoteTimestamp,nowMs);if(!Number.isFinite(ageMs)||ageMs<0||ageMs>MAX_QUOTE_AGE_MS){reject(rejected,'stale_quote',item);continue;}const normalized={...item,selection,quoteAgeMs:ageMs};const itemDimensions=quoteDimensions(normalized);if(itemDimensions.line!==null){const bet365Key=[String(normalized.eventId).toLowerCase(),itemDimensions.family,itemDimensions.period].join('|'),bet365Line=bet365Lines.get(bet365Key);if(bet365Line!==undefined&&itemDimensions.line!==bet365Line){reject(rejected,'non_bet365_line_skipped',normalized);continue;}}const key=consensusKey(normalized);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(normalized);}
  for(const items of grouped.values()){
    const eventId=items[0].eventId,identity=taxonomy.marketIdentity(items[0]),required=requiredSelections(items[0]),byBook=new Map();
    for(const item of items){const bookKey=canonicalBookmakerKey(item.bookmaker);if(!byBook.has(bookKey))byBook.set(bookKey,new Map());const book=byBook.get(bookKey),existing=book.get(item.selection);if(!existing||item.odd>existing.odd)book.set(item.selection,item);}
    const validBooks=[];
    for(const[bookmaker,quotes]of byBook.entries()){if(!required.every(selection=>quotes.has(selection))){for(const item of quotes.values()){reject(rejected,'market_incomplete',item);addBlocked(item,'market_incomplete');}continue;}const implied=required.map(selection=>1/quotes.get(selection).odd),overround=implied.reduce((sum,value)=>sum+value,0);if(!Number.isFinite(overround)||overround<=0){for(const item of quotes.values())reject(rejected,'invalid_decimal_odd',item);continue;}validBooks.push({bookmaker,quotes,overround,noVig:Object.fromEntries(required.map((selection,index)=>[selection,implied[index]/overround]))});}
    if(validBooks.length<MIN_VALID_BOOKMAKERS){for(const item of items){reject(rejected,'insufficient_bookmakers',item);addBlocked(item,'insufficient_bookmakers');}continue;}
    for(const selection of required){
      const probabilities=validBooks.map(book=>book.noVig[selection]*100),consensusProbabilityPct=round2(mean(probabilities)),dispersionPct=round2(stddev(probabilities)),rangePct=round2(Math.max(...probabilities)-Math.min(...probabilities));
      if(dispersionPct>MAX_CONSENSUS_STDDEV_PCT||rangePct>MAX_CONSENSUS_RANGE_PCT){for(const book of validBooks){const item=book.quotes.get(selection);reject(rejected,'unstable_consensus',item);addBlocked(item,'unstable_consensus');}continue;}
      const quotes=validBooks.map(book=>book.quotes.get(selection)),best=quotes.reduce((maximum,item)=>item.odd>maximum.odd?item:maximum,quotes[0]),bestImpliedPct=round2(100/best.odd),fairOdd=round2(100/consensusProbabilityPct),expectedValue=round2(((consensusProbabilityPct/100)*best.odd-1)*100),expectedEdge=round2(consensusProbabilityPct-bestImpliedPct),freshestAgeMs=Math.min(...quotes.map(item=>item.quoteAgeMs)),oldestAgeMs=Math.max(...quotes.map(item=>item.quoteAgeMs)),freshnessPenalty=Math.min(25,(oldestAgeMs/MAX_QUOTE_AGE_MS)*25),stabilityPenalty=Math.min(35,dispersionPct*3+rangePct),dataQuality=round2(Math.max(0,Math.min(100,55+validBooks.length*8-freshnessPenalty-stabilityPenalty))),confidence=round2(Math.max(0,Math.min(100,dataQuality-dispersionPct*1.5))),risk=round2(Math.max(0,Math.min(100,100-confidence+dispersionPct+Math.max(0,-expectedValue)))),positive=expectedValue>0&&expectedEdge>0,blockCodes=positive?[]:[expectedValue<=0?'NON_POSITIVE_EXPECTED_VALUE':null,expectedEdge<=0?'NON_POSITIVE_EDGE':null].filter(Boolean),market=canonicalPipelineMarket(best),dimensions=quoteDimensions(best);
      output.push({...best,market,family:dimensions.family,period:dimensions.period,line:dimensions.line,team:dimensions.team,player:dimensions.player,opportunityId:`CONSENSUS-${eventId}-${identity}-${selection}`.replace(/[^A-Za-z0-9_-]+/g,'-'),selection,odd:best.odd,entryOdd:best.odd,currentOdd:best.odd,bookmaker:best.bookmaker,provider:best.bookmaker,radarState:positive?'ANALYZE':'BLOCKED',ruleStatus:positive?'PASSED':'BLOCKED',modelProbabilityPct:consensusProbabilityPct,fairOdd,expectedValue,expectedEdge,confidence,dataQuality,risk,availableOdds:quotes.map(item=>({bookmaker:item.bookmaker,decimalOdd:item.odd,quoteTimestamp:item.quoteTimestamp,noVigProbabilityPct:round2(validBooks.find(book=>book.bookmaker===canonicalBookmakerKey(item.bookmaker)).noVig[selection]*100),period:item.period||'full_match',line:Number.isFinite(Number(item.line))?Number(item.line):null,team:item.team||null,player:item.player||null})).sort((a,b)=>a.bookmaker.localeCompare(b.bookmaker)),consensusTrace:{model:'market-consensus-v2-exact-identity',marketIdentity:identity,minValidBookmakers:MIN_VALID_BOOKMAKERS,validBookmakers:validBooks.length,requiredSelections:required,consensusProbabilityPct,dispersionPct,rangePct,thresholds:{maxQuoteAgeMs:MAX_QUOTE_AGE_MS,maxStddevPct:MAX_CONSENSUS_STDDEV_PCT,maxRangePct:MAX_CONSENSUS_RANGE_PCT},quoteAgeMs:{freshest:freshestAgeMs,oldest:oldestAgeMs}},reasonCodes:blockCodes,blockedReasons:blockCodes,metricsSource:{odds:'provider',modelProbabilityPct:'market_consensus_no_vig',fairOdd:'market_consensus_no_vig',expectedValue:'observable_market_consensus',expectedEdge:'observable_market_consensus',confidence:'observable_consensus_stability',dataQuality:'observable_bookmaker_depth_freshness_stability',risk:'observable_consensus_stability_value',mode:'market_consensus_v1'}});
    }
  }
  return output;
}

async function audit(env,type,data={}){const entry={type,at:nowIso(),...data};if(env?.LIVE_KV?.put){try{await env.LIVE_KV.put(`feed:audit:${entry.at}:${Math.random().toString(36).slice(2)}`,JSON.stringify(entry),{expirationTtl:60*60*24*30});}catch{}try{await env.LIVE_KV.put('feed:audit:last',JSON.stringify(entry),{expirationTtl:60*60*24*30});}catch{}}return entry;}
function metricSource(value,presentSource){return value===undefined||value===null||value===''?'missing':presentSource;}
// Issue #837 (CEO directive, diagnostic-only): duplicate_opportunity is rejected here purely by
// dedupKey collision, but the aggregate {reason:count} view in rejectionReasons()/
// marketFamilySurvivalTable() discards the actual colliding items, making the root cause
// (same bookmaker double-counted across regions? bookmaker missing from the key? selection
// aliasing collision? a provider adapter emitting the same quote twice?) unobservable from
// existing logs. This capture is purely additive telemetry -- it never reads back into the
// accept/reject decision, never changes iteration order, and is capped at 20 samples so an
// abnormal feed can never make the audit-only response unbounded.
const MAX_DUPLICATE_DIAGNOSTIC_SAMPLES = 20;
function duplicateDiagnosticSnapshot(normalized,rawMarket,rawSelection,key,feedSource,nowMs){
  return{opportunityId:normalized.opportunityId,eventId:normalized.eventId,bookmakerOriginal:normalized.bookmaker,bookmakerCanonical:canonicalBookmakerKey(normalized.bookmaker),marketOriginal:rawMarket,marketCanonical:normalized.market,selectionOriginal:rawSelection,selectionCanonical:canonicalSelection(normalized.selection),period:normalized.period,line:normalized.line,odd:normalized.odd,quoteTimestamp:normalized.quoteTimestamp,quoteAgeSeconds:Math.round(quoteAgeMs(normalized.quoteTimestamp,nowMs)/1000),dedupKey:key,provider:normalized.provider,feedSource:feedSource||null};
}
function normalizeFeed(raw,options={}){
  const requireRealMetrics=options.requireRealMetrics===true,accepted=[],rejected=[],seen=new Map(),duplicateDiagnostics=[],feedSource=raw?.source||null,nowMs=Date.now(),events=Array.isArray(raw?.events)?raw.events:[];
  for(const event of events){
    const eventId=String(event?.id||event?.eventId||'').trim(),sport=String(event?.sport||'').trim().toLowerCase(),competition=String(event?.competition||event?.league||'').trim(),startsAt=validDate(event?.startsAt||event?.startTime||event?.kickoff),homeTeam=String(event?.homeTeam||event?.home||'').trim(),awayTeam=String(event?.awayTeam||event?.away||'').trim(),status=String(event?.status||'').trim().toLowerCase(),eventMissing=!eventId||!sport||!competition||!startsAt||!homeTeam||!awayTeam||!status,started=startsAt&&Date.parse(startsAt)<=Date.now(),odds=Array.isArray(event?.odds)?event.odds:[];
    for(const quote of odds){
      const dimensions=quoteDimensions(quote),market=canonicalPipelineMarket(quote),selection=String(quote?.selection||'').trim(),bookmaker=String(quote?.bookmaker||quote?.provider||raw?.source||'').trim(),quoteTimestamp=validDate(quote?.timestamp||quote?.quoteTimestamp||raw?.fetchedAt),decimalOdd=Number(quote?.decimalOdd??quote?.odd??quote?.price),rawMarket=String(quote?.market||quote?.family||'').trim(),rawSelection=String(quote?.selection||'').trim();
      if(eventMissing||!market||!selection||!bookmaker||!quoteTimestamp){reject(rejected,'missing_required_fields',{event,quote});continue;}if(!Number.isFinite(decimalOdd)||decimalOdd<=1){reject(rejected,'invalid_decimal_odd',{event,quote});continue;}if(!ALLOWED_STATUS.has(status)||started){reject(rejected,'event_not_allowed_or_started',{eventId,status,startsAt});continue;}
      const candidate={market,family:dimensions.family,period:dimensions.period,line:dimensions.line,team:dimensions.team,player:dimensions.player},recognized=ALLOWED_MARKETS.has(market)||ALLOWED_MARKETS.has(dimensions.family);
      if(!recognized||!taxonomy.autoEligibleMarketQuote(candidate)){reject(rejected,'market_exploratory_only',{eventId,market,dimensions});continue;}
      const normalized={opportunityId:`INGEST-${eventId}-${taxonomy.marketIdentity(candidate)}-${selection}-${bookmaker}`.replace(/[^A-Za-z0-9_-]+/g,'-'),eventId,sport,competition,startTime:startsAt,kickoff:startsAt,homeTeam,awayTeam,market,family:dimensions.family,period:dimensions.period,line:dimensions.line,team:dimensions.team,player:dimensions.player,selection,odd:decimalOdd,entryOdd:decimalOdd,currentOdd:decimalOdd,bookmaker,provider:bookmaker,quoteTimestamp,status:'PRE_MATCH',quoteStatus:'VERIFICADA',radarState:quote.radarState||(requireRealMetrics?'ANALYZE':'OPPORTUNITY'),confidence:requireRealMetrics?quote.confidence:(quote.confidence??70),expectedValue:requireRealMetrics?quote.expectedValue:(quote.expectedValue??4),expectedEdge:requireRealMetrics?quote.expectedEdge:(quote.expectedEdge??3),dataQuality:requireRealMetrics?quote.dataQuality:(quote.dataQuality??75),risk:requireRealMetrics?quote.risk:(quote.risk??40),projectedClosingOdd:quote.projectedClosingOdd,fairOdd:quote.fairOdd,modelProbabilityPct:quote.modelProbabilityPct,ruleStatus:quote.ruleStatus||(requireRealMetrics?'UNKNOWN':'PASSED'),reasonCodes:[],blockedReasons:[],metricsSource:{odds:'provider',modelProbabilityPct:metricSource(quote.modelProbabilityPct,requireRealMetrics?'model':'demo'),confidence:metricSource(quote.confidence,requireRealMetrics?'model':'demo'),expectedValue:metricSource(quote.expectedValue,requireRealMetrics?'model':'demo'),expectedEdge:metricSource(quote.expectedEdge,requireRealMetrics?'model':'demo'),dataQuality:metricSource(quote.dataQuality,requireRealMetrics?'model':'demo'),risk:metricSource(quote.risk,requireRealMetrics?'model':'demo'),mode:requireRealMetrics?'real_model_metrics':'demo_or_fixture_metrics'},odds:{current:decimalOdd,market:quote.marketOdd||decimalOdd,verified:true},discardedMarketConsensus:Array.isArray(event?.discardedMarketConsensus)?event.discardedMarketConsensus:[]};
      const key=dedupKey(normalized);
      if(seen.has(key)){
        reject(rejected,'duplicate_opportunity',normalized);
        if(duplicateDiagnostics.length<MAX_DUPLICATE_DIAGNOSTIC_SAMPLES){
          const firstSeen=seen.get(key);
          duplicateDiagnostics.push({dedupKey:key,firstSeen,duplicate:duplicateDiagnosticSnapshot(normalized,rawMarket,rawSelection,key,feedSource,nowMs)});
        }
        continue;
      }
      seen.set(key,duplicateDiagnosticSnapshot(normalized,rawMarket,rawSelection,key,feedSource,nowMs));accepted.push(normalized);
    }
  }
  return{accepted:requireRealMetrics?buildMarketConsensus(accepted,rejected,Date.now()):accepted,rejected,duplicateDiagnostics};
}
function isInlineBet365(item={}){return String(item.bookmaker||item.provider||'').trim().toLowerCase()==='bet365';}
function attachInlineBet365Reference(item={}){if(hasValidBet365Reference(item))return item;const decimalOdd=Number(item.odd??item.currentOdd??item.entryOdd),quoteTimestamp=validDate(item.quoteTimestamp);if(!isInlineBet365(item)||!Number.isFinite(decimalOdd)||decimalOdd<=1||!quoteTimestamp)return item;return{...item,bet365Reference:{eventId:item.eventId||null,bookmaker:'Bet365',market:item.market,family:item.family||taxonomy.canonicalMarketFamily(item.market),period:item.period||'full_match',line:Number.isFinite(Number(item.line))?Number(item.line):null,team:item.team||null,player:item.player||null,selection:item.selection,decimalOdd,quoteTimestamp,source:'inline_provider_quote'},bet365JoinDiagnostics:{source:'inline_provider_quote',reused:true,remoteRequestAvoided:true}};}
function reuseInlineBet365References(accepted=[]){const opportunities=(Array.isArray(accepted)?accepted:[]).map(attachInlineBet365Reference),reused=opportunities.filter(item=>item.bet365JoinDiagnostics?.source==='inline_provider_quote').length;return{opportunities,reused};}
async function fetchRemoteFeed(env,fetchImpl=fetch){return fetchProviderFeed(env,fetchImpl);}
async function getRawFeed({env={},source='fixture',fetchImpl,requestedProvider,allowRemote}={}){if(source==='remote'){const orchestrated=await orchestrateProviderFetch({env,requestedProvider,allowRemote,fetchImpl});return{raw:orchestrated.raw||{source:'blocked',fetchedAt:nowIso(),events:[]},orchestration:orchestrated};}return{raw:buildFixtureFeed(),orchestration:null};}
async function enrichRawWithConsensus({raw,env={},source,selectedProvider,fetchImpl}={}){
  const events=Array.isArray(raw?.events)?raw.events:[];
  const disabled=source!=='remote'||selectedProvider!=='the-odds-api'||!String(env.BETPRO_ODDS_API_IO_KEY||'').trim()||!events.length||typeof bet365Adapter.fetchOddsApiIoConsensusBatch!=='function';
  if(disabled)return{raw,metrics:{requested:false,candidates:events.length,enriched:0,error:null,diagnostics:null}};
  try{
    const feed=await bet365Adapter.fetchOddsApiIoConsensusBatch(env,fetchImpl||fetch,Date.now(),events);
    const enrichedById=new Map((Array.isArray(feed?.events)?feed.events:[]).map(event=>[String(event?.id||event?.eventId||''),event]).filter(([id])=>id));
    const mergedEvents=events.map(event=>{const enriched=enrichedById.get(String(event?.id||event?.eventId||''));return enriched?{...event,...enriched,odds:Array.isArray(enriched.odds)?enriched.odds:event.odds}:event;});
    return{raw:{...raw,events:mergedEvents},metrics:{requested:true,candidates:events.length,enriched:enrichedById.size,error:null,diagnostics:feed?.discovery||null}};
  }catch(error){
    return{raw,metrics:{requested:true,candidates:events.length,enriched:0,error:String(error?.message||error),diagnostics:null}};
  }
}
async function enrichWithBet365({accepted,env,source,selectedProvider,fetchImpl}){if(source!=='remote'||selectedProvider!=='the-odds-api'||!String(env.BETPRO_ODDS_API_IO_KEY||'').trim())return{accepted,metrics:{requested:false,reused:0,joined:0,unmatched:accepted.length,error:null,diagnostics:null}};const inline=reuseInlineBet365References(accepted),uncovered=inline.opportunities.filter(item=>!hasValidBet365Reference(item));if(!uncovered.length)return{accepted:inline.opportunities,metrics:{requested:false,reused:inline.reused,joined:inline.opportunities.length,unmatched:0,error:null,diagnostics:{source:'inline_provider_quote',remoteRequestAvoided:true}}};try{const feed=await bet365Adapter.fetchBet365PrematchFeed(env,fetchImpl||fetch),joined=joinBet365Feed(uncovered,feed),byId=new Map(joined.opportunities.map(item=>[item.opportunityId,item])),merged=inline.opportunities.map(item=>hasValidBet365Reference(item)?item:(byId.get(item.opportunityId)||item));return{accepted:merged,metrics:{requested:true,reused:inline.reused,events:feed.events.length,joined:inline.reused+joined.joined,unmatched:joined.unmatched,error:null,diagnostics:{inlineReused:inline.reused,remote:joined.diagnostics||null}}};}catch(error){return{accepted:inline.opportunities,metrics:{requested:true,reused:inline.reused,joined:inline.reused,unmatched:uncovered.length,error:String(error?.message||error),diagnostics:{inlineReused:inline.reused}}};}}
async function enrichWithIntelligence({accepted,env,source,fetchImpl}){if(source!=='remote')return{accepted,metrics:{requested:false,joined:0,failed:0,errors:[]}};const joined=await joinIntelligenceEvidence(accepted,env,fetchImpl||fetch);return{accepted:joined.opportunities,metrics:joined.metrics};}
async function runFeedPickPipeline({env={},source='fixture',fetchImpl,requestedProvider='auto',allowRemote=false}={}){const fetchedAt=nowIso();if(source==='remote')await reserveCriticalWindow(env,Date.parse(fetchedAt));await audit(env,'ingestion_started',{source});let raw,providerError=null,orchestration=null;try{const got=await getRawFeed({env,source,fetchImpl,requestedProvider,allowRemote});raw=got.raw;orchestration=got.orchestration;if(orchestration?.blocked)providerError=orchestration.errorType||'provider_blocked';}catch(error){providerError=String(error?.message||error);await audit(env,'provider_error',{source,error:providerError});raw={source,fetchedAt,events:[]};}const selectedProvider=orchestration?.selectedProvider||(source==='fixture'?'fixture':null),rawConsensus=await enrichRawWithConsensus({raw,env,source,selectedProvider,fetchImpl});raw=rawConsensus.raw;const normalized=normalizeFeed(raw,{requireRealMetrics:source==='remote'}),reference=await enrichWithBet365({accepted:normalized.accepted,env,source,selectedProvider,fetchImpl}),coverage=crossProviderCoverage(reference.accepted,{required:source==='remote'&&selectedProvider==='the-odds-api'}),intelligence=await enrichWithIntelligence({accepted:coverage.covered,env,source,fetchImpl}),accepted=intelligence.accepted,rejected=normalized.rejected,acceptedForReview=accepted.filter(governedConsensusCandidate),reasons=rejectionReasons(rejected),consensusMetrics={processed:accepted.length,eligible:acceptedForReview.length,generated:accepted.filter(item=>String(item.consensusTrace?.model||'').startsWith('market-consensus')).length,blockedInsufficientBookmakers:reasons.insufficient_bookmakers||0,blockedIncompleteMarket:reasons.market_incomplete||0,blockedInvalidOdds:reasons.invalid_decimal_odd||0,blockedStale:reasons.stale_quote||0,blockedUnstableConsensus:reasons.unstable_consensus||0,exploratoryOnly:reasons.market_exploratory_only||0,preNormalizationRecovery:rawConsensus.metrics,coverage:coverage.metrics,bet365Reference:reference.metrics,intelligenceEvidence:intelligence.metrics};await audit(env,'data_accepted',{count:acceptedForReview.length,processed:accepted.length});const pipeline=await orchestratePickPipeline(accepted),completedAt=nowIso(),blockers=[...new Set(pipeline.discarded.flatMap(item=>item.blockedReasons||item.reasonCodes||[]))],result={ok:!providerError,ready:!providerError&&blockers.length===0&&!!pipeline.bestPick,blockers,source:raw.source||source,fetchedAt,dryRun:true,requestedProvider,selectedProvider,fallbackUsed:!!orchestration?.fallbackUsed,attempts:orchestration?.attempts||[],providerHealth:orchestration?.providerHealth||null,startedAt:fetchedAt,completedAt,durationMs:Date.parse(completedAt)-Date.parse(fetchedAt),quota:orchestration?.providerHealth?.find(provider=>provider.providerId===selectedProvider)?.quota||null,freshness:orchestration?.freshness||null,eventsReceived:Array.isArray(raw.events)?raw.events.length:0,opportunitiesAccepted:acceptedForReview.length,opportunitiesRejected:rejected.length,rejectionReasons:reasons,bestPick:pipeline.bestPick,picks:pipeline.picks,blocked:pipeline.discarded,marketFamilySurvival:marketFamilySurvivalTable({rejected,accepted,picks:pipeline.picks}),duplicateOpportunityDiagnostics:normalized.duplicateDiagnostics||[],metrics:{...pipeline.metrics,consensus:consensusMetrics,providerError},twitterPreview:pipeline.tweetPreview,telegramPreview:pipeline.telegramPreview,safety:pipeline.safety,externalEffects:{xPublished:false,telegramSent:false,betPlaced:false,paymentExecuted:false}};if(env?.LIVE_KV?.put)try{await env.LIVE_KV.put(CACHE_KEY,JSON.stringify(result),{expirationTtl:PICK_PREVIEW_CACHE_TTL_SECONDS});}catch{}return result;}
function rejectionReasons(rejected){return rejected.reduce((accumulator,row)=>{accumulator[row.reason]=(accumulator[row.reason]||0)+1;return accumulator;},{});}
// FASE 6 (2026-07-31): per-family survival table -- built ONLY from the real rejected/accepted/
// picks arrays this exact scan produced, never estimated or backfilled. A rejection whose
// market identity was never even determined (a malformed provider payload rejected before
// quoteDimensions() could run) is bucketed under FAMILY_UNCLASSIFIED rather than guessed.
const FAMILY_UNCLASSIFIED='sin_identidad_de_mercado_determinable';
function rejectionFamily(entry){
  const item=entry?.item;
  if(item?.family)return item.family;
  if(item?.dimensions?.family)return item.dimensions.family;
  const quote=item?.quote;
  if(quote){try{return quoteDimensions(quote).family||FAMILY_UNCLASSIFIED;}catch{return FAMILY_UNCLASSIFIED;}}
  const market=item?.market;
  if(market){try{return quoteDimensions({market}).family||FAMILY_UNCLASSIFIED;}catch{return FAMILY_UNCLASSIFIED;}}
  return FAMILY_UNCLASSIFIED;
}
function survivalRow(byFamily,family){if(!byFamily.has(family))byFamily.set(family,{family,requested:0,normalized:0,threeOrMoreBookmakers:0,bet365Verified:0,exactIdentity:0,positiveValue:0,committeeApproved:0,eligibleForReview:0,rejectionReasons:{}});return byFamily.get(family);}
function marketFamilySurvivalTable({rejected=[],accepted=[],picks=[]}={}){
  const byFamily=new Map();
  for(const entry of rejected){const row=survivalRow(byFamily,rejectionFamily(entry));row.requested+=1;row.rejectionReasons[entry.reason]=(row.rejectionReasons[entry.reason]||0)+1;}
  for(const item of accepted){const row=survivalRow(byFamily,item.family||FAMILY_UNCLASSIFIED);row.requested+=1;row.normalized+=1;row.exactIdentity+=1;if(Number(item.consensusTrace?.validBookmakers||0)>=MIN_VALID_BOOKMAKERS)row.threeOrMoreBookmakers+=1;if(hasValidBet365Reference(item))row.bet365Verified+=1;if(item.radarState==='ANALYZE'||item.ruleStatus==='PASSED')row.positiveValue+=1;}
  for(const pick of picks){const row=survivalRow(byFamily,pick.market?.family||FAMILY_UNCLASSIFIED);row.committeeApproved+=1;row.eligibleForReview+=1;}
  return[...byFamily.values()].sort((left,right)=>right.requested-left.requested);
}
async function feedStatus(env={}){return{ok:true,sourceDefault:'fixture',dryRun:true,kvConfigured:!!env.LIVE_KV,remoteConfigured:providerStatus(env).configured,provider:providerStatus(env),providers:await registry(env),allowedMarkets:[...ALLOWED_MARKETS],cacheKey:CACHE_KEY};}
async function providersStatus(env={}){return{ok:true,dryRun:true,providers:await registry(env)};}
async function providersTest({env={},body={},fetchImpl}={}){const remote=body.source==='remote'||body.provider||body.requestedProvider,allowRemote=body.confirmRemote===true&&body.dryRun!==false;return runFeedPickPipeline({env,source:remote?'remote':'fixture',requestedProvider:body.provider||body.requestedProvider||'auto',allowRemote,fetchImpl});}
async function runProvidersDry({env={},body={},fetchImpl}={}){const remote=body.source==='remote'||body.provider||body.requestedProvider,allowRemote=body.confirmRemote===true&&body.dryRun!==false;return runFeedPickPipeline({env,source:remote?'remote':'fixture',requestedProvider:body.provider||body.requestedProvider||'auto',allowRemote,fetchImpl});}

module.exports={ALLOWED_MARKETS,MARKET_SELECTIONS,CACHE_KEY,PICK_PREVIEW_CACHE_TTL_SECONDS,normalizeFeed,runFeedPickPipeline,feedStatus,providersStatus,providersTest,runProvidersDry,fetchRemoteFeed,buildFixtureFeed,dedupKey,consensusKey,quoteDimensions,canonicalPipelineMarket,buildMarketConsensus,marketFamilySurvivalTable,enrichRawWithConsensus,enrichWithBet365,enrichWithIntelligence,coverageEventKey,hasValidBet365Reference,governedConsensusCandidate,crossProviderCoverage,attachInlineBet365Reference,reuseInlineBet365References};