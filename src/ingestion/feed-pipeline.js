const { orchestratePickPipeline } = require('../orchestration/pick-pipeline-orchestrator');
const { buildFixtureFeed } = require('./feed-fixtures');
const { fetchProviderFeed, providerStatus } = require('./provider-adapters');
const { registry, orchestrateProviderFetch } = require('./provider-orchestrator');
const bet365Adapter = require('./odds-api-io-bet365-resilient-adapter');
const { fetchApiFootballBet365Reference } = require('./api-football-bet365-reference');
const { joinBet365Feed } = require('./bet365-reference-joiner');
const { joinIntelligenceEvidence } = require('../intelligence/intelligence-evidence-join');
const taxonomy = require('./prematch-market-taxonomy');
const marketNormalizer = require('./bet365-market-normalizer');
const { reserveCriticalWindow } = require('../intelligence/api-football-priority-reservation');
const { canonicalBookmakerKey } = require('./bookmaker-canonicalization');
const { persistShotsShadowObservation, SHOTS_FAMILIES: SHOTS_SHADOW_FAMILIES } = require('../intelligence/shots-shadow-observations');
const { deriveLambdas, scoreGrid, settlementProfileFromGrid, conditionalWinProbability } = require('../intelligence/sporting-probability-model-base');

const ALLOWED_MARKETS = new Set([...taxonomy.AUTO_ELIGIBLE_PREMATCH_MARKET_FAMILIES, 'total_goals_over_2_5', 'both_teams_to_score']);
const ALLOWED_STATUS = new Set(['scheduled', 'not_started', 'pre_match']);
const MARKET_SELECTIONS = Object.freeze({match_winner:['home','draw','away'],total_goals_over_2_5:['over','under'],both_teams_to_score:['yes','no']});
// 2026-09-03 owner-authorized global policy: Bet365 is the ONLY bookmaker queried, retained,
// priced or published across LIVE, PREMATCH and combinations (docs/LIVE_POLICY_AUTHORITY.md,
// issue #837). Any non-Bet365 bookmaker row reaching this boundary is discarded.
const MIN_VALID_BOOKMAKERS = 1;
const MAX_QUOTE_AGE_MS = 15 * 60 * 1000;
const MAX_CONSENSUS_STDDEV_PCT = 8;
const MAX_CONSENSUS_RANGE_PCT = 15;
const CACHE_KEY = 'feed:ingestion:last-preview:v1';
const PICK_PREVIEW_CACHE_TTL_SECONDS = 1200;
const BET365_RECOVERY_ROTATION_KEY = 'feed:prematch:bet365-recovery-rotation:v1';
const API_FOOTBALL_RECOVERY_ROTATION_KEY = 'feed:prematch:api-football-recovery-rotation:v1';
const BET365_RECOVERY_ROTATION_TTL_SECONDS = 24 * 60 * 60;

