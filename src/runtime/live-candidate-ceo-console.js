import backpressure from '../intelligence/api-football-backpressure.js';
import { resolveApiFootballBaseUrl } from '../ingestion/api-football-proxy-base-url.js';
import { getLiveHistoricalContext } from '../intelligence/live-historical-context.js';

const { requestApiFootballRows } = backpressure;
const FIXTURE_DETAIL_PREFIX='betpro:ceo:live:fixture-detail:v1:';
const FIXTURE_DETAIL_TTL_SECONDS=15*60;
const LIVE_STATUSES=new Set(['1H','HT','2H','ET','BT','P','SUSP','INT','LIVE','IN_PROGRESS','IN-PLAY','IN_PLAY']);
const MAX_BET365_BOARD_ROWS=16;

function text(value){return String(value??'').trim();}
function finite(value){if(value===null||value===undefined||value==='')return null;const n=Number(value);return Number.isFinite(n)?n:null;}
function list(value){return Array.isArray(value)?value:[];}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function rootSnapshot(snapshot={}){return snapshot?.result&&typeof snapshot.result==='object'?snapshot.result:snapshot;}
function normalize(value){return text(value).toUpperCase().replace(/\s+/g,'_');}
function normalizeBookmaker(value){return text(value).toLowerCase().replace(/[^a-z0-9]+/g,'');}
function eventPool(root={}){return[...list(root.verifiedCandidates),...list(root.candidates),...list(root.events)];}
function uniqueEvents(root={}){const seen=new Set(),rows=[];for(const event of eventPool(root)){const key=text(event?.fixtureId)||`${text(event?.homeTeam)}:${text(event?.awayTeam)}`;if(!key||seen.has(key))continue;seen.add(key);rows.push(event);}return rows;}
export function rawLiveEventForCandidate(snapshot={},data={}){const root=rootSnapshot(snapshot),fixtureId=text(data.fixtureId);return uniqueEvents(root).find(event=>text(event?.fixtureId)===fixtureId)||null;}

function apiKey(env={}){return text(env.BETPRO_API_FOOTBALL_KEY||env.API_SPORTS_KEY);}
function fixtureCacheKey(fixtureId){return`${FIXTURE_DETAIL_PREFIX}${encodeURIComponent(text(fixtureId))}`;}
async function readCachedFixture(env={},fixtureId=''){try{const raw=await env?.LIVE_KV?.get?.(fixtureCacheKey(fixtureId));return raw?JSON.parse(raw):null;}catch{return null;}}
async function writeCachedFixture(env={},fixtureId='',value={}){try{if(env?.LIVE_KV?.put)await env.LIVE_KV.put(fixtureCacheKey(fixtureId),JSON.stringify(value),{expirationTtl:FIXTURE_DETAIL_TTL_SECONDS});}catch{}}
function fixtureDetailsFromRow(row={}){const venue=row?.fixture?.venue||{};return{
  country:text(row?.league?.country)||null,
  competition:text(row?.league?.name)||null,
  competitionId:finite(row?.league?.id),
  season:finite(row?.league?.season),
  round:text(row?.league?.round)||null,
  kickoffAt:text(row?.fixture?.date)||null,
  timezone:text(row?.fixture?.timezone)||null,
  venue:text(venue?.name)||null,
  city:text(venue?.city)||null,
  referee:text(row?.fixture?.referee)||null,
  liveStatus:text(row?.fixture?.status?.short)||null,
  statusLong:text(row?.fixture?.status?.long)||null,
  source:'api-football-fixture'
};}
export async function loadLiveFixtureDetails(env={},event={},options={}){
  const fixtureId=text(event?.fixtureId);
  const embedded={country:text(event?.country)||null,competition:text(event?.competition)||null,competitionId:finite(event?.competitionId),season:finite(event?.season),round:text(event?.round)||null,kickoffAt:text(event?.kickoffAt||event?.fixtureDate)||null,timezone:text(event?.timezone)||null,venue:text(event?.venue)||null,city:text(event?.city)||null,referee:text(event?.referee)||null,liveStatus:text(event?.status)||null,statusLong:text(event?.statusLong)||null,source:'verified-snapshot'};
  if(embedded.country&&embedded.kickoffAt)return embedded;
  if(!fixtureId)return embedded;
  const cached=await readCachedFixture(env,fixtureId);if(cached)return{...embedded,...cached,source:cached.source||'api-football-fixture-cache'};
  const key=apiKey(env);if(!key)return{...embedded,detailBlocker:'API_FOOTBALL_KEY_REQUIRED'};
  const requestRows=options.requestRows||requestApiFootballRows,fetchImpl=options.fetchImpl||fetch,base=resolveApiFootballBaseUrl(env),url=new URL('/fixtures',base);url.searchParams.set('id',fixtureId);
  try{
    const rows=await requestRows({url:url.toString(),headers:{accept:'application/json','x-apisports-key':key},fetchImpl,store:env.LIVE_KV,lane:'live'});
    const row=list(rows)[0];if(!row)return{...embedded,detailBlocker:'FIXTURE_DETAIL_NOT_FOUND'};
    const details={...fixtureDetailsFromRow(row),checkedAt:new Date(options.nowMs||Date.now()).toISOString()};await writeCachedFixture(env,fixtureId,details);return{...embedded,...details};
  }catch(error){return{...embedded,detailBlocker:/429|rate.?limit|too many requests/i.test(text(error?.message||error))?'FIXTURE_DETAIL_RATE_LIMITED':'FIXTURE_DETAIL_FAILED'};}
}

