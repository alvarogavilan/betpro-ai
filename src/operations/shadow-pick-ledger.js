function text(value){ return String(value ?? '').trim(); }
function number(value){ const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function object(value){ return value&&typeof value==='object'&&!Array.isArray(value)?value:{}; }
function safeId(value){ return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,''); }
function list(value){ return Array.isArray(value)?value.filter(Boolean):[]; }

const MIN_LIVE_ODDS=1.40;
const MAX_LIVE_REVIEW_AGE_MS=60*1000;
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
  const live=candidate.live===true||text(candidate.status).toLowerCase().includes('live');
  if(status!=='PENDING_HUMAN_REVIEW') blockers.push('PROPOSAL_NOT_PENDING_HUMAN_REVIEW');
  if(!fixtureId) blockers.push('FIXTURE_ID_REQUIRED'); if(!market) blockers.push('MARKET_REQUIRED'); if(!selection) blockers.push('SELECTION_REQUIRED');
  const observedMs=Date.parse(observedAt),nowMs=new Date(input.now||Date.now()).getTime();
  if(!observedAt || !Number.isFinite(observedMs)) blockers.push('OBSERVED_AT_REQUIRED');
  if(odds===null || odds<=1) blockers.push('VALID_ODDS_REQUIRED');
  if(live&&odds!==null&&odds<MIN_LIVE_ODDS)blockers.push('MINIMUM_ODDS_1_40_REQUIRED');
  if(live&&Number.isFinite(observedMs)&&Number.isFinite(nowMs)){
    const ageMs=nowMs-observedMs;
    if(ageMs<0||ageMs>MAX_LIVE_REVIEW_AGE_MS)blockers.push('LIVE_PENDING_REVIEW_EXPIRED');
  }
  blockers.push(...newsEvidenceBlockers(proposal,candidate));
  if(proposal?.safety?.humanReviewRequired===false || input.humanReviewApproved===true) blockers.push('HUMAN_REVIEW_MUST_REMAIN_PENDING');
  // 2026-09-14 (real CEO report: "me han vuelto a llegar repetidos picks"): the fallback recordId
  // used to include observedAt, which changes on every fresh scan of the same still-decisive
  // fixture/market/selection -- so persistShadowPickRecord's own SHADOW_RECORD_ALREADY_EXISTS
  // dedup below (line ~89) could never actually fire for the common case: the real review cycle
  // (governed-pick-review-cycle.js -> handoffBestPickToPrivateReview) never passes an explicit
  // recordId, so every re-evaluation of the same opportunity minted a brand-new key, sailed past
  // the dedup as if never seen before, and flowed independently through review/notification/
  // auto-publish -- the same pick arriving over and over. The logical identity of a pick is
  // fixture+market+selection+line, never when it happened to be observed; line is included (not
  // just fixture+market+selection) so a genuinely different line for the same market is still its
  // own opportunity.
  const line=text(candidate.line??proposal.line??'');
  const recordId=safeId(input.recordId || `${fixtureId}:${market}:${selection}:${line}`); if(!recordId) blockers.push('RECORD_ID_REQUIRED');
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
  let latestPointerPersisted=true,latestPointerError=null;
  try{
    await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId:built.record.recordId,createdAt:built.record.createdAt,state:built.record.state}));
  }catch(error){
    latestPointerPersisted=false;
    latestPointerError=text(error?.message||error);
  }
  return {...built,record:built.record,persisted:true,key,externalEffectsExecuted:false,latestPointerPersisted,latestPointerError};
}

