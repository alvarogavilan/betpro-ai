import { runVerifiedLiveRadarScan } from '../operations/live-radar-verified-scan.js';
import { handleCombinationPickAdmin } from '../operations/combination-pick-admin.js';
import { handleCombinationReviewAdmin } from '../operations/combination-review-admin.js';
import liveQuoteNormalizer from '../intelligence/bet365-live-quote-normalizer.js';
import matchDossier from '../intelligence/match-dossier.js';
import { getMatchHistoricalProfile } from '../intelligence/football-library.js';
import pickReviewHandoff from './pick-review-handoff.js';

const FEED_CACHE_KEY='feed:ingestion:last-preview:v1';
const DEFAULT_PREMATCH_LIMIT=12;
const DEFAULT_LIVE_LIMIT=8;
const MAX_LANE_LIMIT=25;
const DEFAULT_LIVE_CONSENSUS_MARKET_LIMIT=5;
const MAX_LIVE_CONSENSUS_MARKET_LIMIT=8;
const DEFAULT_LIVE_CONSENSUS_BOOKMAKERS=['Bet365','Winamax FR','SingBet','William Hill','Betway'];

function text(value){return String(value??'').trim();}
function finite(value){const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;}
function enabled(value){return value===true||text(value).toLowerCase()==='true';}
function bounded(value,fallback){const parsed=Math.floor(Number(value));return Number.isFinite(parsed)?Math.max(1,Math.min(MAX_LANE_LIMIT,parsed)):fallback;}
function object(value){return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}
function list(value){return Array.isArray(value)?value:[];}
function normalize(value){return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');}
function round(value,digits=4){const factor=10**digits;return Math.round(Number(value)*factor)/factor;}

async function readJsonKey(env,key){
  if(!env?.LIVE_KV?.get)return null;
  try{const raw=await env.LIVE_KV.get(key);return raw?JSON.parse(raw):null;}catch{return null;}
}

function uniquePicks(values=[]){
  const seen=new Set(),output=[];
  for(const pick of list(values)){
    const key=text(pick?.id)||[pick?.eventId,pick?.market?.name,pick?.market?.selection,pick?.odds?.referenceBookmakerOddTimestamp].map(text).join('|');
    if(!key||seen.has(key))continue;
    seen.add(key);output.push(pick);
  }
  return output;
}

async function pipelinePicks(env,schedulerResult={}){
  const direct=uniquePicks(schedulerResult?.picks);
  if(direct.length)return direct;
  const cached=await readJsonKey(env,FEED_CACHE_KEY);
  return uniquePicks(cached?.picks);
}

async function handoffLane({env,picks=[],lane='PREMATCH',handoff=pickReviewHandoff.handoffBestPickToPrivateReview,limit=DEFAULT_PREMATCH_LIMIT}={}){
  const selected=uniquePicks(picks).slice(0,limit),results=[];
  for(const pick of selected){
    try{
      const result=await handoff({env,bestPick:pick});
      results.push({lane,pickId:pick?.id||null,fixtureId:pick?.eventId||null,pick,result});
    }catch(error){
      results.push({lane,pickId:pick?.id||null,fixtureId:pick?.eventId||null,pick,result:{ok:false,attempted:true,stage:'private_review_cycle',error:text(error?.message||error),reviewRequested:false}});
    }
  }
  return results;
}

function profileRows(raw){
  if(Array.isArray(raw))return raw;
  if(raw&&typeof raw==='object')return Object.entries(raw).map(([key,value])=>({profileKey:key,...object(value)}));
  return [];
}
function profileName(profile={}){return text(profile.name||profile.nombre||profile.teamName||profile.team||profile.equipo||profile.club);}
function profileMatches(profile={}){
  for(const value of [profile.matches,profile.partidos,profile.played,profile.totalMatches,profile.sampleSize,profile.games]){
    const parsed=finite(value);if(parsed!==null&&parsed>0)return parsed;
  }
  return 0;
}
function findProfile(rows,name){
  const target=normalize(name);if(!target)return null;
  return rows.find(row=>normalize(profileName(row))===target)||rows.find(row=>{const current=normalize(profileName(row));return current.length>=5&&(current.includes(target)||target.includes(current));})||null;
}
async function loadTeamProfiles(env){
  const raw=await readJsonKey(env,'teamProfiles');
  return profileRows(raw);
}
function fixtureSeasons(fixtures=[]){return[...new Set(list(fixtures).map(item=>text(item?.season||item?.data?.season)).filter(Boolean))].sort();}
function replaceMissingProfile(rows,name,profile){
  const target=normalize(name),index=rows.findIndex(row=>normalize(profileName(row))===target);
  if(index<0){rows.push(profile);return;}
  if(profileMatches(rows[index])<=0)rows[index]={...rows[index],...profile};
}
async function profilesForLiveEvent(env,event={},baseProfiles=[],historicalLoader=getMatchHistoricalProfile){
  const merged=profileRows(baseProfiles).map(profile=>({...profile}));
  const currentHome=findProfile(merged,event?.homeTeam),currentAway=findProfile(merged,event?.awayTeam);
  if(profileMatches(currentHome)>0&&profileMatches(currentAway)>0)return merged;
  const homeTeamId=text(event?.homeTeamId),awayTeamId=text(event?.awayTeamId);
  if(!homeTeamId||!awayTeamId)return merged;
  let historical;
  try{historical=await historicalLoader(env,{homeTeamId,awayTeamId,limit:100});}catch{return merged;}
  const minimumSeasons=Math.max(2,Number(historical?.coverage?.baseline?.minimumSeasons||2));
  const homeFixtures=list(historical?.homeFixtures),awayFixtures=list(historical?.awayFixtures);
  const homeSeasons=fixtureSeasons(homeFixtures),awaySeasons=fixtureSeasons(awayFixtures);
  const ready=historical?.available===true&&historical?.coverage?.baseline?.ready===true&&list(historical?.blockers).length===0&&homeFixtures.length>0&&awayFixtures.length>0&&homeSeasons.length>=minimumSeasons&&awaySeasons.length>=minimumSeasons;
  if(!ready)return merged;
  const shared={source:'football-library-v1',minimumSeasons,baselineReady:true,coverage:historical.coverage,headToHeadMatches:list(historical?.headToHead).length};
  replaceMissingProfile(merged,event?.homeTeam,{...shared,name:event?.homeTeam,teamId:homeTeamId,matches:homeFixtures.length,sampleSize:homeFixtures.length,seasons:homeSeasons});
  replaceMissingProfile(merged,event?.awayTeam,{...shared,name:event?.awayTeam,teamId:awayTeamId,matches:awayFixtures.length,sampleSize:awayFixtures.length,seasons:awaySeasons});
  return merged;
}

function liveBookmakers(env={}){
  const configured=text(env.BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS);
  const names=(configured?configured.split(','):DEFAULT_LIVE_CONSENSUS_BOOKMAKERS).map(text).filter(Boolean);
  if(!names.some(name=>normalize(name)==='bet365'))names.unshift('Bet365');
  return [...new Map(names.map(name=>[normalize(name),name])).values()];
}
function oddsApiUrl(env,eventId){
  const url=new URL('https://api.odds-api.io/v3/odds');
  url.searchParams.set('apiKey',text(env.BETPRO_ODDS_API_IO_KEY));
  url.searchParams.set('eventId',text(eventId));
  url.searchParams.set('bookmakers',liveBookmakers(env).join(','));
  return url.toString();
}
function liveConsensusMarketLimit(env={}){
  const parsed=Math.floor(Number(env.BETPRO_LIVE_CONSENSUS_MARKET_LIMIT));
  return Number.isFinite(parsed)?Math.max(1,Math.min(MAX_LIVE_CONSENSUS_MARKET_LIMIT,parsed)):DEFAULT_LIVE_CONSENSUS_MARKET_LIMIT;
}
function liveMarketIdentity(candidate={}){return[liveQuoteNormalizer.candidateMarket(candidate),liveQuoteNormalizer.canonicalSelection(candidate.selection),finite(candidate.line)??'none'].join('|');}
function rankedLiveConsensusCandidates(event={},limit=DEFAULT_LIVE_CONSENSUS_MARKET_LIMIT){
  const source=[event?.radar?.bestVerifiedMarket,...list(event?.radar?.rankedVerifiedMarkets)],seen=new Set(),output=[];
  for(const candidate of source){
    if(!candidate||candidate.bet365Verified!==true||candidate.selectionEligible!==true)continue;
    const key=liveMarketIdentity(candidate);if(!key||seen.has(key))continue;
    seen.add(key);output.push(candidate);if(output.length>=limit)break;
  }
  return output;
}
function exactLiveQuotes(selected={},quotes=[]){
  const market=liveQuoteNormalizer.candidateMarket(selected);
  const selection=liveQuoteNormalizer.canonicalSelection(selected.selection);
  const requestedLine=finite(selected.line);
  const matching=list(quotes).filter(quote=>quote.market===market&&quote.selection===selection&&(requestedLine===null||finite(quote.line)===requestedLine));
  const byBook=new Map();
  for(const quote of matching){
    const key=normalize(quote.bookmaker);if(!key)continue;
    const existing=byBook.get(key);
    if(!existing||Date.parse(quote.timestamp)>Date.parse(existing.timestamp))byBook.set(key,quote);
  }
  return [...byBook.values()].sort((left,right)=>normalize(left.bookmaker)==='bet365'?-1:normalize(right.bookmaker)==='bet365'?1:normalize(left.bookmaker).localeCompare(normalize(right.bookmaker)));
}
function evaluateLiveConsensusCandidate(selected,normalizedQuotes){
  const quotes=exactLiveQuotes(selected,normalizedQuotes);
  const bookmakerCount=new Set(quotes.map(quote=>normalize(quote.bookmaker))).size;
  const bet365=quotes.find(quote=>normalize(quote.bookmaker)==='bet365')||null;
  const blockers=[];
  if(!bet365)blockers.push('BET365_VERIFICATION_REQUIRED');
  if(bookmakerCount<3)blockers.push('THREE_BOOKMAKER_CONSENSUS_REQUIRED');
  return{ok:blockers.length===0,selectedCandidate:selected,quotes,bookmakerCount,bet365,blockers};
}
async function fetchLiveConsensus({env,eventId,selected,selectedCandidates=[],fetchImpl=fetch,nowMs=Date.now()}={}){
  if(!text(env.BETPRO_ODDS_API_IO_KEY)||!text(eventId))return{ok:false,quotes:[],blockers:['LIVE_CONSENSUS_PROVIDER_NOT_CONFIGURED'],candidatesExamined:0};
  try{
    const response=await fetchImpl(oddsApiUrl(env,eventId),{headers:{accept:'application/json'}});
    if(!response?.ok)return{ok:false,quotes:[],blockers:[`LIVE_CONSENSUS_HTTP_${response?.status||'UNKNOWN'}`],candidatesExamined:0};
    const payload=await response.json();
    const normalizedQuotes=liveQuoteNormalizer.normalizeLiveQuotes(payload,nowMs);
    const candidates=list(selectedCandidates).length?list(selectedCandidates):[selected].filter(Boolean);
    let nearest=null;
    for(let index=0;index<candidates.length;index+=1){
      const evaluated=evaluateLiveConsensusCandidate(candidates[index],normalizedQuotes);
      const result={...evaluated,candidatesExamined:index+1,candidatesAvailable:candidates.length};
      if(result.ok)return result;
      const nearestScore=(result.bet365?100:0)+result.bookmakerCount;
      const currentScore=nearest?((nearest.bet365?100:0)+nearest.bookmakerCount):-1;
      if(!nearest||nearestScore>currentScore)nearest=result;
    }
    return nearest||{ok:false,quotes:[],blockers:['LIVE_VERIFIED_MARKET_REQUIRED'],candidatesExamined:0,candidatesAvailable:0};
  }catch(error){return{ok:false,quotes:[],blockers:['LIVE_CONSENSUS_FETCH_FAILED'],error:text(error?.message||error),candidatesExamined:0};}
}

function quoteConsensusTrace(quotes=[]){
  const probabilities=quotes.map(quote=>1/Number(quote.decimalOdd)).filter(Number.isFinite);
  const mean=probabilities.reduce((sum,value)=>sum+value,0)/(probabilities.length||1);
  const variance=probabilities.reduce((sum,value)=>sum+(value-mean)**2,0)/(probabilities.length||1);
  return{model:'live-three-bookmaker-price-depth-v1',validBookmakers:new Set(quotes.map(quote=>normalize(quote.bookmaker))).size,impliedProbabilityMean:round(mean),dispersion:round(Math.sqrt(variance)),freshQuotes:true,bet365Mandatory:true};
}
function availableOdds(quotes=[]){return quotes.map(quote=>({bookmaker:quote.bookmaker,decimalOdd:Number(quote.decimalOdd),quoteTimestamp:quote.timestamp,line:quote.line??null}));}
function liveEventId(scan,event){
  const matches=list(scan?.bet365Verification?.automaticFeed?.diagnostics?.matches);
  const matched=matches.find(item=>String(item?.fixtureId)===String(event?.fixtureId)&&item?.matched===true);
  return text(matched?.eventId);
}
function liveRiskList(){return['La dinámica del partido puede cambiar inmediatamente después de la observación.','La cuota y la línea Bet365 pueden variar antes de completar la revisión humana.'];}

function buildLiveCanonicalPick({event,scan,profiles,consensus}={}){
  const selected=consensus?.selectedCandidate||event?.radar?.bestVerifiedMarket;
  if(!selected)return{ok:false,blockers:['LIVE_VERIFIED_MARKET_REQUIRED'],pick:null};
  if(!consensus?.ok)return{ok:false,blockers:consensus?.blockers||['THREE_BOOKMAKER_CONSENSUS_REQUIRED'],pick:null};
  const homeProfile=findProfile(profiles,event?.homeTeam),awayProfile=findProfile(profiles,event?.awayTeam);
  const homeMatches=profileMatches(homeProfile),awayMatches=profileMatches(awayProfile),blockers=[];
  if(homeMatches<=0)blockers.push('HOME_HISTORICAL_PROFILE_REQUIRED');
  if(awayMatches<=0)blockers.push('AWAY_HISTORICAL_PROFILE_REQUIRED');
  const minute=finite(event?.minute),signalCount=finite(event?.radar?.signalCount);
  if(minute===null||minute<1)blockers.push('LIVE_MINUTE_REQUIRED');
  if(!event?.radar?.values||typeof event.radar.values!=='object')blockers.push('LIVE_STATS_MISSING');
  if(blockers.length)return{ok:false,blockers,pick:null};

  const selection=text(selected.selection),market=text(selected.market),bet365=consensus.bet365;
  const profileSources=[homeProfile?.source||'teamProfiles',awayProfile?.source||'teamProfiles'];
  const historicalSource=[...new Set(profileSources)].sort().join('+');
  const historical={sampleSize:Math.min(homeMatches,awayMatches),homeMatches,awayMatches,source:historicalSource,profiles:{home:homeProfile,away:awayProfile}};
  const sporting={homeForm:{matches:homeMatches,profile:homeProfile},awayForm:{matches:awayMatches,profile:awayProfile},liveMomentum:{dominantSide:event.radar.dominantSide,momentumScore:event.radar.momentumScore,signalCount,signals:event.radar.signals}};
  const marketEvidence={market,selection,bookmakers:consensus.bookmakerCount,availableOdds:availableOdds(consensus.quotes),bet365Reference:{bookmaker:'Bet365',decimalOdd:Number(bet365.decimalOdd),quoteTimestamp:bet365.timestamp},consensusTrace:quoteConsensusTrace(consensus.quotes)};
  const liveStats={minute,sampleSize:signalCount,statistics:[event.radar.values],values:event.radar.values,score:event.scoreline};
  const sportsThesis=`Selección ${selection}: ${text(event.radar.suggestedThesis)||'la presión estadística observable mantiene una señal live defendible'}; el mercado ${market} conserva valor positivo con la línea exacta verificada.`;
  const sourceEvent={eventId:String(event.fixtureId),fixtureId:String(event.fixtureId),competition:event.competition,homeTeam:event.homeTeam,awayTeam:event.awayTeam,status:'LIVE',market,selection,line:selected.line??'',historicalContext:historical,sportingAnalysis:sporting,marketAnalysis:marketEvidence,liveStats,sportingThesis,risks:liveRiskList(),intelligenceEvidence:{source:'api-football+odds-api-io',fetchedAt:scan.generatedAt}};
  const dossier=matchDossier.buildMatchDossier(sourceEvent);
  if(!dossier?.committee?.approved)return{ok:false,blockers:[...new Set(['COMMITTEE_REJECTED',...list(dossier?.committee?.missingEvidence).map(item=>`MISSING_${text(item).toUpperCase()}_EVIDENCE`),...list(dossier?.committee?.vetoes).map(item=>`COMMITTEE_VETO_${text(item).toUpperCase()}`)])],pick:null,dossier};
  const observedAt=bet365.timestamp||scan.generatedAt||new Date().toISOString();
  const quotes=availableOdds(consensus.quotes),best=quotes.reduce((current,item)=>!current||item.decimalOdd>current.decimalOdd?item:current,null);
  const pick={
    id:`LIVE-${event.fixtureId}-${market}-${selection}-${selected.line??'none'}`.replace(/[^A-Za-z0-9_-]+/g,'-'),eventId:String(event.fixtureId),competition:event.competition,
    fixture:{home:event.homeTeam,away:event.awayTeam,kickoff:null,status:'LIVE',live:true,minute,scoreline:event.scoreline},
    market:{name:market,selection,line:selected.line??null},
    odds:{price:Number(bet365.decimalOdd),referenceBookmaker:'Bet365',referenceBookmakerOdd:Number(bet365.decimalOdd),referenceBookmakerOddTimestamp:observedAt,referenceBookmakerVerified:true,bestAvailableOdd:best?.decimalOdd??null,bestAvailableBookmaker:best?.bookmaker??null},
    intelligence:{modelProbability:selected.modelProbability,probability:selected.modelProbability,edge:selected.edge,expectedValue:selected.expectedValue,fairOdds:selected.modelProbability>0?1/selected.modelProbability:null,confidencePct:selected.confidence??event.radar.momentumScore,riskPct:Math.max(0,100-Number(selected.opportunityScore||0)),dataQualityPct:Math.min(100,60+consensus.bookmakerCount*8+Math.min(16,signalCount*2))},
    availableOdds:quotes,consensusTrace:marketEvidence.consensusTrace,marketSelectionReason:`Primera línea del ranking de valor que conserva Bet365 y consenso fresco de tres casas tras examinar ${Number(consensus.candidatesExamined||1)} alternativa(s) exacta(s).`,
    explanation:{grounded:{summary:sportsThesis,risks:liveRiskList(),strengths:[`Señal live respaldada por ${signalCount} indicadores estadísticos.`,`Consenso fresco de ${consensus.bookmakerCount} operadores con Bet365 obligatoria.`]}},
    committee:dossier.committee,dossier,source:{opportunity:sourceEvent,matchDossier:dossier},generatedAt:observedAt
  };
  return{ok:true,blockers:[],pick,dossier};
}

async function liveLane({env,runLiveScan=runVerifiedLiveRadarScan,fetchConsensus=fetchLiveConsensus,handoff=pickReviewHandoff.handoffBestPickToPrivateReview,fetchImpl=fetch}={}){
  if(!enabled(env.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED))return{enabled:false,attempted:false,scan:null,results:[],blocked:[]};
  const limit=bounded(env.BETPRO_LIVE_PRIVATE_REVIEW_LIMIT,DEFAULT_LIVE_LIMIT);
  let scan;
  try{scan=await runLiveScan(env,{limit,fetchImpl});}catch(error){return{enabled:true,attempted:true,scan:null,results:[],blocked:[{blockers:['LIVE_SCAN_FAILED'],error:text(error?.message||error)}]};}
  if(!scan?.ok)return{enabled:true,attempted:true,scan,results:[],blocked:[{blockers:[scan?.error||'LIVE_SCAN_FAILED']}]};
  const profiles=await loadTeamProfiles(env),results=[],blocked=[];
  const marketLimit=liveConsensusMarketLimit(env);
  for(const event of list(scan.verifiedCandidates).slice(0,limit)){
    const oddsEventId=liveEventId(scan,event);
    const selectedCandidates=rankedLiveConsensusCandidates(event,marketLimit);
    const consensus=await fetchConsensus({env,eventId:oddsEventId,selected:selectedCandidates[0]||event?.radar?.bestVerifiedMarket,selectedCandidates,fetchImpl});
    const eventProfiles=await profilesForLiveEvent(env,event,profiles);
    const built=buildLiveCanonicalPick({event,scan,profiles:eventProfiles,consensus});
    if(!built.ok){blocked.push({fixtureId:event?.fixtureId||null,blockers:built.blockers,error:consensus?.error||null,candidatesExamined:Number(consensus?.candidatesExamined||0)});continue;}
    const [entry]=await handoffLane({env,picks:[built.pick],lane:'LIVE',handoff,limit:1});results.push(entry);
  }
  return{enabled:true,attempted:true,scan:{ok:scan.ok,liveFixturesReceived:scan.liveFixturesReceived,eventsAnalyzed:scan.eventsAnalyzed,verifiedCandidates:list(scan.verifiedCandidates).length,picksReady:scan.picksReady,providerErrors:scan.providerErrors},results,blocked};
}

async function internalJson(response){try{return await response.json();}catch{return null;}}
async function createCombinationDefault(env,recordIds){
  const request=new Request('https://internal.betpro/api/admin/picks/combinations',{method:'POST',headers:{'content-type':'application/json','x-admin-token':text(env.BETPRO_ADMIN_TOKEN)},body:JSON.stringify({recordIds})});
  const response=await handleCombinationPickAdmin(request,env);return{status:response.status,body:await internalJson(response)};
}
async function requestCombinationDefault(env,combinationId){
  const request=new Request('https://internal.betpro/api/admin/picks/combinations/review',{method:'POST',headers:{'content-type':'application/json','x-admin-token':text(env.BETPRO_ADMIN_TOKEN)},body:JSON.stringify({action:'request',combinationId})});
  const response=await handleCombinationReviewAdmin(request,env);return{status:response.status,body:await internalJson(response)};
}
function combinationCandidates(entries=[]){
  const selected=[],fixtures=new Set();
  for(const entry of entries){
    const result=entry?.result,fixtureId=text(entry?.fixtureId);
    if(result?.ok!==true||result?.reviewRequested!==true||!text(result?.recordId)||!fixtureId||fixtures.has(fixtureId))continue;
    fixtures.add(fixtureId);selected.push(result.recordId);if(selected.length===2)break;
  }
  return selected;
}
async function combinationLane({env,entries=[],createCombination=createCombinationDefault,requestCombination=requestCombinationDefault}={}){
  if(!enabled(env.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED))return{enabled:false,attempted:false,recordIds:[],created:null,review:null};
  const recordIds=combinationCandidates(entries);
  if(recordIds.length!==2)return{enabled:true,attempted:false,recordIds,created:null,review:null,blockers:['TWO_ELIGIBLE_DISTINCT_PICKS_REQUIRED']};
  const created=await createCombination(env,recordIds);
  if(!created?.body?.ok)return{enabled:true,attempted:true,recordIds,created,review:null,blockers:[created?.body?.error||'COMBINATION_CREATE_FAILED']};
  const combinationId=created.body?.combination?.combinationId;
  const review=await requestCombination(env,combinationId);
  return{enabled:true,attempted:true,recordIds,created,review,ok:review?.body?.ok===true,blockers:review?.body?.ok===true?[]:[review?.body?.error||'COMBINATION_REVIEW_REQUEST_FAILED']};
}

function primaryReview(entries=[]){
  return entries.map(entry=>entry?.result).find(result=>result?.reviewRequested===true&&result?.messageId!==null&&result?.messageId!==undefined&&result?.chatId!==null&&result?.chatId!==undefined)
    ||entries.map(entry=>entry?.result).find(result=>result?.reviewRequested===true)
    ||entries.map(entry=>entry?.result).find(Boolean)
    ||{ok:true,attempted:false,skipped:'no_eligible_pick',reviewRequested:false};
}

export async function runGovernedPickReviewCycle({env={},schedulerResult={},dependencies={}}={}){
  if(schedulerResult?.skipped===true)return{ok:true,skipped:true,reason:schedulerResult.reason,prematch:[],live:{attempted:false,results:[]},combination:{attempted:false},primaryReview:{ok:true,attempted:false,skipped:schedulerResult.reason,reviewRequested:false}};
  const handoff=dependencies.handoff||pickReviewHandoff.handoffBestPickToPrivateReview;
  const prematchLimit=bounded(env.BETPRO_PREMATCH_PRIVATE_REVIEW_LIMIT,DEFAULT_PREMATCH_LIMIT);
  const prematch=await handoffLane({env,picks:await pipelinePicks(env,schedulerResult),lane:'PREMATCH',handoff,limit:prematchLimit});
  const live=await liveLane({env,runLiveScan:dependencies.runLiveScan||runVerifiedLiveRadarScan,fetchConsensus:dependencies.fetchConsensus||fetchLiveConsensus,handoff,fetchImpl:dependencies.fetchImpl||fetch});
  const allEntries=[...prematch,...live.results];
  const combination=await combinationLane({env,entries:allEntries,createCombination:dependencies.createCombination||createCombinationDefault,requestCombination:dependencies.requestCombination||requestCombinationDefault});
  const primary=primaryReview(allEntries);
  const failures=allEntries.filter(entry=>entry?.result?.ok===false).length+list(live.blocked).length+(combination?.blockers?.length||0);
  return{ok:failures===0,skipped:false,prematch,live,combination,primaryReview:primary,metrics:{prematchCandidates:prematch.length,prematchReviewsRequested:prematch.filter(entry=>entry?.result?.reviewRequested).length,liveReviewsRequested:live.results.filter(entry=>entry?.result?.reviewRequested).length,liveBlocked:list(live.blocked).length,combinationReviewRequested:combination?.review?.body?.ok===true,failures}};
}

export {FEED_CACHE_KEY,uniquePicks,pipelinePicks,handoffLane,profileRows,profileMatches,findProfile,fixtureSeasons,profilesForLiveEvent,liveBookmakers,liveConsensusMarketLimit,rankedLiveConsensusCandidates,exactLiveQuotes,evaluateLiveConsensusCandidate,fetchLiveConsensus,buildLiveCanonicalPick,liveLane,combinationCandidates,combinationLane,primaryReview};
export default {runGovernedPickReviewCycle};
