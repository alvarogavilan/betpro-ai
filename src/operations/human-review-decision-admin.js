import { applyHumanReviewDecision } from './human-review-decision.js';

const JSON_HEADERS={
  'content-type':'application/json; charset=utf-8',
  'cache-control':'no-store'
};

function text(value){ return String(value??'').trim(); }
function json(body,status=200){ return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS}); }
function tokenFrom(request){
  const bearer=text(request.headers.get('authorization'));
  return bearer.toLowerCase().startsWith('bearer ')?text(bearer.slice(7)):text(request.headers.get('x-admin-token'));
}
function sameText(left,right){
  const a=text(left),b=text(right);
  if(!a||!b||a.length!==b.length)return false;
  let mismatch=0;
  for(let index=0;index<a.length;index+=1)mismatch|=a.charCodeAt(index)^b.charCodeAt(index);
  return mismatch===0;
}
async function readJson(request){
  try{
    const body=await request.json();
    return body&&typeof body==='object'&&!Array.isArray(body)?body:null;
  }catch{
    return null;
  }
}

export async function handleHumanReviewDecisionAdmin(request,env={}){
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)){
    return json({ok:false,error:'unauthorized',externalEffectsExecuted:false},401);
  }
  if(request.method!=='POST'){
    return json({ok:false,error:'method_not_allowed',externalEffectsExecuted:false},405);
  }
  const body=await readJson(request);
  if(!body)return json({ok:false,error:'VALID_JSON_BODY_REQUIRED',externalEffectsExecuted:false},400);

  const result=await applyHumanReviewDecision(env,{
    recordId:body.recordId,
    decision:body.decision,
    reviewer:body.reviewer,
    reason:body.reason,
    decidedAt:body.decidedAt
  });

  if(result.ok){
    return json({
      ok:true,
      applied:result.applied===true,
      idempotent:result.idempotent===true,
      recordId:result.decision?.recordId||body.recordId,
      decision:result.decision,
      state:result.record?.state||null,
      record:result.record||null,
      safety:result.safety||{publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false}
    });
  }

  const blockers=Array.isArray(result.blockers)?result.blockers:[];
  const status=blockers.includes('SHADOW_RECORD_NOT_FOUND')?404:
    blockers.includes('HUMAN_REVIEW_DECISION_ALREADY_EXISTS')||blockers.includes('SHADOW_RECORD_NOT_PENDING_HUMAN_REVIEW')?409:
    blockers.includes('LIVE_KV_REQUIRED')?424:400;
  return json({
    ok:false,
    error:'HUMAN_REVIEW_DECISION_BLOCKED',
    blockers,
    applied:false,
    externalEffectsExecuted:false
  },status);
}

export default { handleHumanReviewDecisionAdmin };
