import {buildRapidSportsThresholdOpportunities,loadPrematch} from './rapid-sports-threshold-opportunities.js';
import {buildDerivedRapidSportsReport} from './rapid-sports-derived-market-evidence.js';
import {verifyRapidSportsCandidates} from '../operations/rapid-sports-exact-quote-gate.js';

const text=v=>String(v??'').trim();
const lower=v=>text(v).toLowerCase();
const num=v=>{if(v===null||v===undefined||v==='')return null;const n=Number(v);return Number.isFinite(n)?n:null;};
const TT_DERIVED_SCOPES=new Set(['COMPETITION_DERIVATIVE','COMPETITION_PARTICIPANTS_DERIVATIVE','COMPETITION_H2H_DERIVATIVE','TT_FAMILY_PARTICIPANTS_DERIVATIVE']);
const TT_TOTAL_KINDS=new Set(['TOTAL_POINTS','TOTAL_SETS']);
const TT_HANDICAP_KINDS=new Set(['SET_HANDICAP']);
function isMoneyline(m={}){return /(^ml$|moneyline|match|winner|match winner|to win)/i.test(text(m.marketName));}
function participantAliases(p={}){return new Set([p?.display,p?.name,p?.nickname].map(lower).filter(Boolean));}
function strictTableTennisSelection(event={},market={}){const raw=lower(market.selection),homeAliases=participantAliases(event.home),awayAliases=participantAliases(event.away);if(raw==='home'||raw==='1'||raw==='player 1')return'HOME';if(raw==='away'||raw==='2'||raw==='player 2')return'AWAY';if(homeAliases.has(raw))return'HOME';if(awayAliases.has(raw))return'AWAY';return null;}
function eligibleBaseCandidate(row={}){
  if(lower(row.sport)!=='table_tennis')return true;
  const scope=text(row?.evidence?.scope),kind=text(row?.marketKind||row?.evidence?.marketKind).toUpperCase(),selection=lower(row.selection);
  if(!TT_DERIVED_SCOPES.has(scope))return false;
  if(TT_TOTAL_KINDS.has(kind))return selection==='over'||selection==='under'||selection.startsWith('over ')||selection.startsWith('under ');
  if(TT_HANDICAP_KINDS.has(kind))return Boolean(strictTableTennisSelection(row,row));
  return false;
}
function candidateIdentity(row={}){return [lower(row.sport),text(row.eventId),lower(row.marketName),lower(row.selection),row.line??'',text(row.phase||'PREMATCH').toUpperCase()].join('|');}
function mergeOpportunityCandidates(derived=[],legacy=[]){
  const out=[],seen=new Set();
  for(const row of [...derived,...legacy]){if(!row||isMoneyline(row))continue;if(lower(row.sport)==='table_tennis'&&!eligibleBaseCandidate(row))continue;const key=candidateIdentity(row);if(seen.has(key))continue;seen.add(key);out.push(row);}
  return out.sort((a,b)=>(num(b.fairProbabilityConservative)??0)-(num(a.fairProbabilityConservative)??0)||(num(b?.evidence?.samples)??0)-(num(a?.evidence?.samples)??0)||(num(b.ev)??-99)-(num(a.ev)??-99));
}
function exactBlockerCounts(failed=[]){const out={};for(const row of failed||[])for(const blocker of row?.exactBet365?.blockers||[])out[blocker]=(out[blocker]||0)+1;return out;}
function validationPasses(validation={}){const h=validation?.holdout||{};return Boolean(validation?.modelReady&&(h.samples||0)>=30&&num(h.brier)!==null&&h.brier<0.25&&num(h.logLoss)!==null&&h.logLoss<0.693147&&num(h.accuracy)!==null&&h.accuracy>=0.55);}
function eloModelPasses(elo={}){return Array.isArray(elo?.readyCompetitions)?elo.readyCompetitions.length>0:validationPasses(elo?.validation);}
function evaluateEloMarket(event,market,rating,options={}){
  if(!isMoneyline(market))return null;const side=strictTableTennisSelection(event,market);if(!side)return null;
  const odds=num(market.odds);const nowMs=Number(options.nowMs??Date.now()),minOdds=Number(options.minOdds??1.4),maxAgeSeconds=Number(options.maxAgeSeconds??900);if(odds===null)return null;
  const capturedAt=market.capturedAt||event.capturedAt,ts=Date.parse(capturedAt||''),ageSeconds=Number.isFinite(ts)?Math.max(0,(nowMs-ts)/1000):Infinity;const modelP=side==='HOME'?num(rating.homeProbability):num(rating.awayProbability);if(modelP===null)return null;
  const shrunkTowardEven=0.5+(modelP-0.5)*0.75,fair=Math.min(modelP,shrunkTowardEven),implied=1/odds,edge=fair-implied,ev=fair*odds-1,competitionValidation=rating?.competitionValidation||null,reasons=[];
  if(!validationPasses(competitionValidation))reasons.push('ELO_COMPETITION_VALIDATION_NOT_READY');
  if(!rating?.playersReady)reasons.push('PLAYERS_INSUFFICIENT_MATCHES');
  if(fair>modelP+1e-12)reasons.push('CONSERVATIVE_PROBABILITY_INFLATION_GUARD');
  if(odds<minOdds)reasons.push('ODDS_BELOW_MIN');if(ageSeconds>maxAgeSeconds)reasons.push('QUOTE_STALE');if(fair<=0.5)reasons.push('MODEL_PROBABILITY_NOT_ABOVE_50');if(edge<=0)reasons.push('NON_POSITIVE_EDGE');if(ev<=0)reasons.push('NON_POSITIVE_EV');
  reasons.push('MATCH_WINNER_ANALYSIS_ONLY_POLICY');
  return{eventId:event.eventId,sport:event.sport,format:event.format,competition:event.competition,startsAt:event.startsAt,home:event.home,away:event.away,marketName:market.marketName,selection:market.selection,line:market.line,odds,capturedAt,ageSeconds,sourceModel:'TABLE_TENNIS_ELO_V2_COMPETITION_VALIDATED',modelProbability:modelP,fairProbabilityConservative:fair,conservativeProbabilityRule:'MIN_MODEL_AND_SHRUNK_TOWARD_EVEN',marketImpliedProbability:implied,edge,ev,evidence:{homeRating:rating.homeRating,awayRating:rating.awayRating,homeMatches:rating.homeMatches,awayMatches:rating.awayMatches,playersReady:rating.playersReady,competition:rating.competition,competitionValidation,selectionResolution:'STRICT_EXACT_ALIAS'},gatePass:false,reasons,status:'ANALYSIS_ONLY'};
}
function eloValueRows(report={},events=[],options={}){const elo=report?.tableTennisElo,rated=new Map((elo?.rated||[]).map(r=>[text(r.eventId),r])),rows=[];for(const event of events){const rating=rated.get(text(event.eventId));if(!rating)continue;for(const market of event.markets||[]){const row=evaluateEloMarket(event,market,rating,options);if(row)rows.push(row);}}return rows.sort((a,b)=>b.edge-a.edge||b.ev-a.ev);}
function eloCandidates(report={},events=[],options={}){return eloValueRows(report,events,options).filter(r=>r.gatePass);}
async function buildRapidSportsOpportunities(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now());
  const [base,derived]=await Promise.all([
    buildRapidSportsThresholdOpportunities(env,{...options,nowMs}),
    buildDerivedRapidSportsReport(env,{...options,nowMs})
  ]);
  const tableEvents=await loadPrematch(env,'table-tennis',options.maxPrematch,nowMs);
  const watch=eloValueRows(base,tableEvents,{...options,nowMs});
  const derivedPrematch=(derived?.candidates||[]).filter(r=>text(r.phase||'PREMATCH').toUpperCase()==='PREMATCH');
  const legacyEligible=(base.candidates||[]).filter(eligibleBaseCandidate);
  const merged=mergeOpportunityCandidates(derivedPrematch,legacyEligible).slice(0,25);
  const exact=await verifyRapidSportsCandidates(env,merged,{nowMs,maxAgeMs:Number(options.maxAgeSeconds??900)*1000});
  const blockerCounts=exactBlockerCounts(exact.failed);
  const eloReady=eloModelPasses(base?.tableTennisElo),competitionBlocked=watch.filter(r=>r.reasons?.includes('ELO_COMPETITION_VALIDATION_NOT_READY')).length;
  const dc=derived?.counts||{},bc=base?.counts||{};
  return {...base,derivedReport:{schemaVersion:derived?.schemaVersion,generatedAt:derived?.generatedAt,counts:dc},schemaVersion:14,counts:{...bc,prematchEsports:Math.max(Number(bc.prematchEsports||0),Number(dc.prematchEsports||0)),prematchTableTennis:Math.max(Number(bc.prematchTableTennis||0),Number(dc.prematchTableTennis||0)),settledEsports:Math.max(Number(bc.settledEsports||0),Number(dc.settledEsports||0)),settledTableTennis:Math.max(Number(bc.settledTableTennis||0),Number(dc.settledTableTennis||0)),evidenceGroupsEvaluated:Number(bc.evidenceGroupsEvaluated||0)+Number(dc.derivedMarketsSeen||0),evidenceGroupsReady:Number(bc.evidenceGroupsReady||0)+Number(dc.statisticallyReady||0),pAbove50:Number(bc.pAbove50||0)+derivedPrematch.filter(r=>num(r.fairProbabilityConservative)>0.5).length,oddsAbove140:Number(bc.oddsAbove140||0)+derivedPrematch.filter(r=>num(r.odds)>=1.4).length,positiveEV:Number(bc.positiveEV||0)+derivedPrematch.filter(r=>num(r.ev)>0).length,baseCandidatesRaw:(base.candidates||[]).length,baseCandidatesEligible:legacyEligible.length,derivedCandidatesInput:derivedPrematch.length,mergedCandidatesForExact:merged.length,eloModelReady:eloReady,eloReadyCompetitions:(base?.tableTennisElo?.readyCompetitions||[]).length,eloWatchRows:watch.length,eloCompetitionValidationBlocked:competitionBlocked,eloCandidates:0,candidates:merged.length,exactBet365Verified:exact.passed.length,exactBet365Blocked:exact.failed.length},exactBet365BlockerCounts:blockerCounts,eloValueWatchlist:watch.slice(0,20),eloCandidates:[],candidates:merged,exactBet365VerifiedCandidates:exact.passed.slice(0,25),exactBet365BlockedCandidates:exact.failed.slice(0,25),modelReady:Boolean(base.modelReady||derivedPrematch.length||eloReady),pickGenerationEnabled:false,policy:{priority:'CONFIDENCE_FIRST',minimumOdds:Number(options.minOdds??1.4),minimumProbabilityExclusive:0.5,positiveEdgeRequired:true,positiveEvRequired:true,matchWinnerDelivery:'ANALYSIS_ONLY',derivedPrematchExactGate:'REQUIRED_BEFORE_COMMITTEE',tableTennisDerivedAdmission:'VALIDATED_DERIVED_SCOPES_ONLY_TOTALS_OVER_UNDER_HANDICAPS_EXACT_PARTICIPANT'},blockers:exact.passed.length?['COMMITTEE_AND_HUMAN_REVIEW_GATES_REMAIN']:(merged.length?['NO_CANDIDATE_PASSES_EXACT_BET365_GATE',...Object.keys(blockerCounts)]:(derivedPrematch.length?['DERIVED_CANDIDATES_FILTERED_BEFORE_EXACT_GATE']:(watch.length&&competitionBlocked===watch.length?['NO_TABLE_TENNIS_COMPETITION_HAS_VALIDATED_ELO_HOLDOUT']:(eloReady?['NO_CURRENT_DERIVED_VALUE_ROW_PASSES_CONFIDENCE_PRICE_AND_EVIDENCE_GATES']:base.blockers)))};
}
export{TT_DERIVED_SCOPES,TT_TOTAL_KINDS,TT_HANDICAP_KINDS,strictTableTennisSelection,eligibleBaseCandidate,candidateIdentity,mergeOpportunityCandidates,exactBlockerCounts,validationPasses,eloModelPasses,evaluateEloMarket,eloValueRows,eloCandidates,buildRapidSportsOpportunities};
export default{buildRapidSportsOpportunities};
