const {fromTheOddsApi}=require('./provider-adapters');
const {balancePrematchDiscoveryRows}=require('./prematch-league-priority');

const BASE_URL='https://api.the-odds-api.com/v4';
const MAX_PREMATCH_HORIZON_MS=24*60*60*1000;
const MAX_KICKOFF_SKEW_MS=10*60*1000;
const DEFAULT_SPORT_SCAN_LIMIT=40;
const MAX_SPORT_SCAN_LIMIT=100;
const DEFAULT_ODDS_SPORT_LIMIT=5;
const MAX_GUIDED_ODDS_SPORT_LIMIT=20;
const DEFAULT_DISCOVERY_DELAY_MS=200;
const DEFAULT_DISCOVERY_CONCURRENCY=4;
const MAX_EXPLICIT_BOOKMAKERS=1;
const CLUB_NOISE=/\b(fc|cf|sc|afc|club|football|futbol|deportivo|sporting|fk|ofk|sk|nk|pfc|ac|as|cd|ud|sv|vfb|tsv|mtk|bk)\b/g;
const COMPETITION_NOISE=new Set(['soccer','football','futbol','league','liga','division','división','primera','premier','championship','cup','copa','women','womens','men','mens']);
const CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS=new Set([
  'soccer_concacaf_leagues_cup',
  'soccer_japan_j_league',
  'soccer_china_superleague',
  'soccer_england_efl_cup',
  'soccer_germany_bundesliga2',
  'soccer_sweden_superettan',
  'soccer_germany_liga3',
  'soccer_korea_kleague1',
  'soccer_poland_ekstraklasa',
  'soccer_sweden_allsvenskan'
]);