function resultSplit(value={}){return{matches:finite(value.matches),wins:finite(value.wins),draws:finite(value.draws),losses:finite(value.losses),goalsFor:finite(value.goalsFor),goalsAgainst:finite(value.goalsAgainst)};}
function teamHistoricalSummary(summary={}){return{
  matches:finite(summary.matches),wins:finite(summary.wins),draws:finite(summary.draws),losses:finite(summary.losses),winPct:finite(summary.winPct),drawPct:finite(summary.drawPct),lossPct:finite(summary.lossPct),
  goalsFor:finite(summary.goalsFor),goalsAgainst:finite(summary.goalsAgainst),goalsForPerMatch:finite(summary.goalsForPerMatch),goalsAgainstPerMatch:finite(summary.goalsAgainstPerMatch),cleanSheetPct:finite(summary.cleanSheetPct),bttsPct:finite(summary.bttsPct),over15Pct:finite(summary.over15Pct),over25Pct:finite(summary.over25Pct),
  home:resultSplit(summary.home||{}),away:resultSplit(summary.away||{}),recent10:resultSplit(summary.recent10||{})
};}
function halfSplit(value={}){return{matches:finite(value.matches),scoredPct:finite(value.scoredPct),concededPct:finite(value.concededPct),over05Pct:finite(value.over05Pct),over15Pct:finite(value.over15Pct),bttsPct:finite(value.bttsPct),leadingPct:finite(value.leadingPct),trailingPct:finite(value.trailingPct),avgGoals:finite(value.avgGoals)};}
function firstHalfSummary(summary={}){return{...halfSplit(summary),home:halfSplit(summary.home||{}),away:halfSplit(summary.away||{}),recent10:halfSplit(summary.recent10||{})};}
function genericNewsRows(value){const rows=Array.isArray(value)?value:Array.isArray(value?.items)?value.items:[];return rows.slice(0,3).map(item=>({title:text(item?.title||item?.headline||item?.name||item?.type)||null,summary:text(item?.summary||item?.description||item?.detail)||null,date:text(item?.date||item?.publishedAt||item?.observedAt)||null})).filter(item=>item.title||item.summary);}
function compactHistoryFixture(row={}){const data=row?.data||{},goals=data.goals||row.goals||{},date=text(data.date||row.date||row.observedAt)||null;return{date,competition:text(data.competitionName||row.competitionName)||null,country:text(data.country||row.country)||null,round:text(data.round||row.round)||null,homeTeam:text(data.homeTeam||row.homeTeam)||null,awayTeam:text(data.awayTeam||row.awayTeam)||null,homeGoals:finite(goals.home??data.goalsHome),awayGoals:finite(goals.away??data.goalsAway)};}
export async function loadCeoHistoricalContext(env={},event={},options={}){
  if(event?.liveHistoricalContext&&typeof event.liveHistoricalContext==='object')return event.liveHistoricalContext;
  const homeTeamId=text(event?.homeTeamId),awayTeamId=text(event?.awayTeamId);if(!homeTeamId||!awayTeamId)return{available:false,blockers:['LIVE_TEAM_IDS_REQUIRED'],summaries:null,homeNews:[],awayNews:[]};
  try{return await getLiveHistoricalContext(env,{homeTeamId,awayTeamId,fixtureId:event.fixtureId,season:event.season},{nowMs:options.nowMs,fetchImpl:options.fetchImpl,allowProviderFallback:false});}catch(error){return{available:false,blockers:['LIVE_HISTORICAL_CONTEXT_FAILED'],error:text(error?.message||error).slice(0,240),summaries:null,homeNews:[],awayNews:[]};}
}

