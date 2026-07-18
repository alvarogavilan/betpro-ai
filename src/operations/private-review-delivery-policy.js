function text(value){ return String(value??'').trim(); }
function canonical(value){ return text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9.-]+/g,'-').replace(/^-+|-+$/g,''); }
function decimal(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed.toFixed(3):'unknown'; }
function finite(value){ return Number.isFinite(Number(value)); }

function comparedMarkets(publication={}){
  const source=publication.discardedMarkets||publication.marketIntelligence?.discardedMarkets||publication.marketIntelligence?.discardedCandidates;
  if(!Array.isArray(source))return [];
  return source.filter(item=>{
    if(!item||typeof item!=='object')return false;
    const market=text(item.market||item.name);
    const reason=text(item.reason||item.rejectionReason||(Array.isArray(item.rejectionReasons)?item.rejectionReasons.join(' '):''));
    return Boolean(market&&reason.length>=20);
  });
}

function concreteSportingMetrics(publication={}){
  const sporting=publication.evidence?.statistical||publication.evidence?.sporting||{};
  const preferred=['shots','shotsOnTarget','xg','expectedGoals','possession','corners','cards','goalsFor','goalsAgainst','recentFormScore','homeFormScore','awayFormScore'];
  return preferred.filter(key=>finite(sporting?.[key]));
}

function containsBrokenTemplateLanguage(publication={}){
  const committee=Array.isArray(publication.committee?.votes)?publication.committee.votes:[];
  const values=[publication.sportsThesis,...committee.map(v=>typeof v==='string'?v:v?.reason||v?.summary)];
  return values.some(value=>/selection-specific|by non-empty|context and bet365|\bsupported\b|\bavailable\b/i.test(text(value)));
}

function isCompleteReviewNotification(record={},publication={}){
  return text(record?.state)==='SHADOW_PENDING_HUMAN_REVIEW'
    && Boolean(text(publication.homeTeam))
    && Boolean(text(publication.awayTeam))
    && Boolean(text(publication.market||record.market))
    && Boolean(text(publication.selection||record.selection))
    && finite(publication.odds??record.odds)
    && publication.bet365Verified===true
    && publication.committeeApproved===true;
}

export function evaluatePrivateReviewQuality(record={},publication={}){
  const blockers=[];
  const market=canonical(publication.market||record.market);
  const selection=canonical(publication.selection||record.selection);
  const alternatives=comparedMarkets(publication);
  const sportingMetrics=concreteSportingMetrics(publication);
  const marketEvidence=publication.evidence?.market||{};
  const thesis=text(publication.sportsThesis);

  if(['match-winner','h2h','1x2','resultado-final'].includes(market))blockers.push('PREMATCH_1X2_REVIEW_DISABLED');
  if(['draw','empate'].includes(selection)&&Number(publication.odds??record.odds)>=3)blockers.push('HIGH_ODDS_DRAW_REVIEW_DISABLED');
  if(alternatives.length<2)blockers.push('REAL_MARKET_COMPARISON_REQUIRED');
  if(new Set(alternatives.map(item=>canonical(item.market||item.name))).size<2)blockers.push('DISTINCT_ALTERNATIVES_REQUIRED');
  if(thesis.length<140)blockers.push('SPORTS_THESIS_TOO_SHALLOW');
  if(sportingMetrics.length<2)blockers.push('CONCRETE_SPORTING_METRICS_REQUIRED');
  if(!finite(marketEvidence.impliedProbability)||!finite(marketEvidence.modelProbability)||!finite(marketEvidence.edge))blockers.push('QUANTIFIED_MARKET_EDGE_REQUIRED');
  if(Number(marketEvidence.edge)<=0)blockers.push('POSITIVE_MARKET_EDGE_REQUIRED');
  if(containsBrokenTemplateLanguage(publication))blockers.push('BROKEN_TEMPLATE_LANGUAGE');

  return {ok:blockers.length===0,blockers,diagnostics:{alternatives:alternatives.length,sportingMetrics,market}};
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
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return {ok:false,error:'LIVE_KV_REQUIRED'};
  if(isCompleteReviewNotification(record,publication)){
    const quality=evaluatePrivateReviewQuality(record,publication);
    if(!quality.ok)return {ok:false,error:'REVIEW_QUALITY_GATE_FAILED',blockers:quality.blockers,diagnostics:quality.diagnostics};
  }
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
