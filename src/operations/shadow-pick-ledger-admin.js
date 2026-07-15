import { persistShadowPickRecord } from './shadow-pick-ledger.js';

const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function json(body,status=200){ return new Response(JSON.stringify(body),{ status,headers:JSON_HEADERS }); }
function tokenFrom(request){
  const bearer=text(request.headers.get('authorization'));
  return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token'));
}
function sameText(left,right){
  const a=text(left),b=text(right);
  if(!a||!b||a.length!==b.length) return false;
  let mismatch=0;
  for(let index=0;index<a.length;index++) mismatch|=a.charCodeAt(index)^b.charCodeAt(index);
  return mismatch===0;
}
function safety(){
  return { dryRun:true,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true };
}

export async function handleShadowPickLedgerAdmin(request,env={}){
  const fixedSafety=safety();
  if(request.method!=='POST') return json({ ok:false,error:'method_not_allowed',safety:fixedSafety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety:fixedSafety },401);
  let body={};
  try{ body=await request.json(); }catch(_){ return json({ ok:false,error:'invalid_json',safety:fixedSafety },400); }
  if(body?.humanReviewApproved===true){
    return json({ ok:false,error:'human_review_must_remain_pending',safety:fixedSafety },409);
  }
  try{
    const result=await persistShadowPickRecord(env,{ ...body,humanReviewApproved:false });
    return json({ ...result,safety:fixedSafety },result?.ok&&result?.persisted?201:422);
  }catch(error){
    const detail=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]');
    return json({ ok:false,error:'SHADOW_PICK_PERSIST_FAILED',detail,safety:fixedSafety },424);
  }
}

export default { handleShadowPickLedgerAdmin };