function statsFromRadar(radar={}){const values=radar?.values||{};const side=name=>{const row=values?.[name]||{};return{shotsOnTarget:finite(row.shotsOnTarget),totalShots:finite(row.totalShots),blockedShots:finite(row.blockedShots),dangerousAttacks:finite(row.dangerousAttacks),corners:finite(row.corners),possession:finite(row.possession),xg:finite(row.xg),fouls:finite(row.fouls),yellowCards:finite(row.yellowCards),redCards:finite(row.redCards),offsides:finite(row.offsides),goalkeeperSaves:finite(row.goalkeeperSaves)};};return{home:side('home'),away:side('away'),coverage:list(radar?.coverage?.present),coverageCount:finite(radar?.coverage?.count),coverageSufficient:radar?.coverage?.sufficient===true,momentumScore:finite(radar?.momentumScore),dominantSide:text(radar?.dominantSide)||null,signalCount:finite(radar?.signalCount),signals:list(radar?.signals),thesis:text(radar?.suggestedThesis)||null};}
function selectedMarket(event={},data={}){const radar=event?.radar||{},selected=radar.bestVerifiedMarket||list(radar.rankedVerifiedMarkets)[0]||list(radar.recommendedMarkets)[0]||null;return selected&&typeof selected==='object'?selected:{};}
function quoteAgeSeconds(quote={},nowMs=Date.now()){const parsed=Date.parse(text(quote.timestamp||quote.quoteTimestamp));return Number.isFinite(parsed)?Math.max(0,Math.floor((nowMs-parsed)/1000)):null;}
function bet365QuoteBoard(event={},nowMs=Date.now()){const rows=list(event?.radar?.prefetchedConsensusQuotes).filter(quote=>normalizeBookmaker(quote?.bookmaker)==='bet365'),seen=new Set(),board=[];for(const quote of rows){const key=[text(quote.market),text(quote.selection),finite(quote.line)??'',text(quote.period)].join('|');if(seen.has(key))continue;seen.add(key);board.push({market:text(quote.market)||null,selection:text(quote.selection)||null,line:finite(quote.line),period:text(quote.period)||'live',price:finite(quote.decimalOdd??quote.price),timestamp:text(quote.timestamp||quote.quoteTimestamp)||null,ageSeconds:quoteAgeSeconds(quote,nowMs)});if(board.length>=MAX_BET365_BOARD_ROWS)break;}return board;}
function marketDiagnostics(event={},nowMs=Date.now()){const radar=event?.radar||{},diag=radar?.bet365SignalDiagnostics||{},intel=radar?.marketIntelligence||{},verification=radar?.bet365Verification||{},board=bet365QuoteBoard(event,nowMs);return{
  sourceSignals:finite(diag.recommendedMarketsCount??intel.sourceSignals),expandedCandidates:finite(diag.expandedCandidatesCount??intel.candidatesConsidered),normalizedQuotes:finite(diag.totalNormalizedQuotes),bet365Quotes:finite(diag.totalBet365Quotes??verification.quotesReceived)??board.length,candidateFilters:list(diag.candidateFilters).slice(0,8),finalBlocker:text(diag.finalBlocker||radar?.marketCoverage?.blocker)||null,consensusBookmakers:list(intel.consensusBookmakers),consensusPrefetchComplete:intel.consensusPrefetchComplete===true,selectedMarket:text(intel.selectedMarket)||null,selectedLine:finite(intel.selectedLine),selectedProbability:finite(intel.selectedModelProbability),selectedImpliedProbability:finite(intel.selectedImpliedProbability),selectedEdge:finite(intel.selectedEdge),selectedExpectedValue:finite(intel.selectedExpectedValue),bet365Board:board
};}
function check(key,label,status,detail){return{key,label,status,detail:text(detail)||null};}
function buildChecks(data={},event={},history={}){const radar=event?.radar||{},selected=selectedMarket(event,data),checks=[];const status=normalize(event?.status);checks.push(check('fixture_identity','Identidad exacta del partido',data.fixtureId&&data.homeTeam&&data.awayTeam?'PASS':'FAIL',data.fixtureId||'fixture_id pendiente'));checks.push(check('live_status','Partido sigue LIVE',LIVE_STATUSES.has(status)?'PASS':'PENDING',event?.status||'estado no disponible'));checks.push(check('live_stats','Estadísticas LIVE suficientes',radar?.coverage?.sufficient===true?'PASS':list(radar?.blockers).includes('LIVE_STATS_MISSING')?'FAIL':'PENDING',`cobertura ${radar?.coverage?.count??0}/6`));checks.push(check('market_signal','Mercado + selección concretos',data.market&&data.selection?'PASS':data.blocker==='LIVE_MARKET_SIGNAL_REQUIRED'?'FAIL':'PENDING',data.market&&data.selection?`${data.market} · ${data.selection}`:'hipótesis todavía no formulada'));checks.push(check('bet365_exact','Bet365 exacta',data?.bet365?.verified===true&&finite(data?.bet365?.price)!==null?'PASS':'FAIL',data?.bet365?.verified===true?`cuota ${data.bet365.price}`:'cuota exacta pendiente'));const age=finite(data?.bet365?.ageSeconds);checks.push(check('bet365_fresh','Bet365 fresca ≤60s',age!==null&&age>=0&&age<=60?'PASS':data?.bet365?.verified===true?'FAIL':'PENDING',age===null?'timestamp pendiente':`${age}s`));const probability=finite(selected?.modelProbability);checks.push(check('probability','Probabilidad defendible',probability!==null?'PASS':'PENDING',probability===null?'modelo pendiente':`${(probability*100).toFixed(2)}%`));const edge=finite(data.edge??selected?.edge);checks.push(check('edge','Edge mínimo LIVE ≥3%',edge===null?'PENDING':edge>=0.03?'PASS':'FAIL',edge===null?'pendiente':`${(edge*100).toFixed(2)}%`));const ev=finite(data.expectedValue??selected?.expectedValue);checks.push(check('ev','EV mínimo LIVE ≥5%',ev===null?'PENDING':ev>=0.05?'PASS':'FAIL',ev===null?'pendiente':`${(ev*100).toFixed(2)}%`));checks.push(check('history','Evidencia histórica',history?.available===true?'PASS':list(history?.blockers).length?'FAIL':'PENDING',history?.available===true?'contexto histórico disponible':list(history?.blockers).join(', ')||'pendiente'));checks.push(check('committee','Comité automático completo','PENDING',data.previewGatePassed===true?'preview técnico superado; revisión completa pendiente':data.blocker||'pendiente'));return checks;}