function clean(value){return String(value||'').trim();}
function csv(value){return clean(value).split(',').map(clean).filter(Boolean);}
function bounded(value,fallback,max){const parsed=Number(value);return Number.isFinite(parsed)&&parsed>0?Math.min(Math.floor(parsed),max):fallback;}
function guidedBounded(value,defaultValue,max){const parsed=Number(value);const resolved=Number.isFinite(parsed)&&parsed>0?Math.floor(parsed):defaultValue;return Math.max(defaultValue,Math.min(resolved,max));}
function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
function withQuery(path,params={}){const url=new URL(`${BASE_URL}${path}`);for(const [key,value] of Object.entries(params))if(value!==undefined&&value!==null&&value!=='')url.searchParams.set(key,value);return url.toString();}
function oddsSourceParams(){return{bookmakers:'bet365'};}
async function providerHttpError(response){const error=new Error(`provider_http_${response?.status||'unknown'}`);try{const body=await response.json();error.providerErrorCode=clean(body?.error_code)||null;error.providerMessage=clean(body?.message)||null;}catch{}return error;}
async function fetchJson(url,fetchImpl=fetch){for(let attempt=0;attempt<2;attempt++){const response=await fetchImpl(url,{headers:{accept:'application/json'}});if(response?.ok)return response.json().catch(()=>{throw new Error('provider_invalid_json');});if(response?.status===429&&attempt===0){const retryAfterSeconds=Number(response?.headers?.get?.('retry-after')),delay=Number.isFinite(retryAfterSeconds)&&retryAfterSeconds>0?Math.min(retryAfterSeconds*1000,2000):500;await sleep(delay);continue;}throw await providerHttpError(response);}throw new Error('provider_http_429');}
function commenceTimeParam(ms){return new Date(ms).toISOString().replace(/\.\d{3}Z$/,'Z');}
function isStructuralEventsFormatError(providerErrorCode){return /COMMENCE_TIME/i.test(clean(providerErrorCode));}
function isUsageCreditsExhausted(error={}){return clean(error?.providerErrorCode).toUpperCase()==='OUT_OF_USAGE_CREDITS'||/OUT_OF_USAGE_CREDITS/i.test(clean(error?.providerMessage));}
function footballSport(row={}){return row.active===true&&row.has_outrights!==true&&(clean(row.group).toLowerCase()==='soccer'||clean(row.key).startsWith('soccer_'));}
function withinWindow(event={},nowMs=Date.now()){const kickoff=Date.parse(event.commence_time||''),delta=kickoff-nowMs;return Number.isFinite(kickoff)&&delta>=0&&delta<=MAX_PREMATCH_HORIZON_MS;}
function elapsedAwareNowMs(baseNowMs,wallStartedAtMs,wallNowMs=Date.now()){const base=Number(baseNowMs),started=Number(wallStartedAtMs),current=Number(wallNowMs);if(!Number.isFinite(base)||!Number.isFinite(started)||!Number.isFinite(current))return baseNowMs;return base+Math.max(0,current-started);}
// P0 2026-09-10 (issue #1453, global PREMATCH fixture universe): sportKey/oddsAuthorized are
// additive fields so a downstream fixture-universe aggregator can tell which candidates came from
// a CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS sport key (never priced, but still a real discovered
// fixture that must not become invisible) without re-deriving it from the bare "football" sport
// label this function has always returned.
function normalizeEventCandidate(event={},sport={}){const sportKey=clean(sport.key)||null;return{id:clean(event.id),sport:'football',sportKey,competition:clean(event.sport_title||sport.title||sport.description||sport.key),startsAt:event.commence_time,homeTeam:clean(event.home_team),awayTeam:clean(event.away_team),status:'scheduled',odds:[],oddsAuthorized:sportKey?!CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS.has(sportKey):true};}
function canonicalTeam(value){return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(CLUB_NOISE,' ').replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function distinctiveTokens(value){return canonicalTeam(value).split(' ').filter(token=>token.length>=5);}
function teamCompatible(left,right){const a=canonicalTeam(left),b=canonicalTeam(right);if(!a||!b)return false;if(a===b)return true;const aTokens=distinctiveTokens(a),bTokens=distinctiveTokens(b);if(!aTokens.length||!bTokens.length)return false;const smaller=aTokens.length<=bTokens.length?aTokens:bTokens,larger=aTokens.length<=bTokens.length?bTokens:aTokens;if(smaller.length===1&&smaller[0].length<7)return false;return smaller.every(token=>larger.includes(token));}
function competitionTokens(value){return clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).filter(token=>token.length>=3&&!COMPETITION_NOISE.has(token));}
function targetCompetition(event={}){return event.competition||event.league?.name||event.league||'';}
function sportSearchText(sport={}){return[sport.key,sport.title,sport.description,sport.group].map(clean).join(' ');}
function targetSportScore(sport={},targetEvents=[]){const haystack=new Set(competitionTokens(sportSearchText(sport)));let best=0;for(const event of Array.isArray(targetEvents)?targetEvents:[]){const tokens=competitionTokens(targetCompetition(event));if(!tokens.length)continue;const matched=tokens.filter(token=>haystack.has(token)).length,score=matched*100+(matched===tokens.length?25:0);if(score>best)best=score;}return best;}
function prioritizeFootballSports(sports=[],targetEvents=[]){const rows=Array.isArray(sports)?[...sports]:[];if(!Array.isArray(targetEvents)||!targetEvents.length)return rows;return rows.sort((a,b)=>targetSportScore(b,targetEvents)-targetSportScore(a,targetEvents)||clean(a.key).localeCompare(clean(b.key)));}
function sameFixture(event={},target={}){const eventHome=event.home_team||event.homeTeam||event.home,eventAway=event.away_team||event.awayTeam||event.away,targetHome=target.homeTeam||target.home||target.home_team,targetAway=target.awayTeam||target.away||target.away_team,eventKickoff=Date.parse(event.commence_time||event.startsAt||event.date||''),targetKickoff=Date.parse(target.startsAt||target.kickoff||target.date||'');return teamCompatible(eventHome,targetHome)&&teamCompatible(eventAway,targetAway)&&Number.isFinite(eventKickoff)&&Number.isFinite(targetKickoff)&&Math.abs(eventKickoff-targetKickoff)<=MAX_KICKOFF_SKEW_MS;}
function overlapCount(events=[],targets=[]){if(!Array.isArray(targets)||!targets.length)return 0;return events.reduce((count,event)=>count+(targets.some(target=>sameFixture(event,target))?1:0),0);}
function resolveDiscoveryLimits(env={},targetEvents=[]){const guidedByBet365Catalog=Array.isArray(targetEvents)&&targetEvents.length>0;return{scanLimit:guidedByBet365Catalog?guidedBounded(env.BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT,DEFAULT_SPORT_SCAN_LIMIT,MAX_SPORT_SCAN_LIMIT):bounded(env.BETPRO_THE_ODDS_API_SPORT_SCAN_LIMIT,DEFAULT_SPORT_SCAN_LIMIT,MAX_SPORT_SCAN_LIMIT),oddsSportLimit:guidedByBet365Catalog?guidedBounded(env.BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT,DEFAULT_ODDS_SPORT_LIMIT,MAX_GUIDED_ODDS_SPORT_LIMIT):bounded(env.BETPRO_THE_ODDS_API_ODDS_SPORT_LIMIT,DEFAULT_ODDS_SPORT_LIMIT,MAX_GUIDED_ODDS_SPORT_LIMIT),guidedByBet365Catalog};}
function rotateRows(rows=[],seed=0){if(!Array.isArray(rows)||rows.length<=1)return Array.isArray(rows)?rows:[];const offset=((Math.floor(Number(seed)||0)%rows.length)+rows.length)%rows.length;return rows.slice(offset).concat(rows.slice(0,offset));}
function rowKey(row={}){return clean(row?.sport?.key||row?.key);}
function selectOddsSportRows(eventRows=[],targetEvents=[],selectionPoolLimit=DEFAULT_ODDS_SPORT_LIMIT,successTarget=DEFAULT_ODDS_SPORT_LIMIT,rotationSeed=0){
  const rows=Array.isArray(eventRows)?[...eventRows]:[];
  const overlapping=rows.filter(row=>Number(row?.overlap||0)>0);
  const competitionTargeted=rows.filter(row=>Number(row?.targetScore||0)>0);
  const active=rows.filter(row=>Array.isArray(row?.events)&&row.events.length>0);
  const primary=overlapping.length?overlapping:competitionTargeted.length?competitionTargeted:[];
  const mode=overlapping.length?'exact_fixture_overlap_plus_rotating_active':competitionTargeted.length?'competition_targeted_plus_rotating_active':active.length?'rotating_active_events_fallback':'none';
  const limit=Math.max(0,Number(selectionPoolLimit)||0);
  if(!limit||!active.length)return{selected:[],mode};
  if(!primary.length){
    const ranked=balancePrematchDiscoveryRows(active,successTarget);
    return{selected:rotateRows(ranked,rotationSeed).slice(0,limit),mode};
  }
  const primaryKeys=new Set(primary.map(rowKey));
  const secondary=active.filter(row=>!primaryKeys.has(rowKey(row)));
  const secondaryReserve=secondary.length?Math.min(secondary.length,Math.max(2,Math.floor(limit*0.30))):0;
  const primaryBudget=Math.max(1,limit-secondaryReserve);
  const rankedPrimary=balancePrematchDiscoveryRows(primary,successTarget);
  const rankedSecondary=rotateRows(balancePrematchDiscoveryRows(secondary,successTarget),rotationSeed);
  const selected=[...rankedPrimary.slice(0,primaryBudget),...rankedSecondary.slice(0,secondaryReserve)];
  // 2026-09-06 (CTO P0, real production evidence): when there are fewer real major/target rows
  // than primaryBudget (e.g. 6 major leagues against a 14-row budget), the unused capacity was
  // previously wasted instead of reaching more real active leagues -- exactly the kind of gap that
  // still let one league (e.g. Dutch Eredivisie) dominate a real cycle's selection despite this
  // fix. Any leftover capacity now goes to MORE real active secondary/minor leagues first (the
  // whole point of this fix), and only falls back to additional primary rows if secondary is
  // itself exhausted too.
  if(selected.length<limit){
    const selectedKeys=new Set(selected.map(rowKey));
    selected.push(...rankedSecondary.filter(row=>!selectedKeys.has(rowKey(row))).slice(0,limit-selected.length));
  }
  if(selected.length<limit){
    const selectedKeys=new Set(selected.map(rowKey));
    selected.push(...rankedPrimary.filter(row=>!selectedKeys.has(rowKey(row))).slice(0,limit-selected.length));
  }
  return{selected:selected.slice(0,limit),mode};
}
async function mapWithConcurrency(items,concurrency,mapper){const results=new Array(items.length);let nextIndex=0;async function worker(){while(nextIndex<items.length){const index=nextIndex++;results[index]=await mapper(items[index],index);}}await Promise.all(Array.from({length:Math.min(concurrency,items.length)},()=>worker()));return results;}
function marketRequestVariants(env={}){const requested=csv(env.BETPRO_THE_ODDS_API_MARKETS||'h2h'),variants=[];function add(values){const normalized=[...new Set(values.filter(Boolean))];if(normalized.length&&!variants.some(item=>item.join(',')===normalized.join(',')))variants.push(normalized);}add(requested);add(requested.filter(market=>market!=='btts'));add(requested.filter(market=>!['btts','spreads'].includes(market)));add(['h2h','totals']);add(['h2h']);return variants;}
async function fetchOddsForSport({sportKey,apiKey,env,from,to,fetchImpl}){const source=oddsSourceParams(env),attempts=[];for(const markets of marketRequestVariants(env)){const baseParams={apiKey,...source,markets:markets.join(','),oddsFormat:'decimal'};try{const rows=await fetchJson(withQuery(`/sports/${encodeURIComponent(sportKey)}/odds/`,{...baseParams,commenceTimeFrom:from,commenceTimeTo:to}),fetchImpl);return{rows,fallbackWithoutRemoteWindow:false,marketsUsed:markets,marketAttempts:attempts};}catch(error){const reason=clean(error?.message||error);attempts.push({markets,error:reason,withWindow:true});if(reason!=='provider_http_422')throw error;try{const rows=await fetchJson(withQuery(`/sports/${encodeURIComponent(sportKey)}/odds/`,baseParams),fetchImpl);return{rows,fallbackWithoutRemoteWindow:true,marketsUsed:markets,marketAttempts:attempts};}catch(second){const secondReason=clean(second?.message||second);attempts.push({markets,error:secondReason,withWindow:false});if(secondReason!=='provider_http_422')throw second;}}}const failure=new Error('provider_http_422');failure.marketAttempts=attempts;throw failure;}
async function eventsDiscoveryForSport(sport,{apiKey,from,to,fetchImpl,targetEvents,nowMs}){const targetScore=targetSportScore(sport,targetEvents);try{const events=await fetchJson(withQuery(`/sports/${encodeURIComponent(sport.key)}/events`,{apiKey,commenceTimeFrom:from,commenceTimeTo:to}),fetchImpl),eligible=Array.isArray(events)?events.filter(event=>withinWindow(event,nowMs)):[];return{sport,events:eligible,overlap:overlapCount(eligible,targetEvents),targetScore,error:null,providerErrorCode:null,skipped:false};}catch(error){return{sport,events:[],overlap:0,targetScore,error:clean(error?.message||error),providerErrorCode:error?.providerErrorCode||null,skipped:false};}}
function eventsDiscoveryTelemetry(eventRows){const attempted=eventRows.filter(row=>!row.skipped);return{sportsAttempted:attempted.length,sportsUseful:attempted.filter(row=>row.events.length>0).length,sportsFailed:attempted.filter(row=>row.error).length,sportsSkippedByCircuitBreaker:eventRows.filter(row=>row.skipped).length,creditsConsumed:0};}
async function fetchActiveTheOddsApiFootball(env={},fetchImpl=fetch,nowMs=Date.now(),targetEvents=[]){const wallStartedAtMs=Date.now(),apiKey=clean(env.BETPRO_THE_ODDS_API_KEY);if(!apiKey)throw new Error('provider_missing_env_BETPRO_THE_ODDS_API_KEY');const from=commenceTimeParam(nowMs),to=commenceTimeParam(nowMs+MAX_PREMATCH_HORIZON_MS),{scanLimit,oddsSportLimit,guidedByBet365Catalog}=resolveDiscoveryLimits(env,targetEvents),discoveryDelayMs=bounded(env.BETPRO_THE_ODDS_API_DISCOVERY_DELAY_MS,DEFAULT_DISCOVERY_DELAY_MS,2000),discoveryConcurrency=bounded(env.BETPRO_THE_ODDS_API_DISCOVERY_CONCURRENCY,DEFAULT_DISCOVERY_CONCURRENCY,8);const sports=await fetchJson(withQuery('/sports/',{apiKey}),fetchImpl);if(!Array.isArray(sports))throw new Error('provider_invalid_response');const allFootball=sports.filter(footballSport),football=prioritizeFootballSports(allFootball,targetEvents).slice(0,scanLimit);const discoveryParams={apiKey,from,to,fetchImpl,targetEvents,nowMs};let eventRows=[];if(football.length){const[probeSport,...restSports]=football,probeResult=await eventsDiscoveryForSport(probeSport,discoveryParams);eventRows.push(probeResult);if(isStructuralEventsFormatError(probeResult.providerErrorCode)){eventRows.push(...restSports.map(sport=>({sport,events:[],overlap:0,targetScore:targetSportScore(sport,targetEvents),error:`events_discovery_circuit_breaker_skipped:${probeResult.providerErrorCode}`,providerErrorCode:probeResult.providerErrorCode,skipped:true})));}else if(restSports.length){eventRows.push(...await mapWithConcurrency(restSports,discoveryConcurrency,sport=>eventsDiscoveryForSport(sport,discoveryParams)));}}const eligibleRows=eventRows.filter(row=>row.events.length),overlappingRows=eligibleRows.filter(row=>row.overlap>0);const confirmedUnauthorizedRows=eligibleRows.filter(row=>CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS.has(row.sport.key)),oddsEligibleRows=eventRows.filter(row=>!CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS.has(row.sport.key)),selection=selectOddsSportRows(oddsEligibleRows,targetEvents,MAX_GUIDED_ODDS_SPORT_LIMIT,oddsSportLimit,Math.floor(nowMs/(15*60*1000))),selected=selection.selected,discoveryTelemetry=eventsDiscoveryTelemetry(eventRows),sportKeysSkippedByPersistent401=confirmedUnauthorizedRows.map(row=>row.sport.key);if(!selected.length&&!confirmedUnauthorizedRows.length)return{source:'the-odds-api',fetchedAt:new Date(nowMs).toISOString(),events:[],eventCandidates:[],discovery:{activeFootballSports:allFootball.length,sportsScanned:eventRows.length,sportsInside24h:0,oddsSportsRequested:0,eventCandidates:0,targetEvents:Array.isArray(targetEvents)?targetEvents.length:0,overlappingSports:0,overlappingEvents:0,competitionTargetedSports:eventRows.filter(row=>row.targetScore>0).length,selectionMode:selection.mode,prioritizedSportKeys:football.slice(0,5).map(row=>row.key),eventRequestFailures:eventRows.filter(row=>row.error).map(row=>({sportKey:row.sport.key,error:row.error,targetScore:row.targetScore})),eventsDiscoveryTelemetry:discoveryTelemetry,discoveryConcurrency,scanLimit,oddsSportLimit,guidedByBet365Catalog,sportKeysSkippedByPersistent401}};const eventCandidateRows=[...selected,...confirmedUnauthorizedRows],discoveredEventCandidates=eventCandidateRows.flatMap(({sport,events})=>events.map(event=>normalizeEventCandidate(event,sport))).filter(event=>event.id&&event.homeTeam&&event.awayTeam&&event.startsAt),oddsPayloads=[],successfulSportKeys=[],attemptedSportKeys=[],oddsRequestFailures=[],oddsWindowFallbackSportKeys=[],marketFallbacks=[];let oddsAccountCircuitBreaker=null;const maxOddsAttempts=Math.min(selected.length,Math.max(oddsSportLimit,oddsSportLimit*3));for(let index=0;index<selected.length;index++){if(successfulSportKeys.length>=oddsSportLimit||attemptedSportKeys.length>=maxOddsAttempts)break;const{sport}=selected[index];if(attemptedSportKeys.length>0)await sleep(discoveryDelayMs);attemptedSportKeys.push(sport.key);try{const result=await fetchOddsForSport({sportKey:sport.key,apiKey,env,from,to,fetchImpl});oddsPayloads.push(result.rows);successfulSportKeys.push(sport.key);if(result.fallbackWithoutRemoteWindow)oddsWindowFallbackSportKeys.push(sport.key);marketFallbacks.push({sportKey:sport.key,marketsUsed:result.marketsUsed,attempts:result.marketAttempts});}catch(error){oddsRequestFailures.push({sportKey:sport.key,error:clean(error?.message||error),providerErrorCode:error?.providerErrorCode||null,providerMessage:error?.providerMessage||null,marketAttempts:error?.marketAttempts||[]});if(isUsageCreditsExhausted(error)){oddsAccountCircuitBreaker={reason:'OUT_OF_USAGE_CREDITS',sportKey:sport.key};break;}}}const eligibilityNowMs=elapsedAwareNowMs(nowMs,wallStartedAtMs),eventCandidates=discoveredEventCandidates.filter(event=>withinWindow({commence_time:event.startsAt},eligibilityNowMs)),rawOddsRows=oddsPayloads.flatMap(rows=>Array.isArray(rows)?rows:[]).filter(event=>clean(event.sport_key).startsWith('soccer_')),combined=rawOddsRows.filter(event=>withinWindow(event,eligibilityNowMs)),normalized=fromTheOddsApi(combined,{provider:'the-odds-api'});const attemptedRows=selected.filter(row=>attemptedSportKeys.includes(row.sport.key));
  // 2026-09-06 (CTO P0, real production evidence): "por que solo veo una liga si consultasteis
  // 20 ligas reales" -- successfulSportKeys only ever proved the ODDS FETCH succeeded per sport,
  // never how many of that sport's real rows actually had a fixture inside the real 24h
  // prematch window (MAX_PREMATCH_HORIZON_MS) at eligibility time. Counting only, zero new
  // provider cost, so the next real cycle can show exactly which of the 20 successfully-fetched
  // leagues genuinely had zero real fixtures in the next 24h (a real, benign fixture-calendar
  // gap) versus which had real fixtures that were then lost downstream (a real bug to chase).
  const rawEventsBySportKey={},eventsWithinWindowBySportKey={};
  for(const event of rawOddsRows){const key=clean(event.sport_key);if(key)rawEventsBySportKey[key]=(rawEventsBySportKey[key]||0)+1;}
  for(const event of combined){const key=clean(event.sport_key);if(key)eventsWithinWindowBySportKey[key]=(eventsWithinWindowBySportKey[key]||0)+1;}
  return{...normalized,events:normalized.events.map(event=>({...event,sport:'football'})),eventCandidates,discovery:{activeFootballSports:allFootball.length,sportsScanned:eventRows.length,sportsInside24h:eligibleRows.length,oddsSportsRequested:attemptedSportKeys.length,eventCandidates:eventCandidates.length,eventCandidatesDroppedAfterFetch:Math.max(0,discoveredEventCandidates.length-eventCandidates.length),eligibilityElapsedMs:Math.max(0,eligibilityNowMs-nowMs),selectedSportKeys:attemptedSportKeys,prioritizedSportKeys:football.slice(0,5).map(row=>row.key),successfulSportKeys,rawEventsBySportKey,eventsWithinWindowBySportKey,oddsRequestFailures,oddsAccountCircuitBreaker,sportKeysSkippedByPersistent401,oddsWindowFallbackSportKeys,marketFallbacks,eventRequestFailures:eventRows.filter(row=>row.error).map(row=>({sportKey:row.sport.key,error:row.error,targetScore:row.targetScore})),eventsDiscoveryTelemetry:discoveryTelemetry,targetEvents:Array.isArray(targetEvents)?targetEvents.length:0,overlappingSports:overlappingRows.length,overlappingEvents:attemptedRows.reduce((sum,row)=>sum+Number(row.overlap||0),0),competitionTargetedSports:eventRows.filter(row=>row.targetScore>0).length,guidedByBet365:overlappingRows.length>0,guidedByBet365Catalog,selectionMode:selection.mode,requestMode:'bounded_parallel_event_discovery_targeted_direct_odds_with_rotating_minor_league_coverage',discoveryDelayMs,discoveryConcurrency,scanLimit,oddsSportLimit,maxOddsAttempts}};}

module.exports={BASE_URL,MAX_PREMATCH_HORIZON_MS,MAX_KICKOFF_SKEW_MS,DEFAULT_SPORT_SCAN_LIMIT,MAX_SPORT_SCAN_LIMIT,DEFAULT_ODDS_SPORT_LIMIT,MAX_GUIDED_ODDS_SPORT_LIMIT,DEFAULT_DISCOVERY_DELAY_MS,DEFAULT_DISCOVERY_CONCURRENCY,MAX_EXPLICIT_BOOKMAKERS,CLUB_NOISE,CONFIRMED_UNAUTHORIZED_ODDS_SPORT_KEYS,footballSport,withinWindow,elapsedAwareNowMs,normalizeEventCandidate,canonicalTeam,distinctiveTokens,teamCompatible,competitionTokens,targetSportScore,prioritizeFootballSports,sameFixture,overlapCount,resolveDiscoveryLimits,rotateRows,rowKey,selectOddsSportRows,mapWithConcurrency,oddsSourceParams,marketRequestVariants,fetchOddsForSport,fetchActiveTheOddsApiFootball,commenceTimeParam,isStructuralEventsFormatError,isUsageCreditsExhausted,eventsDiscoveryForSport,eventsDiscoveryTelemetry};