function manualOverrideEvidence(input={}){
  return {
    historical:object(input.historicalEvidence),
    sporting:object(input.sportsEvidence),
    market:object(input.marketEvidence),
    liveStats:object(input.stats),
    incidents:list(input.liveIncidents),
    automaticChecks:list(input.checks),
    fixtureDetails:object(input.fixtureDetails)
  };
}
export function buildCeoManualOverrideShadowRecord(input={}){
  const fixtureId=text(input.fixtureId),market=text(input.market),selection=text(input.selection),odds=number(input?.bet365?.price??input.odds),observedAt=text(input?.bet365?.timestamp||input.snapshotAt||input.observedAt),destinations=list(input.destinations).map(text).filter(Boolean),blockers=[];
  const approvedAt=text(input.approvedAt||new Date().toISOString()),observedMs=Date.parse(observedAt),approvedMs=Date.parse(approvedAt);
  if(!fixtureId)blockers.push('FIXTURE_ID_REQUIRED');
  if(!market)blockers.push('MARKET_REQUIRED');
  if(!selection)blockers.push('SELECTION_REQUIRED');
  if(odds===null||odds<=1)blockers.push('VALID_ODDS_REQUIRED');
  if(odds!==null&&odds<MIN_LIVE_ODDS)blockers.push('MINIMUM_ODDS_1_40_REQUIRED');
  if(!observedAt||!Number.isFinite(observedMs))blockers.push('OBSERVED_AT_REQUIRED');
  if(!destinations.length)blockers.push('PUBLICATION_DESTINATION_REQUIRED');
  if(!approvedAt||!Number.isFinite(approvedMs))blockers.push('CEO_OVERRIDE_TIMESTAMP_REQUIRED');
  if(Number.isFinite(observedMs)&&Number.isFinite(approvedMs)){
    const ageMs=approvedMs-observedMs;
    if(ageMs<0||ageMs>MAX_LIVE_REVIEW_AGE_MS)blockers.push('LIVE_PENDING_REVIEW_EXPIRED');
  }
  const recordId=safeId(input.recordId||`ceo-manual:${fixtureId}:${market}:${selection}:${observedAt}`);if(!recordId)blockers.push('RECORD_ID_REQUIRED');
  if(blockers.length)return{ok:false,blockers,record:null};
  const automaticGate=object(input.automaticGate),publication={
    homeTeam:text(input.homeTeam),awayTeam:text(input.awayTeam),competition:text(input.competition),division:text(input.division),country:text(input?.fixtureDetails?.country),
    kickoff:text(input?.fixtureDetails?.kickoffAt||input.kickoff),minute:number(input.minute),score:text(input.scoreline||input.score),live:true,status:'LIVE',
    market,selection,line:input.line??'',period:text(input.period||'live'),odds,bookmaker:'Bet365',bet365Verified:true,bet365Timestamp:text(input?.bet365?.timestamp),bet365AgeSeconds:number(input?.bet365?.ageSeconds),
    modelProbability:number(input.modelProbability),impliedProbability:number(input.impliedProbability),edge:number(input.edge),expectedValue:number(input.expectedValue),
    sportsThesis:text(input?.sportsEvidence?.thesis),marketSelectionReason:text(input?.sportsEvidence?.rationale),
    verdict:'CEO_MANUAL_OVERRIDE',committeeApproved:automaticGate.passed===true,
    committee:{approved:automaticGate.passed===true,verdict:text(automaticGate.blocker||input.blocker),votes:[],vetoes:list(input.failedFilters),summary:'Automatic committee result preserved; CEO manual override is recorded separately.'},
    evidence:manualOverrideEvidence(input),evidenceReference:text(input.evidenceReference||input.snapshotAt)
  };
  const decision={schemaVersion:2,decisionId:safeId(`${recordId}:approve:${approvedAt}`),recordId,decision:'APPROVE',reviewer:'CEO',approvalMode:'CEO_MANUAL_OVERRIDE',reason:text(input.reason||`CEO manual override; automatic blocker preserved: ${automaticGate.blocker||input.blocker||'NO_INFORMADO'}`),decidedAt:new Date(approvedAt).toISOString(),destinations,automaticGate:{passed:automaticGate.passed===true,blocker:text(automaticGate.blocker||input.blocker)||null},automaticChecks:list(input.checks),externalEffectsExecuted:false};
  return{ok:true,blockers:[],record:{
    schemaVersion:6,recordId,state:'SHADOW_APPROVED',fixtureId,market,selection,odds,observedAt:new Date(observedAt).toISOString(),proposalStatus:'CEO_MANUAL_OVERRIDE',evidenceHash:text(input.evidenceHash),publication,createdAt:new Date(input.now||Date.now()).toISOString(),outcome:null,closingOdds:null,clv:null,externalEffectsExecuted:false,humanReviewRequired:false,humanReviewApproved:true,humanReviewDecision:decision,
    automaticCommittee:{passed:automaticGate.passed===true,blocker:text(automaticGate.blocker||input.blocker)||null,checks:list(input.checks),passedFilters:list(input.passedFilters),failedFilters:list(input.failedFilters),pendingFilters:list(input.pendingFilters)},
    telegram:{sent:false,reviewRequested:false,notificationStatus:'CEO_MANUAL_OVERRIDE_APPROVED',deliveries:[]},x:{sent:false},auditTrail:[{event:'CEO_MANUAL_OVERRIDE_APPROVED',at:decision.decidedAt,reviewer:'CEO',automaticGatePassed:automaticGate.passed===true,automaticBlocker:decision.automaticGate.blocker,destinations,externalEffectsExecuted:false}]
  }};
}
export async function persistCeoManualOverrideShadowRecord(env={},input={}){
  const built=buildCeoManualOverrideShadowRecord(input);if(!built.ok)return{...built,persisted:false};
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return{...built,ok:false,blockers:['LIVE_KV_REQUIRED'],persisted:false};
  const key=`betpro:shadow:picks:${built.record.recordId}`,existingRaw=await env.LIVE_KV.get(key);
  if(existingRaw){let existing=null;try{existing=JSON.parse(existingRaw);}catch{}return{...built,ok:true,blockers:[],record:existing||built.record,persisted:false,idempotent:true,key};}
  await env.LIVE_KV.put(key,JSON.stringify(built.record));
  await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({key,recordId:built.record.recordId,createdAt:built.record.createdAt,state:built.record.state,humanReviewDecision:'APPROVE',approvalMode:'CEO_MANUAL_OVERRIDE',decidedAt:built.record.humanReviewDecision.decidedAt}));
  return{...built,ok:true,persisted:true,key,externalEffectsExecuted:false};
}

export {publicationSnapshot,MIN_LIVE_ODDS,MAX_LIVE_REVIEW_AGE_MS};
export default {buildShadowPickRecord,persistShadowPickRecord,buildCeoManualOverrideShadowRecord,persistCeoManualOverrideShadowRecord};