import {buildRapidSportsThresholdOpportunities,loadPrematch} from './rapid-sports-threshold-opportunities.js';
import {verifyRapidSportsCandidates} from '../operations/rapid-sports-exact-quote-gate.js';

const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
function isMoneyline(m={}){return /(^ml$|moneyline|match|winner|match winner|to win)/i.test(text(m.marketName));}
function participantAliases(p={}){return new Set([p?.display,p?.name,p?.nickname].map(lower).filter(Boolean));}
function strictTableTennisSelection(event={},market={}){const raw=lower(market.selection),homeAliases=participantAliases(event.home),awayAliases=participantAliases(event.away);if(raw==='home'||raw==='1'||raw==='player 1')return'HOME';if(raw==='away'||raw==='2'||raw==='player 2')return'AWAY';if(homeAliases.has(raw))return'HOME';if(awayAliases.has(raw))return'AWAY';return null;}
function eligibleBaseCandidate(row={}){if(lower(row.sport)!=='table_tennis')return true;const scope=text(row?.evidence?.scope);if(scope!=='COMPETITION_PLAYER'&&scope!=='COMPETITION_H2H')return false;return Boolean(strictTableTennisSelection(row,row));}
function validationPasses(validation={}){const h=validation?.holdout||{};return Boolean(validation?.modelReady&&(h.samples||0)>=30&&num(h.brier)!==null&&h.brier<0.25&&num(h.logLoss)!==null&&h.logLoss<0.693147&&num(h.accuracy)!==null&&h.accuracy>=0.55);}
function eloModelPasses(elo={}){return Array.isArray(elo?.readyCompetitions)?elo.readyCompetitions.length>0:validationPasses(elo?.validation);}
function evaluateEloMarket(event,market,rating,options={}){
  if(!isMoneyline(market))return null;const side=strictTableTennisSelection(event,market);if(!side)return null;
  const odds=num(market.odds);const nowMs=Number(options.nowMs??Date.now()),minOdds=Number(options.minOdds)||1.4,minEdge=Number(options.minEdge)||0.015,minEv=Number(options.minEv)||0.02,maxAgeSeconds=Number(options.maxAgeSeconds)||900;if(odds===null)return null;
  const capturedAt=market.capturedAt||event.capturedAt,ts=Date.parse(capturedAt||''),ageSeconds=Number.isFinite(ts)?Math.max(0,(nowMs-ts)/1000):Infinity;const modelP=side==='HOME'?num(rating.homeProbability):num(rating.awayProbability);if(modelP===null)return null;
  const shrunkTowardEven=0.5+(modelP-0.5)*0.75,fair=Math.min(modelP,shrunkTowardEven),implied=1/odds,edge=fair-implied,ev=fair*odds-1,competitionValidation=rating?.competitionValidation||null,reasons=[];
  if(!validationPasses(competitionValidation))reasons.push('ELO_COMPETITION_VALIDATION_NOT_READY');
  if(!rating?.playersReady)reasons.push('PLAYERS_INSUFFICIENT_MATCHES');
  if(fair>modelP+1e-12)reasons.push('CONSERVATIVE_PROBABILITY_INFLATION_GUARD');
  if(odds<minOdds)reasons.push('ODDS_BELOW_MIN');if(ageSeconds>maxAgeSeconds)reasons.push('QUOTE_STALE');if(edge<minEdge)reasons.push('EDGE_BELOW_MIN');if(ev<minEv)reasons.push('EV_BELOW_MIN');
  return{eventId:event.eventId,sport:event.sport,format:event.format,competition:event.competition,startsAt:event.startsAt,home:event.home,away:event.away,marketName:market.marketName,selection:market.selection,line:market.line,odds,capturedAt,ageSeconds,sourceModel:'TABLE_TENNIS_ELO_V2_COMPETITION_VALIDATED',modelProbability:modelP,fairProbabilityConservative:fair,conservativeProbabilityRule:'MIN_MODEL_AND_SHRUNK_TOWARD_EVEN',marketImpliedProbability:implied,edge,ev,evidence:{homeRating:rating.homeRating,awayRating:rating.awayRating,homeMatches:rating.homeMatches,awayMatches:rating.awayMatches,playersReady:rating.playersReady,competition:rating.competition,competitionValidation,selectionResolution:'STRICT_EXACT_ALIAS'},gatePass:reasons.length===0,reasons,status:reasons.length?'WATCH_ONLY':'CANDIDATE_REQUIRES_EXACT_BET365_REVIEW'};
}
function eloValueRows(report={},events=[],options={}){const elo=report?.tableTennisElo,rated=new Map((elo?.rated||[]).map(r=>[text(r.eventId),r])),rows=[];for(const event of events){const rating=rated.get(text(event.eventId));if(!rating)continue;for(const market of event.markets||[]){const row=evaluateEloMarket(event,market,rating,options);if(row)rows.push(row);}}return rows.sort((a,b)=>b.edge-a.edge||b.ev-a.ev);}
function eloCandidates(report={},events=[],options={}){return eloValueRows(report,events,options).filter(r=>r.gatePass);}
async function buildRapidSportsOpportunities(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now());
  const base=await buildRapidSportsThresholdOpportunities(env,{...options,nowMs});
  const tableEvents=await loadPrematch(env,'table-tennis',options.maxPrematch,nowMs);
  const watch=eloValueRows(base,tableEvents,{...options,nowMs});
  const elo=watch.filter(r=>r.gatePass);
  const baseEligible=(base.candidates||[]).filter(eligibleBaseCandidate);
  const merged=[...baseEligible,...elo].sort((a,b)=>b.ev-a.ev||b.edge-a.edge).slice(0,25);
  const exact=await verifyRapidSportsCandidates(env,merged,{nowMs,maxAgeMs:(Number(options.maxAgeSeconds)||900)*1000});
  const eloReady=eloModelPasses(base?.tableTennisElo),competitionBlocked=watch.filter(r=>r.reasons?.includes('ELO_COMPETITION_VALIDATION_NOT_READY')).length;
  return {...base,schemaVersion:11,counts:{...(base.counts||{}),baseCandidatesRaw:(base.candidates||[]).length,baseCandidatesEligible:baseEligible.length,eloModelReady:eloReady,eloReadyCompetitions:(base?.tableTennisElo?.readyCompetitions||[]).length,eloWatchRows:watch.length,eloCompetitionValidationBlocked:competitionBlocked,eloCandidates:elo.length,candidates:merged.length,exactBet365Verified:exact.passed.length,exactBet365Blocked:exact.failed.length},eloValueWatchlist:watch.slice(0,20),eloCandidates:elo.slice(0,25),candidates:merged,exactBet365VerifiedCandidates:exact.passed.slice(0,25),exactBet365BlockedCandidates:exact.failed.slice(0,25),modelReady:Boolean(base.modelReady||eloReady),pickGenerationEnabled:false,blockers:exact.passed.length?['COMMITTEE_AND_HUMAN_REVIEW_GATES_REMAIN']:(merged.length?['NO_CANDIDATE_PASSES_EXACT_BET365_GATE']:(watch.length&&competitionBlocked===watch.length?['NO_TABLE_TENNIS_COMPETITION_HAS_VALIDATED_ELO_HOLDOUT']:(eloReady?['NO_CURRENT_ELO_VALUE_ROW_PASSES_ODDS_FRESHNESS_EDGE_EV_GATES']:base.blockers)))};
}
export{strictTableTennisSelection,eligibleBaseCandidate,validationPasses,eloModelPasses,evaluateEloMarket,eloValueRows,eloCandidates,buildRapidSportsOpportunities};
export default{buildRapidSportsOpportunities};