export async function buildCeoLiveConsoleContext(snapshot={},data={},env={},options={}){
  const event=rawLiveEventForCandidate(snapshot,data)||{};
  const nowMs=Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now();
  const [fixture,history]=await Promise.all([loadLiveFixtureDetails(env,event,options),loadCeoHistoricalContext(env,event,{...options,nowMs})]);
  const selected=selectedMarket(event,data),probability=finite(selected?.modelProbability),impliedProbability=finite(selected?.impliedProbability),checks=buildChecks(data,event,history),summaries=history?.summaries||{};
  return{
    fixtureDetails:fixture,
    modelProbability:probability,
    impliedProbability,
    fairOdds:probability!==null&&probability>0?1/probability:null,
    stats:statsFromRadar(event?.radar||{}),
    sportsEvidence:{thesis:text(event?.radar?.suggestedThesis)||null,rationale:text(selected?.rationale)||null,signalCount:finite(event?.radar?.signalCount),momentumScore:finite(event?.radar?.momentumScore),dominantSide:text(event?.radar?.dominantSide)||null,signals:list(event?.radar?.signals)},
    marketEvidence:marketDiagnostics(event,nowMs),
    historicalEvidence:{available:history?.available===true,source:text(history?.warehouse?.source)||null,generatedAt:text(history?.generatedAt)||null,cacheHit:history?.cacheHit===true,blockers:list(history?.blockers),home:teamHistoricalSummary(summaries?.home||{}),away:teamHistoricalSummary(summaries?.away||{}),firstHalf:{home:firstHalfSummary(summaries?.firstHalf?.home||{}),away:firstHalfSummary(summaries?.firstHalf?.away||{})},headToHead:{matches:finite(summaries?.headToHead?.matches),homeTeam:teamHistoricalSummary(summaries?.headToHead?.homeTeam||{}),awayTeam:teamHistoricalSummary(summaries?.headToHead?.awayTeam||{})},recentHomeFixtures:list(history?.homeFixtures).slice(0,8).map(compactHistoryFixture),recentAwayFixtures:list(history?.awayFixtures).slice(0,8).map(compactHistoryFixture),headToHeadFixtures:list(history?.headToHead).slice(0,8).map(compactHistoryFixture),homeNews:genericNewsRows(history?.homeNews),awayNews:genericNewsRows(history?.awayNews)},
    liveIncidents:list(event?.liveIncidents).slice(0,8),
    checks,
    passedFilters:checks.filter(item=>item.status==='PASS').map(item=>item.key),
    failedFilters:checks.filter(item=>item.status==='FAIL').map(item=>item.key),
    pendingFilters:checks.filter(item=>item.status==='PENDING').map(item=>item.key)
  };
}

export{FIXTURE_DETAIL_PREFIX,FIXTURE_DETAIL_TTL_SECONDS,MAX_BET365_BOARD_ROWS,bet365QuoteBoard,marketDiagnostics};
export default{buildCeoLiveConsoleContext,rawLiveEventForCandidate,loadLiveFixtureDetails,loadCeoHistoricalContext};
