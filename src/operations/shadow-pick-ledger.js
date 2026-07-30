function text(value){ return String(value ?? '').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function object(value){ return value&&typeof value==='object'&&!Array.isArray(value)?value:{}; }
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
  const committee=object(proposal?.committee),evidence=object(proposal?.evidence),marketEvidence=proposal?.marketEvidence||evidence.market||candidate.marketEvidence||{},historicalEvidence=proposal?.historicalEvidence||evidence.historical||candidate.historicalEvidence||{},sportingEvidence=proposal?.sportingEvidence||evidence.sporting||candidate.sportingEvidence||{};
  return {
    homeTeam:text(candidate.homeTeam),awayTeam:text(candidate.awayTeam),competition:text(candidate.competition||candidate.league),division:text(candidate.division),
    kickoff:text(candidate.kickoff||candidate.startTime),minute:number(candidate.minute),score:text(candidate.score),live:candidate.live===true||text(candidate.status).toLowerCase().includes('live'),status:text(candidate.status),
    entryCondition:text(candidate.entryCondition||proposal.entryCondition),invalidationCondition:text(candidate.invalidationCondition||proposal.invalidationCondition),
    market:text(candidate.market),selection:text(candidate.selection),line:candidate.line??proposal.line??'',odds:number(candidate.odds),bookmaker:text(candidate.bookmaker||'Bet365'),
    modelProbability:number(proposal.modelProbability??candidate.modelProbability),impliedProbability:number(proposal.impliedProbability??candidate.impliedProbability),edge:number(proposal.edge??candidate.edge),expectedValue:number(proposal.expectedValue??candidate.expectedValue),fairOdds:number(proposal.fairOdds??candidate.fairOdds),minimumAcceptableOdd:number(proposal.minimumAcceptableOdd??candidate.minimumAcceptableOdd),
    bestAvailableOdds:number(candidate.bestAvailableOdds),bestAvailableBookmaker:text(candidate.bestAvailableBookmaker),availableOdds:list(proposal.availableOdds||candidate.availableOdds),consensusTrace:object(proposal.consensusTrace||candidate.consensusTrace),
    confidence:number(proposal.confidence??candidate.confidence),risk:number(proposal.risk??candidate.risk),riskLevel:text(proposal.riskLevel||candidate.riskLevel),dataQuality:number(proposal.dataQuality??candidate.dataQuality),
    marketComparison:object(proposal.marketComparison||candidate.marketComparison),marketSelectionReason:text(proposal.marketSelectionReason||candidate.marketSelectionReason),discardedMarkets:list(proposal.discardedMarkets||candidate.discardedMarkets),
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
    schemaVersion:5,recordId,state:'SHADOW_PENDING_HUMAN_REVIEW',fixtureId,market,selection,odds,
    observedAt:new Date(observedAt).toISOString(),proposalStatus:status,evidenceHash:text(input.evidenceHash),
    publication:publicationSnapshot(proposal,candidate),createdAt:new Date(input.now || Date.now()).toISOString(),
    outcome:null,closingOdds:null,clv:null,externalEffectsExecuted:false,humanReviewRequired:true,humanReviewApproved:false,
    telegram:{sent:false,reviewRequested:false,notificationStatus:'NOTIFICATION_PENDING'},x:{sent:false},auditTrail:[]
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
      const enriched={...existing,schemaVersion:5,publication:built.record.publication,telegram:existing.telegram||{sent:false,reviewRequested:false,notificationStatus:'NOTIFICATION_PENDING'},x:existing.x||{sent:false},auditTrail:existing.auditTrail||[],humanReviewApproved:existing.humanReviewApproved===true};
      await env.LIVE_KV.put(key,JSON.stringify(enriched)); return {...built,record:enriched,ok:true,blockers:[],persisted:false,enriched:true,key};
    }
    return {...built,record:existing||built.record,ok:false,blockers:['SHADOW_RECORD_ALREADY_EXISTS'],persisted:false,key};
  }
  await env.LIVE_KV.put(key,JSON.stringify(built.record));
  // The record above is the durable evidence and is already safely persisted at this point.
  // The ":latest" pointer is a secondary index only -- if writing it fails, the record must not
  // be lost and this must not throw uncaught into the governed review cycle that called us; the
  // failure is surfaced instead so it can be observed/reconciled without losing the pick itself.
  let latestPointerPersisted=true,latestPointerError=null;
  try{
    await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId:built.record.recordId,createdAt:built.record.createdAt,state:built.record.state}));
  }catch(error){
    latestPointerPersisted=false;
    latestPointerError=text(error?.message||error);
  }
  return {...built,record:built.record,persisted:true,key,externalEffectsExecuted:false,latestPointerPersisted,latestPointerError};
}

export {publicationSnapshot};
export default {buildShadowPickRecord,persistShadowPickRecord};
