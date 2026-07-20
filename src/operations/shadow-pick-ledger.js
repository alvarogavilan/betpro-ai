import { sendPendingReviewTelegram } from './private-telegram-pick-admin.js';
import { publishApprovedLiveToPublicTelegram } from './live-telegram-fanout.js';

function text(value){ return String(value ?? '').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function safeId(value){ return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,''); }
function list(value){ return Array.isArray(value)?value.filter(Boolean):[]; }

const CRITICAL_NEWS_PATTERN=/alineaci[oó]n|lesi[oó]n|baja|sanci[oó]n|rotaci[oó]n|entrenador|t[aá]ctic|convocatoria|descanso|carga de minutos/i;
function currentNewsEvidence(proposal,candidate){
  const evidence=proposal?.currentTeamNewsEvidence||proposal?.teamNewsEvidence||proposal?.sportingAnalysis?.currentTeamNews||candidate?.currentTeamNewsEvidence||null;
  return evidence&&typeof evidence==='object'&&!Array.isArray(evidence)?evidence:null;
}
function newsEvidenceBlockers(proposal,candidate){
  const risks=list(proposal?.risks||candidate?.risks).map(text).filter(Boolean);
  if(!risks.some((risk)=>CRITICAL_NEWS_PATTERN.test(risk)))return [];
  const evidence=currentNewsEvidence(proposal,candidate),blockers=[];
  if(!evidence) return ['CURRENT_TEAM_NEWS_EVIDENCE_REQUIRED'];
  if(evidence.verified!==true)blockers.push('CURRENT_TEAM_NEWS_NOT_VERIFIED');
  if(!text(evidence.verifiedAt)||Number.isNaN(Date.parse(evidence.verifiedAt)))blockers.push('CURRENT_TEAM_NEWS_TIMESTAMP_REQUIRED');
  if(!list(evidence.sources).length)blockers.push('CURRENT_TEAM_NEWS_SOURCES_REQUIRED');
  for(const field of ['lineups','absences','suspensions','rotations','coachContext']){
    const value=evidence[field];
    if(!value||typeof value!=='object'||!['VERIFIED','NOT_APPLICABLE'].includes(text(value.status).toUpperCase()))blockers.push(`CURRENT_TEAM_NEWS_${field.toUpperCase()}_UNRESOLVED`);
  }
  if(list(evidence.unresolvedCriticalRisks).length)blockers.push('CURRENT_TEAM_NEWS_CRITICAL_RISKS_UNRESOLVED');
  return blockers;
}

function publicationSnapshot(proposal,candidate){
  const committee=proposal?.committee&&typeof proposal.committee==='object'?proposal.committee:{};
  const evidence=proposal?.evidence&&typeof proposal.evidence==='object'?proposal.evidence:{};
  const marketEvidence=proposal?.marketEvidence||evidence.market||candidate.marketEvidence||{};
  const historicalEvidence=proposal?.historicalEvidence||evidence.historical||candidate.historicalEvidence||{};
  const sportingEvidence=proposal?.sportingEvidence||evidence.sporting||candidate.sportingEvidence||{};
  return {
    homeTeam:text(candidate.homeTeam),awayTeam:text(candidate.awayTeam),competition:text(candidate.competition||candidate.league),
    kickoff:text(candidate.kickoff||candidate.startTime),minute:number(candidate.minute),score:text(candidate.score),live:candidate.live===true||text(candidate.status).toLowerCase().includes('live'),status:text(candidate.status),
    entryCondition:text(candidate.entryCondition||proposal.entryCondition),invalidationCondition:text(candidate.invalidationCondition||proposal.invalidationCondition),
    market:text(candidate.market),selection:text(candidate.selection),line:candidate.line??proposal.line??'',odds:number(candidate.odds),bookmaker:text(candidate.bookmaker||'Bet365'),
    bestAvailableOdds:number(candidate.bestAvailableOdds),bestAvailableBookmaker:text(candidate.bestAvailableBookmaker),
    confidence:number(proposal.confidence??candidate.confidence),riskLevel:text(proposal.riskLevel||candidate.riskLevel),
    sportsThesis:text(proposal.sportsThesis),verdict:text(proposal.verdict||committee.verdict||'APPROVED'),
    bet365Verified:candidate.bet365Verified===true,committeeApproved:committee.approved===true,
    committee:{approved:committee.approved===true,verdict:text(committee.verdict),votes:list(committee.votes),vetoes:list(committee.vetoes),summary:text(committee.summary)},
    evidence:{historical:historicalEvidence,sporting:sportingEvidence,market:marketEvidence,currentTeamNews:currentNewsEvidence(proposal,candidate)||{}},
    strengths:list(proposal.strengths||candidate.strengths),risks:list(proposal.risks||candidate.risks),
    dataSources:list(proposal.dataSources||candidate.dataSources),evidenceReference:text(proposal.evidenceReference)
  };
}

