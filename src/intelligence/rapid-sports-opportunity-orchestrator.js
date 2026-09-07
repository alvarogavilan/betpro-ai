import {buildRapidSportsThresholdOpportunities,loadPrematch,resolveTableTennisSelection} from './rapid-sports-threshold-opportunities.js';

const text=v=>String(v??'').trim();
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null;};
function isMoneyline(m={}){return /(^ml$|moneyline|match|winner|match winner|to win)/i.test(text(m.marketName));}
function eloCandidates(report={},events=[],options={}){
  const elo=report?.tableTennisElo;
  if(!elo?.modelReady)return[];
  const holdout=elo?.validation?.holdout||{};
  if((holdout.samples||0)<30||num(holdout.brier)===null||holdout.brier>=0.25||num(holdout.logLoss)===null||holdout.logLoss>=0.693147||num(holdout.accuracy)===null||holdout.accuracy<0.55)return[];
  const nowMs=Number(options.nowMs??Date.now()),minOdds=Number(options.minOdds)||1.4,minEdge=Number(options.minEdge)||0.015,minEv=Number(options.minEv)||0.02,maxAgeSeconds=Number(options.maxAgeSeconds)||900;
  const rated=new Map((elo.rated||[]).map(r=>[text(r.eventId),r])),out=[];
  for(const event of events){const rating=rated.get(text(event.eventId));if(!rating?.playersReady)continue;for(const market of event.markets||[]){if(!isMoneyline(market))continue;const side=resolveTableTennisSelection(event,market);if(!side)continue;const odds=num(market.odds);if(odds===null||odds<minOdds)continue;const capturedAt=market.capturedAt||event.capturedAt,ts=Date.parse(capturedAt||''),ageSeconds=Number.isFinite(ts)?Math.max(0,(nowMs-ts)/1000):Infinity;if(ageSeconds>maxAgeSeconds)continue;const modelP=side==='HOME'?num(rating.homeProbability):num(rating.awayProbability);if(modelP===null)continue;const fair=0.5+(modelP-0.5)*0.75,implied=1/odds,edge=fair-implied,ev=fair*odds-1;if(edge<minEdge||ev<minEv)continue;out.push({eventId:event.eventId,sport:event.sport,format:event.format,competition:event.competition,startsAt:event.startsAt,home:event.home,away:event.away,marketName:market.marketName,selection:market.selection,line:market.line,odds,capturedAt,ageSeconds,sourceModel:'TABLE_TENNIS_ELO_V1',modelProbability:modelP,fairProbabilityConservative:fair,marketImpliedProbability:implied,edge,ev,evidence:{validation:elo.validation,homeRating:rating.homeRating,awayRating:rating.awayRating,homeMatches:rating.homeMatches,awayMatches:rating.awayMatches,playersReady:rating.playersReady},status:'CANDIDATE_REQUIRES_EXACT_BET365_REVIEW'});}}
  return out.sort((a,b)=>b.ev-a.ev||b.edge-a.edge);
}
async function buildRapidSportsOpportunities(env={},options={}){
  const nowMs=Number(options.nowMs??Date.now());
  const base=await buildRapidSportsThresholdOpportunities(env,{...options,nowMs});
  const tableEvents=await loadPrematch(env,'table-tennis',options.maxPrematch,nowMs);
  const elo=eloCandidates(base,tableEvents,{...options,nowMs});
  const merged=[...(base.candidates||[]),...elo].sort((a,b)=>b.ev-a.ev||b.edge-a.edge).slice(0,25);
  return {...base,schemaVersion:6,counts:{...(base.counts||{}),eloCandidates:elo.length,candidates:merged.length},eloCandidates:elo.slice(0,25),candidates:merged,modelReady:Boolean(base.modelReady||elo.length),pickGenerationEnabled:false,blockers:merged.length?['EXACT_BET365_REVIEW_REQUIRED']:base.blockers};
}
export{eloCandidates,buildRapidSportsOpportunities};
export default{buildRapidSportsOpportunities};
