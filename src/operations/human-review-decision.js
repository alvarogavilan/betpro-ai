function text(value){ return String(value ?? '').trim(); }
function safeId(value){ return text(value).toLowerCase().replace(/[^a-z0-9:_-]+/g,'-').replace(/^-+|-+$/g,''); }

const ALLOWED_DECISIONS=new Set(['APPROVE','REJECT']);

function parseJson(raw){
  if(!raw)return null;
  try{return JSON.parse(raw);}catch{return null;}
}

export function buildHumanReviewDecision(input={}){
  const recordId=safeId(input.recordId);
  const decision=text(input.decision).toUpperCase();
  const reviewer=text(input.reviewer);
  const reason=text(input.reason);
  const decidedAt=text(input.decidedAt||new Date().toISOString());
  const blockers=[];
  if(!recordId)blockers.push('RECORD_ID_REQUIRED');
  if(!ALLOWED_DECISIONS.has(decision))blockers.push('HUMAN_REVIEW_DECISION_INVALID');
  if(!reviewer)blockers.push('HUMAN_REVIEW_REVIEWER_REQUIRED');
  if(!reason)blockers.push('HUMAN_REVIEW_REASON_REQUIRED');
  if(!decidedAt||Number.isNaN(Date.parse(decidedAt)))blockers.push('HUMAN_REVIEW_TIMESTAMP_REQUIRED');
  const normalizedAt=blockers.includes('HUMAN_REVIEW_TIMESTAMP_REQUIRED')?null:new Date(decidedAt).toISOString();
  return {
    ok:blockers.length===0,
    blockers,
    decision:blockers.length===0?{
      schemaVersion:1,
      decisionId:safeId(`${recordId}:${decision}:${normalizedAt}`),
      recordId,
      decision,
      reviewer,
      reason,
      decidedAt:normalizedAt,
      externalEffectsExecuted:false
    }:null
  };
}

export async function applyHumanReviewDecision(env={},input={}){
  const built=buildHumanReviewDecision(input);
  if(!built.ok)return {...built,applied:false};
  if(!env?.LIVE_KV?.get||!env?.LIVE_KV?.put)return {...built,ok:false,blockers:['LIVE_KV_REQUIRED'],applied:false};

  const recordKey=`betpro:shadow:picks:${built.decision.recordId}`;
  const record=parseJson(await env.LIVE_KV.get(recordKey));
  if(!record)return {...built,ok:false,blockers:['SHADOW_RECORD_NOT_FOUND'],applied:false,recordKey};
  if(record.state!=='SHADOW_PENDING_HUMAN_REVIEW'||record.humanReviewRequired!==true){
    return {...built,ok:false,blockers:['SHADOW_RECORD_NOT_PENDING_HUMAN_REVIEW'],applied:false,recordKey,record};
  }

  const decisionKey=`betpro:shadow:human-review:${built.decision.recordId}`;
  const existing=parseJson(await env.LIVE_KV.get(decisionKey));
  if(existing){
    const same=existing.decision===built.decision.decision&&existing.reviewer===built.decision.reviewer&&existing.reason===built.decision.reason;
    return {...built,ok:same,blockers:same?[]:['HUMAN_REVIEW_DECISION_ALREADY_EXISTS'],applied:false,idempotent:same,decision:existing,recordKey,decisionKey,record};
  }

  const approved=built.decision.decision==='APPROVE';
  const event=approved?'HUMAN_REVIEW_APPROVED':'HUMAN_REVIEW_REJECTED';
  const updated={
    ...record,
    state:approved?'SHADOW_APPROVED':'SHADOW_REJECTED',
    humanReviewRequired:false,
    humanReviewApproved:approved,
    humanReviewDecision:{...built.decision},
    externalEffectsExecuted:record.externalEffectsExecuted===true,
    auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{
      event,
      at:built.decision.decidedAt,
      reviewer:built.decision.reviewer,
      reason:built.decision.reason,
      externalEffectsExecuted:false
    }]
  };

  await env.LIVE_KV.put(decisionKey,JSON.stringify(built.decision));
  await env.LIVE_KV.put(recordKey,JSON.stringify(updated));
  await env.LIVE_KV.put('betpro:shadow:picks:latest',JSON.stringify({
    key:recordKey,
    recordId:updated.recordId,
    createdAt:updated.createdAt,
    state:updated.state,
    humanReviewDecision:built.decision.decision,
    decidedAt:built.decision.decidedAt
  }));

  return {...built,ok:true,blockers:[],applied:true,record:updated,recordKey,decisionKey,safety:{publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false}};
}

export default {buildHumanReviewDecision,applyHumanReviewDecision};