function round2(value){return Math.round(Number(value||0)*100)/100;}
function mean(values){return values.reduce((sum,value)=>sum+value,0)/(values.length||1);}
function stddev(values){const average=mean(values);return Math.sqrt(mean(values.map(value=>(value-average)**2)));}
function canonicalSelection(value){
  const normalized=String(value||'').trim().toLowerCase().replace(/\s+/g,'_');
  const aliases={h:'home',home_team:'home',local:'home','1':'home',d:'draw',tie:'draw',x:'draw','0':'draw',a:'away',away_team:'away',visitante:'away','2':'away',over_2_5:'over',over25:'over',over:'over',under_2_5:'under',under25:'under',under:'under',btts_yes:'yes',yes:'yes',si:'yes',true:'yes',btts_no:'no',no:'no',false:'no','1x':'home_or_draw',x2:'away_or_draw','12':'home_or_away'};
  return aliases[normalized]||marketNormalizer.canonicalSelection(normalized);
}
const NO_LINE_MARKET_FAMILIES=new Set(['match_winner','h2h','double_chance','draw_no_bet','btts','both_teams_to_score']);
function quoteDimensions(item={}){const market=String(item.market||item.family||'').trim(),period=String(item.period||'full_match').trim(),team=String(item.team||'').trim(),player=String(item.player||'').trim(),family=taxonomy.canonicalMarketFamily(item.family||market),line=Number(item.line);return{market,family,period,line:NO_LINE_MARKET_FAMILIES.has(family)?null:(Number.isFinite(line)?line:null),team:team||null,player:player||null};}
function canonicalPipelineMarket(item={}){const dimensions=quoteDimensions(item);if(dimensions.family==='total_goals'&&dimensions.period==='full_match'&&dimensions.line===2.5)return'total_goals_over_2_5';if(dimensions.family==='btts'&&dimensions.period==='full_match')return'both_teams_to_score';return dimensions.family;}
function consensusKey(item){return[String(item.eventId).toLowerCase(),taxonomy.marketIdentity(item)].join('|');}
function quoteAgeMs(timestamp,nowMs=Date.now()){return nowMs-Date.parse(timestamp);}
function dedupKey(item){return[item.eventId,taxonomy.marketIdentity(item),item.selection,item.bookmaker].map(value=>String(value).toLowerCase()).join('|');}
function reject(rejections,reason,item){rejections.push({reason,item});}
function nowIso(){return new Date().toISOString();}
function validDate(value){const time=Date.parse(value);return Number.isFinite(time)?new Date(time).toISOString():null;}
function coverageEventKey(item={}){return[item.eventId,item.homeTeam,item.awayTeam,item.kickoff||item.startTime].map(value=>String(value||'').trim().toLowerCase()).join('|');}
function validInlineBet365Odd(item={},nowMs=Date.now()){const quotes=Array.isArray(item.availableOdds)?item.availableOdds:[];return quotes.find(quote=>{if(canonicalBookmakerKey(quote?.bookmaker)!=='bet365')return false;const odd=Number(quote?.decimalOdd),timestamp=validDate(quote?.quoteTimestamp),age=timestamp?quoteAgeMs(timestamp,nowMs):NaN;return Number.isFinite(odd)&&odd>1&&Number.isFinite(age)&&age>=0&&age<=MAX_QUOTE_AGE_MS;})||null;}
function hasValidBet365Reference(item={}){const odd=Number(item.bet365Reference?.decimalOdd),timestamp=validDate(item.bet365Reference?.quoteTimestamp),age=timestamp?quoteAgeMs(timestamp):NaN;const external=item.bet365Reference?.bookmaker==='Bet365'&&Number.isFinite(odd)&&odd>1&&Number.isFinite(age)&&age>=0&&age<=MAX_QUOTE_AGE_MS;return external||!!validInlineBet365Odd(item);}
function governedConsensusCandidate(item={}){return item?.radarState!=='BLOCKED'&&item?.ruleStatus!=='BLOCKED';}
// 2026-08-14 CEO architecture directive: expensive per-fixture sporting evidence gathering
// (joinIntelligenceEvidence) must be spent ONLY on candidates that could still realistically
// become a real pick. Every check here is computed purely from data already fetched (no network
// call) -- it mirrors gates buildMarketConsensus/crossProviderCoverage already enforce upstream,
// made explicit and re-verified at this exact governed boundary so the expensive stage never
// silently inherits a stale/malformed item, and so real observability (skippedCheapGate) can
// prove the boundary is actually doing something. Never relaxes MIN_VALID_BOOKMAKERS, Bet365,
// freshness (<=900s, the same MAX_QUOTE_AGE_MS already enforced), or positive EV -- and never
// caps the NUMBER of candidates that pass: every candidate that could still become a pick gets
// full evidence, no global top-K.
function stillPlausiblePick(item={},nowMs=Date.now()){
  const kickoffMs=Date.parse(item.kickoff||item.startTime||item.startsAt||'');
  if(!Number.isFinite(kickoffMs)||kickoffMs<=nowMs)return false;
  if(!ALLOWED_MARKETS.has(item.market)&&!ALLOWED_MARKETS.has(item.family))return false;
  if(!hasValidBet365Reference(item))return false;
  if(Number(item.consensusTrace?.validBookmakers||0)<MIN_VALID_BOOKMAKERS)return false;
  if(!Number.isFinite(Number(item.modelProbabilityPct))||!Number.isFinite(Number(item.fairOdd)))return false;
  // A BET365_INDEPENDENT candidate (Bet365-only pricing, see buildMarketConsensus above) reports
  // expectedValue/expectedEdge as pending (0), by design -- comparing Bet365's own price against
  // its own de-vigged probability is circular and can never be a real value signal. Its actual
  // go/no-go always comes later from applySportingProbabilityModel's independent sporting-model
  // lane (orchestratePickPipeline), never from this consensus-derived EV check, so this specific
  // gate is skipped for that lane only -- every other check here (kickoff, allowed market, a
  // valid Bet365 reference, finite probability/fair-odd, and not already BLOCKED) still applies.
  const independentValueLane=item.valueLane==='BET365_INDEPENDENT'||item.consensusTrace?.valueLane==='BET365_INDEPENDENT';
  if(!independentValueLane&&!(Number(item.expectedValue)>0&&Number(item.expectedEdge)>0))return false;
  if(item.radarState==='BLOCKED'||item.ruleStatus==='BLOCKED')return false;
  return true;
}
function crossProviderCoverage(accepted=[],{required=false}={}){const all=Array.isArray(accepted)?accepted:[],covered=required?all.filter(hasValidBet365Reference):all,rejected=required?all.filter(item=>!hasValidBet365Reference(item)):[],events=values=>new Set(values.map(coverageEventKey)).size;return{covered,rejected,metrics:{required,candidatesReceived:all.length,eventsReceived:events(all),candidatesCovered:covered.length,eventsCovered:events(covered),candidatesRejected:rejected.length,eventsRejected:events(rejected),reason:rejected.length?'BET365_REFERENCE_NOT_COVERED':null}};}
function requiredSelections(item={}){return taxonomy.requiredSelectionsForMarket(item);}
function bet365CanonicalLines(accepted=[]){const lines=new Map();for(const item of accepted){if(canonicalBookmakerKey(item.bookmaker)!=='bet365')continue;const dimensions=quoteDimensions(item);if(dimensions.line===null)continue;const key=[String(item.eventId).toLowerCase(),dimensions.family,dimensions.period].join('|');if(!lines.has(key))lines.set(key,new Set());lines.get(key).add(dimensions.line);}return lines;}
// 2026-09-10 (P0, CTO directive, clone-first manual audit): `deferFreshnessGate` is opt-in and
// defaults to false/unset everywhere else -- the real ingestion pipeline (runFeedPickPipeline)
// never passes it, so its behavior is byte-for-byte unchanged: a stale quote is still rejected
// here immediately, exactly as before. When a caller explicitly opts in (the manual full-market
// audit, reading potentially-old clone/mirror data instead of a live fresh fetch), a stale quote
// is no longer thrown away before ever reaching historical/independent-model evaluation -- it is
// tagged with quoteFreshnessOk/quoteAgeMs and allowed through, so BetPro's own historical model
// can still score it. The <=900s freshness requirement itself is never relaxed: it is enforced
// later, at the real final gate (bet365-exact-quote-gate.js's verifyExactBet365Quote, already
// mirror-first and on-demand-refresh-second) before any candidate can ever reach a human.
function buildMarketConsensus(accepted,rejected,nowMs=Date.now(),options={}){
  const deferFreshnessGate=options.deferFreshnessGate===true;
  const output=[],blockedKeys=new Set(),grouped=new Map(),bet365Lines=bet365CanonicalLines(accepted);
  function addBlocked(item,reason,extra={}){const key=dedupKey(item);if(blockedKeys.has(key))return;blockedKeys.add(key);const codes=[...new Set([reason.toUpperCase(),'MODEL_METRICS_MISSING','DEMO_METRICS_BLOCKED'])];output.push({...item,...extra,radarState:'BLOCKED',ruleStatus:'BLOCKED',confidence:0,expectedValue:0,expectedEdge:0,dataQuality:0,risk:100,modelProbabilityPct:undefined,fairOdd:undefined,reasonCodes:codes,blockedReasons:codes,metricsSource:{odds:'provider',modelProbabilityPct:'missing',confidence:'missing',expectedValue:'missing',expectedEdge:'missing',dataQuality:'missing',risk:'missing',mode:`blocked_market_consensus_${reason}`}});}
  for(const item of accepted){if(canonicalBookmakerKey(item.bookmaker)!=='bet365')continue;const required=requiredSelections(item);if(!required||!taxonomy.autoEligibleMarketQuote(item)){reject(rejected,'market_exploratory_only',item);continue;}const selection=canonicalSelection(item.selection);if(!required.includes(selection)){reject(rejected,'market_incomplete',item);continue;}const ageMs=quoteAgeMs(item.quoteTimestamp,nowMs);const validAge=Number.isFinite(ageMs)&&ageMs>=0;if(!validAge){reject(rejected,'stale_quote',item);continue;}const quoteFreshnessOk=ageMs<=MAX_QUOTE_AGE_MS;if(!quoteFreshnessOk&&!deferFreshnessGate){reject(rejected,'stale_quote',item);continue;}const normalized={...item,selection,quoteAgeMs:ageMs,quoteFreshnessOk};const itemDimensions=quoteDimensions(normalized);if(itemDimensions.line!==null){const bet365Key=[String(normalized.eventId).toLowerCase(),itemDimensions.family,itemDimensions.period].join('|'),bet365LineSet=bet365Lines.get(bet365Key);if(bet365LineSet!==undefined&&!bet365LineSet.has(itemDimensions.line)){reject(rejected,'non_bet365_line_skipped',normalized);continue;}}const key=consensusKey(normalized);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(normalized);}
  for(const items of grouped.values()){
    const eventId=items[0].eventId,identity=taxonomy.marketIdentity(items[0]),required=requiredSelections(items[0]),byBook=new Map();
    for(const item of items){const bookKey=canonicalBookmakerKey(item.bookmaker);if(!byBook.has(bookKey))byBook.set(bookKey,new Map());const book=byBook.get(bookKey),existing=book.get(item.selection);if(!existing||item.odd>existing.odd)book.set(item.selection,item);}
    const validBooks=[];
    for(const[bookmaker,quotes]of byBook.entries()){if(!required.every(selection=>quotes.has(selection))){const list=[...quotes.values()],incompleteDiagnostics={marketIdentity:identity,canonicalBookmaker:bookmaker,selectionsPresent:[...quotes.keys()],selectionsMissing:required.filter(selection=>!quotes.has(selection)),freshestAgeMs:Math.min(...list.map(entry=>entry.quoteAgeMs)),oldestAgeMs:Math.max(...list.map(entry=>entry.quoteAgeMs))};for(const item of quotes.values()){reject(rejected,'market_incomplete',item);addBlocked(item,'market_incomplete',incompleteDiagnostics);}continue;}const implied=required.map(selection=>1/quotes.get(selection).odd),overround=implied.reduce((sum,value)=>sum+value,0);if(!Number.isFinite(overround)||overround<=0){for(const item of quotes.values())reject(rejected,'invalid_decimal_odd',item);continue;}validBooks.push({bookmaker,quotes,overround,noVig:Object.fromEntries(required.map((selection,index)=>[selection,implied[index]/overround]))});}
    const bet365Book=validBooks.find(book=>book.bookmaker==='bet365');
    if(validBooks.length<MIN_VALID_BOOKMAKERS||!bet365Book){const bookmakerBreakdown=[...byBook.entries()].map(([bookKey,quotes])=>{const list=[...quotes.values()];return{canonicalBookmaker:bookKey,rawBookmaker:list[0]?.bookmaker||null,selectionsPresent:[...quotes.keys()],selectionsMissing:required.filter(selection=>!quotes.has(selection)),complete:required.every(selection=>quotes.has(selection)),freshestAgeMs:Math.min(...list.map(entry=>entry.quoteAgeMs)),oldestAgeMs:Math.max(...list.map(entry=>entry.quoteAgeMs))};}),insufficientDiagnostics={marketIdentity:identity,requiredSelections:required,validBookmakerCount:validBooks.length,requiredBookmakerCount:MIN_VALID_BOOKMAKERS,bet365Present:!!bet365Book,bookmakerBreakdown},reasonCode=bet365Book?'insufficient_bookmakers':'bet365_verification_required';for(const item of items){reject(rejected,reasonCode,item);addBlocked(item,reasonCode,insufficientDiagnostics);}continue;}
    const pricingBooks=[bet365Book];
    for(const selection of required){const probabilities=pricingBooks.map(book=>book.noVig[selection]*100),consensusProbabilityPct=round2(mean(probabilities)),dispersionPct=round2(stddev(probabilities)),rangePct=round2(Math.max(...probabilities)-Math.min(...probabilities));if(dispersionPct>MAX_CONSENSUS_STDDEV_PCT||rangePct>MAX_CONSENSUS_RANGE_PCT){for(const book of validBooks){const item=book.quotes.get(selection);reject(rejected,'unstable_consensus',item);addBlocked(item,'unstable_consensus');}continue;}const quotes=pricingBooks.map(book=>book.quotes.get(selection)),best=bet365Book.quotes.get(selection),bestImpliedPct=round2(100/best.odd),fairOdd=round2(100/consensusProbabilityPct),rawExpectedValue=round2(((consensusProbabilityPct/100)*best.odd-1)*100),rawExpectedEdge=round2(consensusProbabilityPct-bestImpliedPct),freshestAgeMs=Math.min(...quotes.map(item=>item.quoteAgeMs)),oldestAgeMs=Math.max(...quotes.map(item=>item.quoteAgeMs)),freshnessPenalty=Math.min(25,(oldestAgeMs/MAX_QUOTE_AGE_MS)*25),stabilityPenalty=Math.min(35,dispersionPct*3+rangePct),dataQuality=round2(Math.max(0,Math.min(100,55+pricingBooks.length*8-freshnessPenalty-stabilityPenalty))),confidence=round2(Math.max(0,Math.min(100,dataQuality-dispersionPct*1.5))),risk=round2(Math.max(0,Math.min(100,100-confidence+dispersionPct+Math.max(0,-rawExpectedValue)))),
    // 2026-09-03 (issue #837 follow-up, genuine bug found while repairing the PREMATCH test suite
    // for the Bet365-only diff): pricingBooks is always exactly [bet365Book] (length 1) once
    // peers are discarded above, so consensusProbabilityPct is Bet365's OWN no-vig de-vigged
    // probability -- comparing Bet365's own price against a probability derived FROM that same
    // price is circular and can only be non-positive whenever Bet365 carries any real margin
    // (overround>1), which is virtually always. Gating radarState on that self-comparison would
    // silently make every Bet365-only market permanently BLOCKED, i.e. PREMATCH could never
    // produce a single real pick again -- the opposite of "Bet365 alone is sufficient to price".
    // This mirrors the BET365_INDEPENDENT / marketDepth:BET365_ONLY_OR_SHALLOW lane already
    // implemented for exactly this situation in src/operations/comprehensive-prematch-market-
    // analysis.js and src/intelligence/sporting-probability-model.js's applyIndependentModel:
    // real value judgment for a single-book market must come from an INDEPENDENT sporting
    // probability estimate, never from de-vigging that same book's own price. So a Bet365-only
    // market is passed through as ANALYZE/PASSED (not BLOCKED on this self-referential math) with
    // expectedValue/expectedEdge reported as pending (0, not a misleading negative number) and
    // tagged valueLane:'BET365_INDEPENDENT' -- stillPlausiblePick below and
    // applySportingProbabilityModel (orchestratePickPipeline) already know to treat this lane as
    // needing the real independent model before any pick can actually go positive; nothing here
    // ever fabricates or assumes a positive result.
    positive=true,
    expectedValue=0,
    expectedEdge=0,
    valueLane='BET365_INDEPENDENT',
    marketDepth='BET365_ONLY_OR_SHALLOW',
    blockCodes=positive?[]:[rawExpectedValue<=0?'NON_POSITIVE_EXPECTED_VALUE':null,rawExpectedEdge<=0?'NON_POSITIVE_EDGE':null].filter(Boolean),market=canonicalPipelineMarket(best),dimensions=quoteDimensions(best);output.push({...best,market,family:dimensions.family,period:dimensions.period,line:dimensions.line,team:dimensions.team,player:dimensions.player,opportunityId:`CONSENSUS-${eventId}-${identity}-${selection}`.replace(/[^A-Za-z0-9_-]+/g,'-'),selection,odd:best.odd,entryOdd:best.odd,currentOdd:best.odd,bookmaker:best.bookmaker,provider:best.bookmaker,valueLane,marketDepth,radarState:positive?'ANALYZE':'BLOCKED',ruleStatus:positive?'PASSED':'BLOCKED',modelProbabilityPct:consensusProbabilityPct,fairOdd,expectedValue,expectedEdge,confidence,dataQuality,risk,availableOdds:quotes.map(item=>({bookmaker:item.bookmaker,decimalOdd:item.odd,quoteTimestamp:item.quoteTimestamp,noVigProbabilityPct:round2(validBooks.find(book=>book.bookmaker===canonicalBookmakerKey(item.bookmaker)).noVig[selection]*100),period:item.period||'full_match',line:Number.isFinite(Number(item.line))?Number(item.line):null,team:item.team||null,player:item.player||null})).sort((a,b)=>a.bookmaker.localeCompare(b.bookmaker)),consensusTrace:{model:'market-consensus-v3-bet365-only-exact-identity',pricingPolicy:'BET365_ONLY',valueLane,marketDepth,marketIdentity:identity,minValidBookmakers:MIN_VALID_BOOKMAKERS,validBookmakers:pricingBooks.length,requiredSelections:required,consensusProbabilityPct,dispersionPct,rangePct,thresholds:{maxQuoteAgeMs:MAX_QUOTE_AGE_MS,maxStddevPct:MAX_CONSENSUS_STDDEV_PCT,maxRangePct:MAX_CONSENSUS_RANGE_PCT},quoteAgeMs:{freshest:freshestAgeMs,oldest:oldestAgeMs}},reasonCodes:blockCodes,blockedReasons:blockCodes,metricsSource:{odds:'provider',modelProbabilityPct:'bet365_no_vig_anchor_pending_sporting_model',fairOdd:'bet365_no_vig_anchor_pending_sporting_model',expectedValue:'pending_independent_sporting_model',expectedEdge:'pending_independent_sporting_model',confidence:'observable_consensus_stability',dataQuality:'observable_bookmaker_depth_freshness_stability',risk:'observable_consensus_stability_value',mode:'bet365_independent_pending_v1'}});}
  }
  return output;
}
async function audit(env,type,data={}){const entry={type,at:nowIso(),...data};if(env?.LIVE_KV?.put){try{await env.LIVE_KV.put(`feed:audit:${entry.at}:${Math.random().toString(36).slice(2)}`,JSON.stringify(entry),{expirationTtl:60*60*24*30});}catch{}try{await env.LIVE_KV.put('feed:audit:last',JSON.stringify(entry),{expirationTtl:60*60*24*30});}catch{}}return entry;}
function metricSource(value,presentSource){return value===undefined||value===null||value===''?'missing':presentSource;}
const MAX_DUPLICATE_DIAGNOSTIC_SAMPLES = 20;
function duplicateDiagnosticSnapshot(normalized,rawMarket,rawSelection,key,feedSource,nowMs){return{opportunityId:normalized.opportunityId,eventId:normalized.eventId,bookmakerOriginal:normalized.bookmaker,bookmakerCanonical:canonicalBookmakerKey(normalized.bookmaker),marketOriginal:rawMarket,marketCanonical:normalized.market,selectionOriginal:rawSelection,selectionCanonical:canonicalSelection(normalized.selection),period:normalized.period,line:normalized.line,odd:normalized.odd,quoteTimestamp:normalized.quoteTimestamp,quoteAgeSeconds:Math.round(quoteAgeMs(normalized.quoteTimestamp,nowMs)/1000),dedupKey:key,provider:normalized.provider,feedSource:feedSource||null};}
function normalizeFeed(raw,options={}){
  const requireRealMetrics=options.requireRealMetrics===true,accepted=[],rejected=[],seen=new Map(),duplicateDiagnostics=[],feedSource=raw?.source||null,nowMs=Date.now(),events=Array.isArray(raw?.events)?raw.events:[];
  for(const event of events){const eventId=String(event?.id||event?.eventId||'').trim(),sport=String(event?.sport||'').trim().toLowerCase(),competition=String(event?.competition||event?.league||'').trim(),startsAt=validDate(event?.startsAt||event?.startTime||event?.kickoff),homeTeam=String(event?.homeTeam||event?.home||'').trim(),awayTeam=String(event?.awayTeam||event?.away||'').trim(),status=String(event?.status||'').trim().toLowerCase(),eventMissing=!eventId||!sport||!competition||!startsAt||!homeTeam||!awayTeam||!status,started=startsAt&&Date.parse(startsAt)<=Date.now(),odds=Array.isArray(event?.odds)?event.odds:[];for(const quote of odds){const dimensions=quoteDimensions(quote),market=canonicalPipelineMarket(quote),selection=String(quote?.selection||'').trim(),bookmaker=String(quote?.bookmaker||quote?.provider||raw?.source||'').trim(),quoteTimestamp=validDate(quote?.timestamp||quote?.quoteTimestamp||raw?.fetchedAt),decimalOdd=Number(quote?.decimalOdd??quote?.odd??quote?.price),rawMarket=String(quote?.market||quote?.family||'').trim(),rawSelection=String(quote?.selection||'').trim();if(eventMissing||!market||!selection||!bookmaker||!quoteTimestamp){reject(rejected,'missing_required_fields',{event,quote});continue;}if(!Number.isFinite(decimalOdd)||decimalOdd<=1){reject(rejected,'invalid_decimal_odd',{event,quote});continue;}if(!ALLOWED_STATUS.has(status)||started){reject(rejected,'event_not_allowed_or_started',{eventId,status,startsAt,homeTeam,awayTeam,kickoffDeltaMs:Number.isFinite(Date.parse(startsAt))?Date.parse(startsAt)-nowMs:null,nowMsAtCheck:nowMs});continue;}const candidate={market,family:dimensions.family,period:dimensions.period,line:dimensions.line,team:dimensions.team,player:dimensions.player},recognized=ALLOWED_MARKETS.has(market)||ALLOWED_MARKETS.has(dimensions.family);if(!recognized||!taxonomy.autoEligibleMarketQuote(candidate)){reject(rejected,'market_exploratory_only',{eventId,market,dimensions});continue;}const normalized={opportunityId:`INGEST-${eventId}-${taxonomy.marketIdentity(candidate)}-${selection}-${bookmaker}`.replace(/[^A-Za-z0-9_-]+/g,'-'),eventId,sport,competition,startTime:startsAt,kickoff:startsAt,homeTeam,awayTeam,market,family:dimensions.family,period:dimensions.period,line:dimensions.line,team:dimensions.team,player:dimensions.player,selection,odd:decimalOdd,entryOdd:decimalOdd,currentOdd:decimalOdd,bookmaker,provider:bookmaker,quoteTimestamp,status:'PRE_MATCH',quoteStatus:'VERIFICADA',radarState:quote.radarState||(requireRealMetrics?'ANALYZE':'OPPORTUNITY'),confidence:requireRealMetrics?quote.confidence:(quote.confidence??70),expectedValue:requireRealMetrics?quote.expectedValue:(quote.expectedValue??4),expectedEdge:requireRealMetrics?quote.expectedEdge:(quote.expectedEdge??3),dataQuality:requireRealMetrics?quote.dataQuality:(quote.dataQuality??75),risk:requireRealMetrics?quote.risk:(quote.risk??40),projectedClosingOdd:quote.projectedClosingOdd,fairOdd:quote.fairOdd,modelProbabilityPct:quote.modelProbabilityPct,ruleStatus:quote.ruleStatus||(requireRealMetrics?'UNKNOWN':'PASSED'),reasonCodes:[],blockedReasons:[],metricsSource:{odds:'provider',modelProbabilityPct:metricSource(quote.modelProbabilityPct,requireRealMetrics?'model':'demo'),confidence:metricSource(quote.confidence,requireRealMetrics?'model':'demo'),expectedValue:metricSource(quote.expectedValue,requireRealMetrics?'model':'demo'),expectedEdge:metricSource(quote.expectedEdge,requireRealMetrics?'model':'demo'),dataQuality:metricSource(quote.dataQuality,requireRealMetrics?'model':'demo'),risk:metricSource(quote.risk,requireRealMetrics?'model':'demo'),mode:requireRealMetrics?'real_model_metrics':'demo_or_fixture_metrics'},odds:{current:decimalOdd,market:quote.marketOdd||decimalOdd,verified:true},discardedMarketConsensus:Array.isArray(event?.discardedMarketConsensus)?event.discardedMarketConsensus:[]};const key=dedupKey(normalized);if(seen.has(key)){reject(rejected,'duplicate_opportunity',normalized);if(duplicateDiagnostics.length<MAX_DUPLICATE_DIAGNOSTIC_SAMPLES){const firstSeen=seen.get(key);duplicateDiagnostics.push({dedupKey:key,firstSeen,duplicate:duplicateDiagnosticSnapshot(normalized,rawMarket,rawSelection,key,feedSource,nowMs)});}continue;}seen.set(key,duplicateDiagnosticSnapshot(normalized,rawMarket,rawSelection,key,feedSource,nowMs));accepted.push(normalized);}}
  return{accepted:requireRealMetrics?buildMarketConsensus(accepted,rejected,Date.now(),{deferFreshnessGate:options.deferFreshnessGate===true}):accepted,rejected,duplicateDiagnostics};
}
function isInlineBet365(item={}){return canonicalBookmakerKey(item.bookmaker||item.provider)==='bet365';}
function attachInlineBet365Reference(item={}){if(item.bet365Reference&&hasValidBet365Reference({...item,availableOdds:[]}))return item;const inline=validInlineBet365Odd(item);if(!inline){const decimalOdd=Number(item.odd??item.currentOdd??item.entryOdd),quoteTimestamp=validDate(item.quoteTimestamp);if(!isInlineBet365(item)||!Number.isFinite(decimalOdd)||decimalOdd<=1||!quoteTimestamp||quoteAgeMs(quoteTimestamp)<0||quoteAgeMs(quoteTimestamp)>MAX_QUOTE_AGE_MS)return item;return{...item,bet365Reference:{eventId:item.eventId||null,bookmaker:'Bet365',market:item.market,family:item.family||taxonomy.canonicalMarketFamily(item.market),period:item.period||'full_match',line:Number.isFinite(Number(item.line))?Number(item.line):null,team:item.team||null,player:item.player||null,selection:item.selection,decimalOdd,quoteTimestamp,source:'inline_provider_quote'},bet365JoinDiagnostics:{source:'inline_provider_quote',reused:true,remoteRequestAvoided:true}};}return{...item,bet365Reference:{eventId:item.eventId||null,bookmaker:'Bet365',market:item.market,family:item.family||taxonomy.canonicalMarketFamily(item.market),period:item.period||'full_match',line:Number.isFinite(Number(item.line))?Number(item.line):null,team:item.team||null,player:item.player||null,selection:item.selection,decimalOdd:Number(inline.decimalOdd),quoteTimestamp:validDate(inline.quoteTimestamp),source:'inline_consensus_quote'},bet365JoinDiagnostics:{source:'inline_consensus_quote',reused:true,remoteRequestAvoided:true}};}
function reuseInlineBet365References(accepted=[]){const opportunities=(Array.isArray(accepted)?accepted:[]).map(attachInlineBet365Reference),reused=opportunities.filter(item=>item.bet365JoinDiagnostics?.reused===true).length;return{opportunities,reused};}
async function fetchRemoteFeed(env,fetchImpl=fetch){return fetchProviderFeed(env,fetchImpl);}
async function getRawFeed({env={},source='fixture',fetchImpl,requestedProvider,allowRemote}={}){if(source==='remote'){const orchestrated=await orchestrateProviderFetch({env,requestedProvider,allowRemote,fetchImpl});return{raw:orchestrated.raw||{source:'blocked',fetchedAt:nowIso(),events:[]},orchestration:orchestrated};}return{raw:buildFixtureFeed(),orchestration:null};}
async function enrichRawWithConsensus({raw,env={},source,selectedProvider,fetchImpl}={}){const events=Array.isArray(raw?.events)?raw.events:[];const disabled=source!=='remote'||selectedProvider!=='the-odds-api'||!String(env.BETPRO_ODDS_API_IO_KEY||'').trim()||!events.length||typeof bet365Adapter.fetchOddsApiIoConsensusBatch!=='function';if(disabled)return{raw,metrics:{requested:false,candidates:events.length,enriched:0,error:null,diagnostics:null}};try{const feed=await bet365Adapter.fetchOddsApiIoConsensusBatch(env,fetchImpl||fetch,Date.now(),events);const enrichedById=new Map((Array.isArray(feed?.events)?feed.events:[]).map(event=>[String(event?.id||event?.eventId||''),event]).filter(([id])=>id));const mergedEvents=events.map(event=>{const enriched=enrichedById.get(String(event?.id||event?.eventId||''));return enriched?{...event,...enriched,odds:Array.isArray(enriched.odds)?enriched.odds:event.odds}:event;});return{raw:{...raw,events:mergedEvents},metrics:{requested:true,candidates:events.length,enriched:enrichedById.size,error:null,diagnostics:feed?.discovery||null}};}catch(error){return{raw,metrics:{requested:true,candidates:events.length,enriched:0,error:String(error?.message||error),diagnostics:null}};}}
// 2026-08-12 CEO architectural directive: BetPro already pays for API-Football's Ultra plan
// (75,000 req/day) and confirmed via the real paid-provider capability audit that it carries
// genuine Bet365 quotes (bookmaker id 8), while the-odds-api.com's own eu/uk bookmaker feed
// never includes Bet365 at all (confirmed empirically, not guessed) and odds-api.io is only a
// free 500-req/day account. Bet365 acquisition must not depend on odds-api.io as a requirement:
// API-Football (a paid provider) is now the PRIMARY targeted attempt for every candidate still
// missing Bet365 after inline reuse; odds-api.io is only ever consulted afterward, as an
// OPTIONAL_BEST_EFFORT_FALLBACK for whatever API-Football didn't cover, and only when a key is
// actually configured -- its absence, 429, or exhausted daily quota never blocks this function.
// 2026-08-14 CEO diagnostic directive: real KV-persisted stage progress from a killed production
// run (workflow 31808663589) showed normalizeFeed completing at cumulativeMs=41906 and then no
// further stage ever completing before the platform killed the request at ~221s -- meaning
// enrichWithBet365 alone consumed roughly 179 of those seconds. Its real API-Football calls are
// serialized through a shared per-minute rate limiter (api-football-backpressure.js) that can
// force a queued request to await the FULL remaining rate-limit window (up to ~60s) when cross-
// isolate KV state shows the shared account near its per-minute cap -- and every one of up to 12
// candidate events was attempted regardless of whether a fresh Bet365 quote could ever let that
// event reach MIN_VALID_BOOKMAKERS. This cheap, no-I/O pre-filter (pure in-memory grouping over
// data already fetched, no network calls) skips the expensive/rate-limited external lookup for
// any event where no market group already has at least MIN_VALID_BOOKMAKERS-1 OTHER bookmakers
// carrying every required selection -- for such an event, a fresh Bet365 quote could not possibly
// push it past insufficient_bookmakers, so buildMarketConsensus would reject it anyway. Never
// changes MIN_VALID_BOOKMAKERS, freshness, Bet365-mandatory, EV, or any other gate -- it only
// stops paying for a network round-trip whose real outcome is already decided by data already in
// hand. Per-quote freshness is now applied here with the SAME governed MAX_QUOTE_AGE_MS used by
// buildMarketConsensus so stale/future/unparseable peers cannot consume scarce Bet365 recovery.
function buildBet365DecisivePotentialIndex(accepted=[],nowMs=Date.now()){
  // Bet365-only pricing (MIN_VALID_BOOKMAKERS=1): a fresh Bet365 quote alone always suffices to
  // complete a market, so the "does this event already have N-1 OTHER complete bookmakers"
  // shortcut below no longer applies -- every event with any accepted row is worth a Bet365 look-up.
  if(MIN_VALID_BOOKMAKERS<=1)return new Set((Array.isArray(accepted)?accepted:[]).map(row=>String(row.eventId)));
  const byEvent=new Map();
  for(const row of Array.isArray(accepted)?accepted:[]){
    const ageMs=quoteAgeMs(row.quoteTimestamp,nowMs);
    if(!Number.isFinite(ageMs)||ageMs<0||ageMs>MAX_QUOTE_AGE_MS)continue;
    const eventId=String(row.eventId),marketKey=consensusKey(row),bookKey=canonicalBookmakerKey(row.bookmaker);
    if(bookKey==='bet365')continue;
    if(!byEvent.has(eventId))byEvent.set(eventId,new Map());
    const markets=byEvent.get(eventId);
    if(!markets.has(marketKey))markets.set(marketKey,{sample:row,byBook:new Map()});
    const market=markets.get(marketKey);
    if(!market.byBook.has(bookKey))market.byBook.set(bookKey,new Set());
    market.byBook.get(bookKey).add(canonicalSelection(row.selection));
  }
  const decisive=new Set();
  for(const[eventId,markets]of byEvent.entries()){
    for(const market of markets.values()){
      const required=requiredSelections(market.sample);
      if(!required)continue;
      let complete=0;
      for(const selections of market.byBook.values()){
        if(required.every(selection=>selections.has(selection)))complete+=1;
        if(complete>=MIN_VALID_BOOKMAKERS-1){decisive.add(eventId);break;}
      }
      if(decisive.has(eventId))break;
    }
  }
  return decisive;
}
function eventHasBet365DecisivePotential(accepted,eventId,index=null,nowMs=Date.now()){
  const decisive=index instanceof Set?index:buildBet365DecisivePotentialIndex(accepted,nowMs);
  return decisive.has(String(eventId));
}
// 2026-09-10 (P0, CTO directive): BetPro already owns a paid, well-provisioned historical/sporting
// evidence source (API-Football, joinIntelligenceEvidence) that is INDEPENDENT of the scarce,
// currently rate-limited Bet365 fresh-quote budget (odds-api.io / the-odds-api). Before this,
// EVERY governed recovery slot -- the few precious fresh-Bet365-lookup attempts each cycle can
// afford -- was spent purely on "which event has the most raw markets" or "soonest kickoff",
// never on which event is actually likely to become a real, valuable pick. That means a thin
// market with 40 raw rows but no real edge could out-compete a genuinely promising fixture with
// only 3 rows for one of the scarce slots, every single cycle. This scores every uncovered event
// using ONLY data that does not require a fresh Bet365 quote -- historical sporting evidence
// (already-paid API-Football form/H2H, the same source and the same persistent KV evidence cache
// `joinIntelligenceEvidence` already uses, so a later, real evidence pass for an eventual pick
// reuses this exact cache instead of paying twice) plus kickoff proximity -- and the scarce
// Bet365-lookup slots below are now spent on the highest-scoring shortlist first. An event with
// no usable historical sample (too new a fixture, evidence source unavailable) never crashes and
// is never permanently excluded -- it falls back to a neutral score and the pre-existing
// market-count/kickoff ordering as a tiebreaker, so the fairness rotation still eventually reaches
// it. Never spends the Bet365/odds-api.io budget itself; never fabricates a probability or price.
const PRESELECTION_NEUTRAL_SCORE=0.3;
const PRESELECTION_KICKOFF_HORIZON_HOURS=48;
function clamp01(value){return Math.max(0,Math.min(1,Number(value)||0));}
function scoreEventFromEvidence(row={},nowMs=Date.now()){
  const lambdas=deriveLambdas(row);
  const kickoffMs=Date.parse(row.kickoff||row.startTime||row.startsAt||'');
  const hoursUntilKickoff=Number.isFinite(kickoffMs)?(kickoffMs-nowMs)/(60*60*1000):null;
  const kickoffScore=hoursUntilKickoff!==null&&hoursUntilKickoff>0?clamp01(1-Math.min(hoursUntilKickoff,PRESELECTION_KICKOFF_HORIZON_HOURS)/PRESELECTION_KICKOFF_HORIZON_HOURS):0;
  if(!lambdas)return{score:round2(PRESELECTION_NEUTRAL_SCORE*0.7+kickoffScore*0.3),evidenceAvailable:false,sampleSize:0,signalStrength:0,kickoffScore:round2(kickoffScore)};
  const grid=scoreGrid(lambdas.homeLambda,lambdas.awayLambda),profile=settlementProfileFromGrid(row,grid),probability=profile?conditionalWinProbability(profile):null;
  const signalStrength=probability===null?0:clamp01(Math.abs(probability-0.5)*2);
  const sampleSize=(lambdas.homeMatches||0)+(lambdas.awayMatches||0)+(lambdas.h2hMatches||0),evidenceQuality=clamp01(sampleSize/25);
  const score=signalStrength*0.5+evidenceQuality*0.3+kickoffScore*0.2;
  return{score:round2(score),evidenceAvailable:true,sampleSize,signalStrength:round2(signalStrength),evidenceQuality:round2(evidenceQuality),kickoffScore:round2(kickoffScore)};
}
// 2026-09-10 (P0, CTO review on #1448): bounded to MAX_PRESELECTION_EVIDENCE_CANDIDATES so this
// scoring pass can never scale unboundedly with catalog size regardless of caller input, and its
// real request/cache-hit counts (from joinIntelligenceEvidence's own persistent per-fixture KV
// cache) are surfaced so a real cycle can prove this never becomes a new API-Football cost or
// dependency bottleneck -- it is cache-first by construction (same cache the later, full
// enrichWithIntelligence stage reuses) and bounded by construction (never more than one call's
// worth of distinct fixtures per cycle, same order of magnitude already spent on the API-Football
// primary recovery lookup itself).
const MAX_PRESELECTION_EVIDENCE_CANDIDATES=60;
async function preselectEventsByHistoricalModel(env,fetchImpl,nowMs,rows=[],joinEvidenceImpl=joinIntelligenceEvidence){
  const scoresByEventId=new Map();
  const bounded=(Array.isArray(rows)?rows:[]).slice(0,MAX_PRESELECTION_EVIDENCE_CANDIDATES);
  const evidenceDiagnostics={candidatesConsidered:Array.isArray(rows)?rows.length:0,candidatesScored:bounded.length,requestedEvidenceCalls:0,uniqueEvidenceCalls:0,cacheHits:0,cacheMisses:0,uniqueFixtures:0};
  if(!bounded.length)return{scoresByEventId,evidenceRequested:false,evidenceDiagnostics};
  try{
    const joined=await joinEvidenceImpl(bounded,env,fetchImpl||fetch);
    const evidencedRows=Array.isArray(joined?.opportunities)?joined.opportunities:bounded;
    for(const row of evidencedRows)scoresByEventId.set(String(row.eventId),scoreEventFromEvidence(row,nowMs));
    const metrics=joined?.metrics||{};
    evidenceDiagnostics.requestedEvidenceCalls=metrics.requestedEvidenceCalls||0;
    evidenceDiagnostics.uniqueEvidenceCalls=metrics.uniqueEvidenceCalls||0;
    evidenceDiagnostics.cacheHits=metrics.cacheHits||0;
    evidenceDiagnostics.cacheMisses=metrics.cacheMisses||0;
    evidenceDiagnostics.uniqueFixtures=metrics.uniqueFixtures||0;
    return{scoresByEventId,evidenceRequested:metrics.requested===true,evidenceJoined:metrics.joined||0,evidenceDiagnostics};
  }catch(error){
    for(const row of bounded)if(!scoresByEventId.has(String(row.eventId)))scoresByEventId.set(String(row.eventId),{score:PRESELECTION_NEUTRAL_SCORE,evidenceAvailable:false,sampleSize:0,error:String(error?.message||error)});
    return{scoresByEventId,evidenceRequested:false,error:String(error?.message||error),evidenceDiagnostics};
  }
}
// 2026-09-10 (P0, CTO review on #1448): a pure score-ranked shortlist alone breaks the fairness
// guarantee -- if scores stay stable cycle to cycle, any event outside the top slots can be
// starved forever, since rotation only ever cycled WITHIN that shortlist. Splits each cycle's
// scarce capacity into a MAJORITY of slots always given to the current highest-scoring candidates
// (real prioritization, recomputed fresh every cycle) and a MINORITY of slots that rotate across
// the FULL pool (excluding whichever events already won a priority slot this cycle) using the
// same persisted cursor -- so every event in the pool, however low its score, eventually reaches
// the front of that global rotation and gets a genuine turn, regardless of how long its score
// stays low. Never raises the total per-cycle capacity.
const EXPLORATION_SHARE=0.25;
function selectPriorityAndExplorationCandidates(pool=[],rankedPool=[],cursor=0,capacity=0){
  const explorationCount=capacity>0?Math.max(1,Math.round(capacity*EXPLORATION_SHARE)):0;
  const priorityCount=Math.max(0,capacity-explorationCount);
  const priorityCandidates=rankedPool.slice(0,priorityCount);
  const priorityIds=new Set(priorityCandidates.map(item=>String(item.eventId)));
  const explorationPool=(Array.isArray(pool)?pool:[]).filter(item=>!priorityIds.has(String(item.eventId)));
  const explorationCandidates=rotateFromCursor(explorationPool,cursor).slice(0,explorationCount);
  return{selected:[...priorityCandidates,...explorationCandidates],priorityCount:priorityCandidates.length,explorationCount:explorationCandidates.length,explorationPoolSize:explorationPool.length};
}
// 2026-08-14 CEO diagnostic directive: two consecutive real killed runs (workflows 31808663589,
// 31811457002 -- the second against #1054's deployed pre-filter fix) both stalled with
// stageDurationsMs showing the SAME cumulative ~44s at normalizeFeed and no further stage ever
// completing -- meaning the ~180s stall inside enrichWithBet365 persisted even after the
// doomed-candidate pre-filter shipped. onSubStage lets runFeedPickPipeline persist real progress
// FROM INSIDE this stage (which stage boundaries alone can't see) at the two points that matter:
// right before each real, potentially rate-limited external call, so a future killed run reveals
// whether the stall is the primary API-Football attempt, the odds-api.io fallback, or something
// else -- evidence, not a guess. Purely additive; never changes what gets attempted.
// 2026-09-09 (P0, real production evidence): a real stage-progress snapshot mid-cycle showed
// totalRecoveryEvents:146 real events genuinely needing a fresh Bet365 lookup this cycle, with
// only selectedRecoveryEvents:8 attempted and deferredRecoveryEvents:138 (94.5%) skipped --
// exactly the owner's own "no evento debe quedar permanentemente fuera del analisis" concern,
// since the selection below was a fixed, non-rotating sort (most distinct markets first, ties by
// soonest kickoff): with 146 real candidates and a bounded 8-per-cycle budget, the SAME top-8
// biggest-market events would win every single cycle forever, while the other 138 -- often minor
// leagues with fewer real markets -- could never earn a turn no matter how many real hourly cycles
// passed before their kickoff. This never raises the per-cycle request budget (still bounded by
// recoveryEventLimit) -- it only rotates WHICH bounded window of the same real, already-computed
// priority ordering gets attempted each cycle, guaranteeing every real candidate is eventually
// tried within ceil(totalRecoveryEvents/recoveryEventLimit) real cycles instead of never.
async function readBet365RecoveryRotationCursor(env,key=BET365_RECOVERY_ROTATION_KEY){
  if(!env?.LIVE_KV?.get)return 0;
  try{const raw=await env.LIVE_KV.get(key);const parsed=Number(raw);return Number.isFinite(parsed)&&parsed>=0?Math.floor(parsed):0;}catch{return 0;}
}
async function writeBet365RecoveryRotationCursor(env,cursor,key=BET365_RECOVERY_ROTATION_KEY){
  if(!env?.LIVE_KV?.put)return;
  try{await env.LIVE_KV.put(key,String(Math.max(0,Math.floor(cursor)||0)),{expirationTtl:BET365_RECOVERY_ROTATION_TTL_SECONDS});}catch{}
}
function rotateFromCursor(list,cursor){
  if(!Array.isArray(list)||list.length<=1)return Array.isArray(list)?list:[];
  const offset=((Math.floor(Number(cursor)||0)%list.length)+list.length)%list.length;
  return[...list.slice(offset),...list.slice(0,offset)];
}
async function enrichWithBet365({accepted,env,source,selectedProvider,fetchImpl,onSubStage}){
  const emit=async(name,detail)=>{if(typeof onSubStage==='function')await onSubStage(name,detail);};
  if(source!=='remote'||!['the-odds-api','api-football'].includes(selectedProvider))return{accepted,metrics:{requested:false,reused:0,joined:0,unmatched:accepted.length,error:null,diagnostics:null}};
  const inline=reuseInlineBet365References(accepted),uncovered=inline.opportunities.filter(item=>!hasValidBet365Reference(item));
  if(!uncovered.length)return{accepted:inline.opportunities,metrics:{requested:false,reused:inline.reused,joined:inline.opportunities.length,unmatched:0,error:null,diagnostics:{source:'inline_provider_quote',remoteRequestAvoided:true}}};
  const nowMs=Date.now();
  // 2026-08-12 CEO efficiency directive (issue #421, real run 31626910130): fetchTargetedCandidateBet365
  // now accumulates every match in a single pass instead of returning on the first one, so a
  // governed cycle's distinct events (bounded, same MAX_SCAN_LIMIT=12 convention used for the
  // third-bookmaker recovery loop) are passed to fetchApiFootballBet365Reference in ONE call --
  // previously calling it once per event forced a redundant /fixtures request per event even
  // when several events shared the same real date (7 events, 2 real dates, 7 real /fixtures
  // requests). One call now issues at most one /fixtures request per distinct date.
  const uniqueEventCandidates=[...new Map(uncovered.map(item=>[String(item.eventId),item])).values()];
  const decisivePotentialEventIds=buildBet365DecisivePotentialIndex(inline.opportunities,nowMs);
  const decisiveEventPool=uniqueEventCandidates.filter(item=>decisivePotentialEventIds.has(String(item.eventId)));
  // 2026-09-10 (P0, CTO directive, refined per CTO review on #1448): score every decisive
  // candidate with BetPro's own historical sporting model (API-Football evidence, INDEPENDENT of
  // the scarce Bet365/odds-api.io budget) before spending a single fresh-quote recovery slot on
  // it -- see preselectEventsByHistoricalModel above. The majority of slots go to the current
  // highest-scoring candidates so a thin, low-signal market can no longer out-compete a genuinely
  // promising fixture purely by having more raw rows; a minority of slots keep rotating across the
  // FULL pool (selectPriorityAndExplorationCandidates) so no candidate is starved forever even if
  // scores stay stable cycle after cycle.
  const preselection=await preselectEventsByHistoricalModel(env,fetchImpl,nowMs,decisiveEventPool);
  const preselectionScoreOf=eventId=>preselection.scoresByEventId.get(String(eventId))?.score??PRESELECTION_NEUTRAL_SCORE;
  const decisiveEventPoolRanked=[...decisiveEventPool].sort((a,b)=>preselectionScoreOf(b.eventId)-preselectionScoreOf(a.eventId)||String(a.eventId).localeCompare(String(b.eventId)));
  const apiFootballRecoveryRotationCursor=await readBet365RecoveryRotationCursor(env,API_FOOTBALL_RECOVERY_ROTATION_KEY);
  const apiFootballSelection=selectPriorityAndExplorationCandidates(decisiveEventPool,decisiveEventPoolRanked,apiFootballRecoveryRotationCursor,12);
  const decisiveEventCandidates=apiFootballSelection.selected;
  if(apiFootballSelection.explorationPoolSize)await writeBet365RecoveryRotationCursor(env,apiFootballRecoveryRotationCursor+apiFootballSelection.explorationCount,API_FOOTBALL_RECOVERY_ROTATION_KEY);
  const skippedNoBet365Potential=uniqueEventCandidates.length-decisiveEventCandidates.length;
  await emit('bet365CandidatesFiltered',{uniqueEventCandidates:uniqueEventCandidates.length,decisiveEventCandidates:decisiveEventCandidates.length,skippedNoBet365Potential,priorityCandidates:apiFootballSelection.priorityCount,explorationCandidates:apiFootballSelection.explorationCount,preselectionEvidenceRequested:preselection.evidenceRequested===true,preselectionScoredEvents:preselection.scoresByEventId.size,preselectionEvidenceDiagnostics:preselection.evidenceDiagnostics});
  let apiFootballEvents=[],apiFootballError=null,apiFootballDiscovery=null;
  if(decisiveEventCandidates.length){
    await emit('apiFootballBet365LookupStarting',{candidates:decisiveEventCandidates.length});
    try{
      const result=await fetchApiFootballBet365Reference(env,fetchImpl||fetch,nowMs,decisiveEventCandidates,{stopAtFirstMatch:false});
      apiFootballEvents=Array.isArray(result?.events)?result.events:[];
      apiFootballDiscovery=result?.discovery||null;
    }catch(error){apiFootballError=String(error?.message||error);}
    await emit('apiFootballBet365LookupCompleted',{recoveredEvents:apiFootballEvents.length,error:apiFootballError,rateLimited:apiFootballDiscovery?.rateLimited===true});
  }
  const apiFootballFeed={source:'api-football-bet365',fetchedAt:new Date(nowMs).toISOString(),events:apiFootballEvents,discovery:{attempted:decisiveEventCandidates.length>0,uniqueEventsAttempted:decisiveEventCandidates.length,skippedNoBet365Potential,recoveredEvents:apiFootballEvents.length,rateLimited:apiFootballDiscovery?.rateLimited===true,decisiveEventCandidateIdsSample:decisiveEventCandidates.map(item=>String(item.eventId)).slice(0,20),recoveryRotationCursor:apiFootballRecoveryRotationCursor,...apiFootballDiscovery}};
  const apiFootballJoin=apiFootballEvents.length?joinBet365Feed(uncovered,apiFootballFeed,nowMs):{opportunities:uncovered,joined:0,unmatched:uncovered.length,diagnostics:null};
  const apiFootballById=new Map(apiFootballJoin.opportunities.map(item=>[item.opportunityId,item])),afMerged=inline.opportunities.map(item=>hasValidBet365Reference(item)?item:(apiFootballById.get(item.opportunityId)||item)),stillUncovered=afMerged.filter(item=>!hasValidBet365Reference(item));
  const primaryDiagnostics={primary:'api-football-ultra',inlineReused:inline.reused,apiFootball:apiFootballFeed?.discovery||null,apiFootballError};
  // 2026-08-14 CEO diagnostic directive: real killed run 31824685360 reported stillUncovered=7543
  // rows entering this fallback, and the kill happened INSIDE the fetchBet365PrematchFeed call
  // (never reached oddsApiIoFallbackCompleted). stillUncovered is a per-ROW count (many rows per
  // real fixture across markets/selections/bookmakers), not a real recovery-request count -- a
  // single Bet365 lookup for one fixture can cover every row that shares that fixture+market+
  // selection identity. Before spending anything on recovery: (1) skip whole fixtures that can
  // never reach MIN_VALID_BOOKMAKERS even with a fresh Bet365 quote (same eventHasBet365DecisivePotential
  // check already applied to the API-Football primary path in #1054, now applied here too -- it
  // was never applied to this fallback before), then (2) dedupe by fixture+market/selection
  // identity so only ONE representative row per real recovery need is sent into the expensive
  // fetch+join, and the recovered reference is reused across every other row sharing that same
  // identity. Never changes which fixtures/markets are eligible -- only how many times the same
  // real recovery work gets attempted.
  const rawUncovered=stillUncovered.length;
  const impossibleEventIds=new Set([...new Set(stillUncovered.map(item=>String(item.eventId)))].filter(eventId=>!decisivePotentialEventIds.has(eventId)));
  const skippedImpossibleRecovery=stillUncovered.filter(item=>impossibleEventIds.has(String(item.eventId))).length;
  const recoverable=stillUncovered.filter(item=>!impossibleEventIds.has(String(item.eventId)));
  const recoveryKey=item=>`${consensusKey(item)}|${canonicalSelection(item.selection)}`;
  const allUniqueRecoveryEntries=[...new Map(recoverable.map(item=>[recoveryKey(item),item])).values()];
  // Bound recovery by DISTINCT fixtures so one scan cannot exceed the Worker wall-clock.
  // Every selected fixture retains every exact governed market/selection identity; only
  // excess fixtures are deferred to later cycles. Quality gates remain unchanged.
  const recoveryEventLimit=Math.max(1,Math.min(12,Math.floor(Number(env.BETPRO_BET365_FALLBACK_EVENT_LIMIT||8))||8));
  const recoveryEventStats=new Map();
  for(const item of allUniqueRecoveryEntries){
    const eventId=String(item.eventId),kickoffMs=Date.parse(item.kickoff||item.startTime||item.startsAt||'');
    const current=recoveryEventStats.get(eventId)||{eventId,keys:0,kickoffMs:Number.isFinite(kickoffMs)?kickoffMs:Number.MAX_SAFE_INTEGER};
    current.keys+=1;
    recoveryEventStats.set(eventId,current);
  }
  // 2026-09-10 (P0, CTO directive, refined per CTO review on #1448): reuse the SAME
  // historical-model preselection score computed above for the API-Football pass -- this fallback
  // pool is mostly the same events, now still uncovered -- so the odds-api.io recovery budget (the
  // scarcest of all, a free/limited account) is spent on the highest-scoring candidates first
  // (raw market count only as a tiebreaker), while a minority of slots still rotate across the
  // FULL pool (selectPriorityAndExplorationCandidates) so no candidate is starved forever even if
  // scores stay stable cycle after cycle.
  const recoveryEventPool=[...recoveryEventStats.values()];
  const sortedRecoveryEvents=[...recoveryEventPool]
    .sort((a,b)=>preselectionScoreOf(b.eventId)-preselectionScoreOf(a.eventId)||b.keys-a.keys||a.kickoffMs-b.kickoffMs||a.eventId.localeCompare(b.eventId));
  const recoveryRotationCursor=await readBet365RecoveryRotationCursor(env);
  const recoverySelection=selectPriorityAndExplorationCandidates(recoveryEventPool,sortedRecoveryEvents,recoveryRotationCursor,recoveryEventLimit);
  const selectedRecoveryEventIds=new Set(recoverySelection.selected.map(entry=>entry.eventId));
  if(recoverySelection.explorationPoolSize)await writeBet365RecoveryRotationCursor(env,recoveryRotationCursor+recoverySelection.explorationCount);
  const uniqueRecoveryEntries=allUniqueRecoveryEntries.filter(item=>selectedRecoveryEventIds.has(String(item.eventId)));
  const uniqueRecoveryKeys=uniqueRecoveryEntries.length;
  const governedDiagnostics={rawUncovered,uniqueRecoveryKeys,totalUniqueRecoveryKeys:allUniqueRecoveryEntries.length,skippedImpossibleRecovery,recoveryEventLimit,totalRecoveryEvents:recoveryEventStats.size,selectedRecoveryEvents:selectedRecoveryEventIds.size,deferredRecoveryEvents:Math.max(0,recoveryEventStats.size-selectedRecoveryEventIds.size),recoveryRotationCursor,selectedRecoveryEventIdsSample:[...selectedRecoveryEventIds].slice(0,20),priorityCandidates:recoverySelection.priorityCount,explorationCandidates:recoverySelection.explorationCount,preselectionEvidenceDiagnostics:preselection.evidenceDiagnostics};
  if(!uniqueRecoveryEntries.length||!String(env.BETPRO_ODDS_API_IO_KEY||'').trim())return{accepted:afMerged,metrics:{requested:true,reused:inline.reused,joined:inline.reused+apiFootballJoin.joined,unmatched:stillUncovered.length,error:uniqueRecoveryEntries.length?apiFootballError:null,diagnostics:{...primaryDiagnostics,fallback:uniqueRecoveryEntries.length?'odds_api_io_not_configured':'not_needed',...governedDiagnostics,recoveryRequests:0,reusedBet365References:0}}};
  await emit('oddsApiIoFallbackStarting',{stillUncovered:stillUncovered.length,...governedDiagnostics});
  try{
    const feed=await bet365Adapter.fetchBet365PrematchFeed(env,fetchImpl||fetch,nowMs,uniqueRecoveryEntries),joined=joinBet365Feed(uniqueRecoveryEntries,feed,nowMs),byKey=new Map(joined.opportunities.map(item=>[recoveryKey(item),item]));
    let reusedBet365References=0;
    const merged=afMerged.map(item=>{
      if(hasValidBet365Reference(item))return item;
      const recovered=byKey.get(recoveryKey(item));
      if(!recovered||!hasValidBet365Reference(recovered))return item;
      if(recovered.opportunityId!==item.opportunityId)reusedBet365References+=1;
      return{...item,bet365Reference:recovered.bet365Reference};
    });
    const unmatched=merged.filter(item=>!hasValidBet365Reference(item)).length,rowsJoined=stillUncovered.length-unmatched,recoveryRequests=feed.discovery?.requestedEvents??feed.events.length;
    await emit('oddsApiIoFallbackCompleted',{joined:rowsJoined,unmatched,recoveryRequests,reusedBet365References});
    return{accepted:merged,metrics:{requested:true,reused:inline.reused,events:feed.events.length,joined:inline.reused+apiFootballJoin.joined+rowsJoined,unmatched,error:null,diagnostics:{...primaryDiagnostics,fallback:'odds-api-io',remote:joined.diagnostics||null,feedDiscovery:feed.discovery||null,...governedDiagnostics,recoveryRequests,reusedBet365References}}};
  }catch(error){
    await emit('oddsApiIoFallbackCompleted',{error:String(error?.message||error)});
    return{accepted:afMerged,metrics:{requested:true,reused:inline.reused,joined:inline.reused+apiFootballJoin.joined,unmatched:stillUncovered.length,error:String(error?.message||error),diagnostics:{...primaryDiagnostics,fallback:'odds-api-io',fallbackError:String(error?.message||error),...governedDiagnostics,recoveryRequests:0,reusedBet365References:0}}};
  }
}
// 2026-09-10 (P0, real production evidence: 4,623 real stale_quote rejections in a single cycle
// with Bet365 fallback recovery joining 0 rows): this used to seed a `seen` dedup set from every
// native bet365-bookmaker row BEFORE any freshness check, then skip adding a derived quote from a
// freshly recovered bet365Reference whenever its dedupKey (eventId+market+selection+bookmaker)
// already matched an existing -- possibly stale -- native row. A stale native Bet365 quote and a
// freshly recovered Bet365 reference for the exact same market/selection always collide on that
// same key, so the stale one (already in `output` from the initial spread) permanently eclipsed
// the fresh one, which was silently dropped before ever reaching buildMarketConsensus's own
// freshness gate. Now every real Bet365-labeled candidate for a given exact identity (native rows
// and reference-recovered rows alike) is compared by real quote age, and only the single freshest
// one survives -- never two, never an arbitrary "first seen". This never changes MAX_QUOTE_AGE_MS
// (<=900s) itself, only which exact quote gets judged against it.
function appendBet365ReferenceQuotes(items=[],nowMs=Date.now()){
  const input=Array.isArray(items)?items:[],passthrough=[],bestByKey=new Map();
  const considerBet365Candidate=(quote)=>{
    const key=dedupKey(quote),rawAge=quoteAgeMs(quote.quoteTimestamp,nowMs),age=Number.isFinite(rawAge)?rawAge:Infinity,existing=bestByKey.get(key);
    if(!existing||age<existing.age)bestByKey.set(key,{quote,age});
  };
  for(const item of input){if(canonicalBookmakerKey(item.bookmaker)==='bet365')considerBet365Candidate(item);else passthrough.push(item);}
  for(const item of input){
    if(!hasValidBet365Reference(item))continue;
    const ref=item.bet365Reference;
    if(!ref||String(ref.bookmaker||'').toLowerCase()!=='bet365')continue;
    const quote={...item,bookmaker:'Bet365',provider:'Bet365',market:ref.market||item.market,family:ref.family||item.family,period:ref.period||item.period||'full_match',line:Number.isFinite(Number(ref.line))?Number(ref.line):(Number.isFinite(Number(item.line))?Number(item.line):null),team:ref.team||item.team||null,player:ref.player||item.player||null,selection:ref.selection||item.selection,odd:Number(ref.decimalOdd),entryOdd:Number(ref.decimalOdd),currentOdd:Number(ref.decimalOdd),quoteTimestamp:ref.quoteTimestamp,bet365Reference:ref};
    considerBet365Candidate(quote);
  }
  return[...passthrough,...[...bestByKey.values()].map(entry=>entry.quote)];
}
async function enrichWithIntelligence({accepted,env,source,fetchImpl,onSubStage}){const input=Array.isArray(accepted)?accepted:[];if(source!=='remote')return{accepted:input,metrics:{requested:false,joined:0,failed:0,skippedBlocked:0,errors:[]}};const nowMs=Date.now(),eligible=[],blocked=[];for(const item of input){if(stillPlausiblePick(item,nowMs))eligible.push(item);else blocked.push(item);}if(!eligible.length)return{accepted:input,metrics:{requested:false,joined:0,failed:0,skippedBlocked:blocked.length,skippedCheapGate:blocked.length,candidatesRequested:0,errors:[]}};const eligibleIds=new Set(eligible.map(item=>item.opportunityId)),joined=await joinIntelligenceEvidence(eligible,env,fetchImpl||fetch,onSubStage),byId=new Map(joined.opportunities.map(item=>[item.opportunityId,item])),output=input.map(item=>eligibleIds.has(item.opportunityId)?(byId.get(item.opportunityId)||item):item);return{accepted:output,metrics:{...joined.metrics,skippedBlocked:blocked.length,skippedCheapGate:blocked.length,candidatesRequested:eligible.length}};}
// 2026-08-14 CEO diagnostic directive: a real audit-only scan hit a real HTTP 503 (Cloudflare
// wall-clock limit) after 226s -- before this, only the total durationMs was visible, with no
// way to tell which real stage (discovery/odds fetch, Bet365 reference join, intelligence
// enrichment, etc.) actually consumes the time. stageDurationsMs measures each real await
// boundary already present in this function; it changes no behavior, only observability.
// A second real run confirmed a HARD ~226-232s platform wall-clock cutoff: the request is
// killed by Cloudflare's edge before the Worker can ever return a response, so
// stageDurationsMs never reaches the client on a request that doesn't finish in time.
// STAGE_PROGRESS_CACHE_KEY is written incrementally (after each real stage, source==='remote'
// only) so the real progress up to the moment of a kill survives in KV and can be read back
// afterward -- never fabricated, only what genuinely completed.
const STAGE_PROGRESS_CACHE_KEY='feed:ingestion:stage-progress:v1';
async function recordStageProgress(env,progress){if(env?.LIVE_KV?.put)try{await env.LIVE_KV.put(STAGE_PROGRESS_CACHE_KEY,JSON.stringify(progress),{expirationTtl:3600});}catch{}}
async function runFeedPickPipeline({env={},source='fixture',fetchImpl,requestedProvider='auto',allowRemote=false}={}){const fetchedAt=nowIso();const stageDurationsMs={};let stageStart=Date.now();const trackProgress=source==='remote';const markStage=async(name)=>{const now=Date.now();stageDurationsMs[name]=now-stageStart;stageStart=now;if(trackProgress)await recordStageProgress(env,{fetchedAt,lastStage:name,cumulativeMs:now-Date.parse(fetchedAt),stageDurationsMs,at:nowIso()});};const subStageMarker=(prefix)=>async(name,detail)=>{if(!trackProgress)return;await recordStageProgress(env,{fetchedAt,lastStage:`${prefix}:${name}`,cumulativeMs:Date.now()-Date.parse(fetchedAt),stageDurationsMs,subStageDetail:detail,at:nowIso()});};if(source==='remote')await reserveCriticalWindow(env,Date.parse(fetchedAt));await audit(env,'ingestion_started',{source});await markStage('reserveCriticalWindow');let raw,providerError=null,orchestration=null;try{const got=await getRawFeed({env,source,fetchImpl,requestedProvider,allowRemote});raw=got.raw;orchestration=got.orchestration;if(orchestration?.blocked)providerError=orchestration.errorType||'provider_blocked';}catch(error){providerError=String(error?.message||error);await audit(env,'provider_error',{source,error:providerError});raw={source,fetchedAt,events:[]};}await markStage('providerDiscoveryAndOddsFetch');const selectedProvider=orchestration?.selectedProvider||(source==='fixture'?'fixture':null),rawConsensus=await enrichRawWithConsensus({raw,env,source,selectedProvider,fetchImpl});raw=rawConsensus.raw;await markStage('enrichRawWithConsensus');const normalized=normalizeFeed(raw,{requireRealMetrics:false});await markStage('normalizeFeed');const reference=await enrichWithBet365({accepted:normalized.accepted,env,source,selectedProvider,fetchImpl,onSubStage:subStageMarker('enrichWithBet365')});await markStage('enrichWithBet365');const consensusAccepted=source==='remote'?buildMarketConsensus(appendBet365ReferenceQuotes(reference.accepted),normalized.rejected,Date.now()):reference.accepted;await markStage('buildMarketConsensus');const preCoverageBlocked=consensusAccepted.filter(item=>item.radarState==='BLOCKED'),coverage=crossProviderCoverage(consensusAccepted,{required:source==='remote'&&selectedProvider==='the-odds-api'});await markStage('crossProviderCoverage');const intelligence=await enrichWithIntelligence({accepted:coverage.covered,env,source,fetchImpl,onSubStage:subStageMarker('enrichWithIntelligence')});await markStage('enrichWithIntelligence');const accepted=intelligence.accepted,rejected=normalized.rejected,acceptedForReview=accepted.filter(governedConsensusCandidate),reasons=rejectionReasons(rejected),consensusMetrics={processed:accepted.length,eligible:acceptedForReview.length,generated:accepted.filter(item=>String(item.consensusTrace?.model||'').startsWith('market-consensus')).length,blockedInsufficientBookmakers:reasons.insufficient_bookmakers||0,blockedIncompleteMarket:reasons.market_incomplete||0,blockedInvalidOdds:reasons.invalid_decimal_odd||0,blockedStale:reasons.stale_quote||0,blockedUnstableConsensus:reasons.unstable_consensus||0,exploratoryOnly:reasons.market_exploratory_only||0,preNormalizationRecovery:rawConsensus.metrics,coverage:coverage.metrics,bet365Reference:reference.metrics,intelligenceEvidence:intelligence.metrics};await audit(env,'data_accepted',{count:acceptedForReview.length,processed:accepted.length});const pipeline=await orchestratePickPipeline(accepted);await markStage('orchestratePickPipeline');
const shotsShadowEvents=(Array.isArray(pipeline.rawEvents)?pipeline.rawEvents:[]).filter(event=>event?.shadowOnly===true&&SHOTS_SHADOW_FAMILIES.has(String(event.family||'')));
if(shotsShadowEvents.length)await Promise.all(shotsShadowEvents.map(event=>persistShotsShadowObservation(env,event).catch(()=>null)));const completedAt=nowIso(),blockers=[...new Set(pipeline.discarded.flatMap(item=>item.blockedReasons||item.reasonCodes||[]))],result={ok:!providerError,ready:!providerError&&blockers.length===0&&!!pipeline.bestPick,blockers,source:raw.source||source,fetchedAt,dryRun:true,requestedProvider,selectedProvider,fallbackUsed:!!orchestration?.fallbackUsed,attempts:orchestration?.attempts||[],providerHealth:orchestration?.providerHealth||null,startedAt:fetchedAt,completedAt,durationMs:Date.parse(completedAt)-Date.parse(fetchedAt),stageDurationsMs,quota:orchestration?.providerHealth?.find(provider=>provider.providerId===selectedProvider)?.quota||null,freshness:orchestration?.freshness||null,eventsReceived:Array.isArray(raw.events)?raw.events.length:0,opportunitiesAccepted:acceptedForReview.length,opportunitiesRejected:rejected.length,rejectionReasons:reasons,eventNotAllowedOrStartedSample:eventNotAllowedSample(rejected),bestPick:pipeline.bestPick,picks:pipeline.picks,blocked:pipeline.discarded,preCoverageBlocked,marketFamilySurvival:marketFamilySurvivalTable({rejected,accepted,picks:pipeline.picks}),expectedValueDecomposition:pipeline.expectedValueDecomposition,duplicateOpportunityDiagnostics:normalized.duplicateDiagnostics||[],metrics:{...pipeline.metrics,consensus:consensusMetrics,providerError},twitterPreview:pipeline.tweetPreview,telegramPreview:pipeline.telegramPreview,safety:pipeline.safety,externalEffects:{xPublished:false,telegramSent:false,betPlaced:false,paymentExecuted:false}};if(env?.LIVE_KV?.put)try{await env.LIVE_KV.put(CACHE_KEY,JSON.stringify(result),{expirationTtl:PICK_PREVIEW_CACHE_TTL_SECONDS});}catch{}if(trackProgress)await recordStageProgress(env,{fetchedAt,lastStage:'completed',cumulativeMs:Date.parse(completedAt)-Date.parse(fetchedAt),stageDurationsMs,at:completedAt});return result;}
function rejectionReasons(rejected){return rejected.reduce((accumulator,row)=>{accumulator[row.reason]=(accumulator[row.reason]||0)+1;return accumulator;},{});}
// 2026-08-14 CEO diagnostic directive: event_not_allowed_or_started became the dominant real
// PREMATCH rejection after #1049/#1050's sport-budget change. Never visible before beyond an
// aggregate count -- this samples up to 8 distinct real events with their real status/startsAt
// and the exact kickoffDeltaMs measured at rejection time, so a genuine "kickoff passed during
// this cycle's real processing time" can be told apart from a timestamp/mapping bug, without
// ever freezing or fabricating time.
function eventNotAllowedSample(rejected,limit=8){const seen=new Set(),sample=[];for(const row of rejected){if(row.reason!=='event_not_allowed_or_started')continue;const item=row.item||{};if(seen.has(item.eventId))continue;seen.add(item.eventId);sample.push({eventId:item.eventId||null,status:item.status||null,startsAt:item.startsAt||null,homeTeam:item.homeTeam||null,awayTeam:item.awayTeam||null,kickoffDeltaMs:item.kickoffDeltaMs??null,nowMsAtCheck:item.nowMsAtCheck??null});if(sample.length>=limit)break;}return sample;}
const FAMILY_UNCLASSIFIED='sin_identidad_de_mercado_determinable';
// 2026-09-05 (CTO P0, real production evidence): `positiveValue` below is computed from
// buildMarketConsensus's radarState/ruleStatus, BEFORE orchestratePickPipeline's
// applySportingProbabilityModel/applyIndependentModel ever runs. For the BET365_INDEPENDENT
// lane (Bet365-only pricing, MIN_VALID_BOOKMAKERS=1 -- see the "positive=true" comment in
// buildMarketConsensus above), radarState is ALWAYS set to 'ANALYZE' regardless of real value,
// with expectedValue/expectedEdge explicitly reported as pending (0) -- comparing Bet365's own
// price against its own de-vigged probability would be circular. So `positiveValue` here means
// "structurally eligible, Bet365-verified, awaiting the real independent-model verdict" for that
// lane, NOT "confirmed positive expected value". The genuine post-evaluation verdict (BetPro's
// modeled probability vs. Bet365's break-even probability, and whether EV actually cleared the
// minimum threshold) lives in expectedValueDecomposition (pick-pipeline-orchestrator.js),
// computed from `processed` AFTER the independent/hybrid sporting model has run. Read the two
// together -- never `positiveValue` alone -- to see how many of these "eligible" candidates ever
// became a real positive-EV one, per family.
function rejectionFamily(entry){const item=entry?.item;if(item?.family)return item.family;if(item?.dimensions?.family)return item.dimensions.family;const quote=item?.quote;if(quote){try{return quoteDimensions(quote).family||FAMILY_UNCLASSIFIED;}catch{return FAMILY_UNCLASSIFIED;}}const market=item?.market;if(market){try{return quoteDimensions({market}).family||FAMILY_UNCLASSIFIED;}catch{return FAMILY_UNCLASSIFIED;}}return FAMILY_UNCLASSIFIED;}
function survivalRow(byFamily,family){if(!byFamily.has(family))byFamily.set(family,{family,requested:0,normalized:0,threeOrMoreBookmakers:0,bet365Verified:0,exactIdentity:0,positiveValue:0,committeeApproved:0,eligibleForReview:0,rejectionReasons:{}});return byFamily.get(family);}
function marketFamilySurvivalTable({rejected=[],accepted=[],picks=[]}={}){const byFamily=new Map();for(const entry of rejected){const row=survivalRow(byFamily,rejectionFamily(entry));row.requested+=1;row.rejectionReasons[entry.reason]=(row.rejectionReasons[entry.reason]||0)+1;}for(const item of accepted){const row=survivalRow(byFamily,item.family||FAMILY_UNCLASSIFIED);row.requested+=1;row.normalized+=1;row.exactIdentity+=1;if(Number(item.consensusTrace?.validBookmakers||0)>=MIN_VALID_BOOKMAKERS)row.threeOrMoreBookmakers+=1;if(hasValidBet365Reference(item))row.bet365Verified+=1;if(item.radarState==='ANALYZE'||item.ruleStatus==='PASSED')row.positiveValue+=1;}for(const pick of picks){const row=survivalRow(byFamily,pick.market?.family||FAMILY_UNCLASSIFIED);row.committeeApproved+=1;row.eligibleForReview+=1;}return[...byFamily.values()].sort((left,right)=>right.requested-left.requested);}
async function feedStatus(env={}){return{ok:true,sourceDefault:'fixture',dryRun:true,kvConfigured:!!env.LIVE_KV,remoteConfigured:providerStatus(env).configured,provider:providerStatus(env),providers:await registry(env),allowedMarkets:[...ALLOWED_MARKETS],cacheKey:CACHE_KEY};}
async function providersStatus(env={}){return{ok:true,dryRun:true,providers:await registry(env)};}
async function providersTest({env={},body={},fetchImpl}={}){const remote=body.source==='remote'||body.provider||body.requestedProvider,allowRemote=body.confirmRemote===true&&body.dryRun!==false;return runFeedPickPipeline({env,source:remote?'remote':'fixture',requestedProvider:body.provider||body.requestedProvider||'auto',allowRemote,fetchImpl});}
async function runProvidersDry({env={},body={},fetchImpl}={}){const remote=body.source==='remote'||body.provider||body.requestedProvider,allowRemote=body.confirmRemote===true&&body.dryRun!==false;return runFeedPickPipeline({env,source:remote?'remote':'fixture',requestedProvider:body.provider||body.requestedProvider||'auto',allowRemote,fetchImpl});}

module.exports={ALLOWED_MARKETS,MARKET_SELECTIONS,CACHE_KEY,PICK_PREVIEW_CACHE_TTL_SECONDS,normalizeFeed,appendBet365ReferenceQuotes,runFeedPickPipeline,feedStatus,providersStatus,providersTest,runProvidersDry,fetchRemoteFeed,buildFixtureFeed,dedupKey,consensusKey,quoteDimensions,canonicalPipelineMarket,buildMarketConsensus,marketFamilySurvivalTable,enrichRawWithConsensus,enrichWithBet365,enrichWithIntelligence,coverageEventKey,hasValidBet365Reference,governedConsensusCandidate,crossProviderCoverage,attachInlineBet365Reference,reuseInlineBet365References,validInlineBet365Odd,eventNotAllowedSample,rejectionReasons,STAGE_PROGRESS_CACHE_KEY,recordStageProgress,eventHasBet365DecisivePotential,buildBet365DecisivePotentialIndex,stillPlausiblePick,scoreEventFromEvidence,preselectEventsByHistoricalModel,selectPriorityAndExplorationCandidates,MAX_PRESELECTION_EVIDENCE_CANDIDATES};