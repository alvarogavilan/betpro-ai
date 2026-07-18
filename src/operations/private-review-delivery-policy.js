function text(value){ return String(value??'').trim(); }
function canonical(value){ return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9.-]+/g,'-').replace(/^-+|-+$/g,''); }
function decimal(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed.toFixed(3):'unknown'; }
function finite(value){ return Number.isFinite(Number(value)); }
function array(value){ return Array.isArray(value)?value:[]; }

function comparedAlternatives(publication={}){
  const values=publication.discardedMarkets||publication.marketIntelligence?.discardedMarkets||publication.marketIntelligence?.discardedCandidates;
  return array(values).filter(Boolean);
}

function sportingEvidence(publication={}){
  const value=publication.evidence?.statistical||publication.evidence?.sporting||{};
  if(!value||typeof value!=='object')return false;
  const concreteKeys=['shots','shotsOnTarget','corners','possession','xg','expectedGoals','goals','dangerousAttacks','recentForm','homeAdvantage','awayForm','homeForm'];
  return concreteKeys.some(key=>value[key]!==undefined&&value[key]!==null&&text(value[key])!=='');
}

export function evaluatePrivateReviewQuality(record={},publication={}){
  const blockers=[];
  const market=canonical(publication.market||record.market);
  const thesis=text(publication.sportsThesis||record.sportsThesis);
  const alternatives=comparedAlternatives(publication);
  const modelProbability=publication.modelProbability??publication.probability??publication.evidence?.market?.modelProbability;
  const edge=publication.edge??publication.marketIntelligence?.selectedEdge??publication.evidence?.market?.edge;

  if(thesis.length<160)blockers.push('SPORTS_THESIS_TOO_GENERIC');
  if(/se evalua con \d+ partidos recientes reales|consenso observable de mercado|cuota bet365 verificada para esta seleccion exacta/i.test(thesis))blockers.push('TEMPLATE_SPORTS_THESIS_REJECTED');
  if(!sportingEvidence(publication))blockers.push('CONCRETE_SPORTING_EVIDENCE_REQUIRED');
  if(!finite(modelProbability))blockers.push('MODEL_PROBABILITY_REQUIRED');
  if(!finite(edge)||Number(edge)<=0)blockers.push('POSITIVE_EDGE_REQUIRED');
  if(alternatives.length===0)blockers.push('COMPARED_ALTERNATIVES_REQUIRED');
  if((market==='match-winner'||market==='h2h'||market==='1x2'||market.includes('resultado-final'))&&alternatives.length<2)blockers.push('ONE_X_TWO_FULL_COMPARISON_REQUIRED');

  return {ok:blockers.length===0,blockers,alternativesCompared:alternatives.length};
}

export function privateReviewFingerprint(record={},publication={}){
  const event=publication.eventId||publication.fixtureId||record.fixtureId||record.eventId||[publication.homeTeam,publication.awayTeam,publication.kickoff].filter(Boolean).join('|');
  return [
    canonical(event),
    canonical(publication.market||record.market),
    canonical(publication.selection||record.selection),
    canonical(publication.line??record.line??'none'),
    decimal(publication.odds??record.odds),
    publication.live===true?'live':'prematch'
  ].join(':');
}

export function privateReviewNotificationKey(record={},publication={}){
  return `betpro:telegram:review-notified:${privateReviewFingerprint(record,publication)}`;
}

export async function reservePrivateReviewNotification(env,record,publication,options={}){
  const quality=evaluatePrivateReviewQuality(record,publication);
  if(!quality.ok)return {ok:false,error:'PRIVATE_REVIEW_QUALITY_GATE_FAILED',blockers:quality.blockers,quality};
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return {ok:false,error:'LIVE_KV_REQUIRED'};
  const key=privateReviewNotificationKey(record,publication);
  const existing=await env.LIVE_KV.get(key);
  if(existing)return {ok:true,duplicate:true,key,fingerprint:privateReviewFingerprint(record,publication)};
  const ttlSeconds=Math.max(900,Math.min(604800,Number(options.ttlSeconds)||86400));
  await env.LIVE_KV.put(key,JSON.stringify({recordId:record.recordId||null,reservedAt:new Date().toISOString()}),{expirationTtl:ttlSeconds});
  return {ok:true,duplicate:false,key,fingerprint:privateReviewFingerprint(record,publication),ttlSeconds};
}

export async function releasePrivateReviewNotification(env,reservation){
  if(!reservation?.key||!env?.LIVE_KV?.delete)return;
  await env.LIVE_KV.delete(reservation.key);
}

export default {evaluatePrivateReviewQuality,privateReviewFingerprint,privateReviewNotificationKey,reservePrivateReviewNotification,releasePrivateReviewNotification};