export function buildShadowPickRecord(input = {}) {
  const proposal=input.proposal && typeof input.proposal==='object' ? input.proposal : {};
  const candidate=proposal.candidate && typeof proposal.candidate==='object' ? proposal.candidate : {};
  const status=text(proposal.status),fixtureId=text(candidate.fixtureId),market=text(candidate.market),selection=text(candidate.selection);
  const observedAt=text(candidate.observedAt || input.observedAt),odds=number(candidate.odds),blockers=[];
  if(status!=='PENDING_HUMAN_REVIEW') blockers.push('PROPOSAL_NOT_PENDING_HUMAN_REVIEW');
  if(!fixtureId) blockers.push('FIXTURE_ID_REQUIRED'); if(!market) blockers.push('MARKET_REQUIRED'); if(!selection) blockers.push('SELECTION_REQUIRED');
  if(!observedAt || Number.isNaN(Date.parse(observedAt))) blockers.push('OBSERVED_AT_REQUIRED');
  if(odds===null || odds<=1) blockers.push('VALID_ODDS_REQUIRED');
  blockers.push(...newsEvidenceBlockers(proposal,candidate));
  if(proposal?.safety?.humanReviewRequired===false || input.humanReviewApproved===true) blockers.push('HUMAN_REVIEW_MUST_REMAIN_PENDING');
  const recordId=safeId(input.recordId || `${fixtureId}:${market}:${selection}:${observedAt}`); if(!recordId) blockers.push('RECORD_ID_REQUIRED');
  return {ok:blockers.length===0,blockers,record:blockers.length===0?{
    schemaVersion:4,recordId,state:'SHADOW_PENDING_HUMAN_REVIEW',fixtureId,market,selection,odds,
    observedAt:new Date(observedAt).toISOString(),proposalStatus:status,evidenceHash:text(input.evidenceHash),
    publication:publicationSnapshot(proposal,candidate),createdAt:new Date(input.now || Date.now()).toISOString(),
    outcome:null,closingOdds:null,clv:null,externalEffectsExecuted:false,humanReviewRequired:true,humanReviewApproved:false,
    telegram:{sent:false,reviewRequested:false},x:{sent:false},auditTrail:[]
  }:null,safety:{publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true}};
}

export async function persistShadowPickRecord(env = {}, input = {}) {
  const built=buildShadowPickRecord(input); if(!built.ok) return {...built,persisted:false};
  if(!env?.LIVE_KV || typeof env.LIVE_KV.put!=='function') return {...built,ok:false,blockers:['LIVE_KV_REQUIRED'],persisted:false};
  const key=`betpro:shadow:picks:${built.record.recordId}`;
  const existingRaw=typeof env.LIVE_KV.get==='function' ? await env.LIVE_KV.get(key) : null;
  if(existingRaw){
    let existing=null; try{existing=JSON.parse(existingRaw);}catch{}
    if(existing&&(!existing.publication||!existing.publication.homeTeam)&&built.record.publication.homeTeam){
      const enriched={...existing,schemaVersion:4,publication:built.record.publication,telegram:existing.telegram||{sent:false,reviewRequested:false},x:existing.x||{sent:false},auditTrail:existing.auditTrail||[],humanReviewApproved:existing.humanReviewApproved===true};
      await env.LIVE_KV.put(key,JSON.stringify(enriched)); return {...built,record:enriched,ok:true,blockers:[],persisted:false,enriched:true,key};
    }
    return {...built,record:existing||built.record,ok:false,blockers:['SHADOW_RECORD_ALREADY_EXISTS'],persisted:false,key};
  }
  await env.LIVE_KV.put(key,JSON.stringify(built.record));
  await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId:built.record.recordId,createdAt:built.record.createdAt,state:built.record.state}));
  if(built.record.publication.live===true){
    const delivery=await publishApprovedLiveToPublicTelegram(env,built.record,built.record.publication);
    const now=new Date().toISOString();
    const updated={...built.record,state:delivery.ok?'LIVE_AUTO_TELEGRAM_SENT':'SHADOW_PENDING_HUMAN_REVIEW',humanReviewRequired:delivery.ok?false:true,automaticLivePolicy:true,telegram:{...built.record.telegram,sent:delivery.ok,sentAt:delivery.ok?now:null,automaticLive:true,deliveries:delivery.results},externalEffectsExecuted:delivery.externalEffectsExecuted===true,auditTrail:[...built.record.auditTrail,{event:delivery.ok?'LIVE_AUTO_TELEGRAM_SENT':'LIVE_AUTO_TELEGRAM_BLOCKED',at:now,blockers:delivery.blockers,results:delivery.results}]};
    await env.LIVE_KV.put(key,JSON.stringify(updated));
    await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId:updated.recordId,createdAt:updated.createdAt,state:updated.state}));
    return {...built,record:updated,persisted:true,key,telegramLiveDelivery:delivery};
  }
  const review=await sendPendingReviewTelegram(env,built.record,key);
  if(!review.ok)return {...built,persisted:true,key,telegramReview:review};
  const now=new Date().toISOString();
  const updated={...built.record,telegram:{...built.record.telegram,reviewRequested:true,reviewRequestedAt:now,reviewMessageId:review.messageId,reviewId:review.reviewId},auditTrail:[...built.record.auditTrail,{event:'TELEGRAM_REVIEW_REQUESTED',at:now,messageId:review.messageId}]};
  await env.LIVE_KV.put(key,JSON.stringify(updated));
  return {...built,record:updated,persisted:true,key,telegramReview:review};
}

export default {buildShadowPickRecord,persistShadowPickRecord};
