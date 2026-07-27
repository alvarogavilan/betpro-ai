import { runVerifiedLiveRadarScan } from './live-radar-verified-scan.js';
import { verifiedLiveScanOptions } from './live-radar-verified-admin.js';
import { readPickLaneOperationalStatus } from './pick-lane-operational-status.js';

const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function list(value){ return Array.isArray(value) ? value : []; }
function object(value){ return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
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
  return { dryRun:true,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true,teamNamesExposed:true,scopeAdminOnly:true };
}

export async function handleLiveBet365MatchingDiagnosticsAdmin(request,env={}){
  const fixedSafety=safety();
  if(request.method!=='GET') return json({ ok:false,error:'method_not_allowed',safety:fixedSafety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety:fixedSafety },401);
  let rejectionReasons=[];
  try{
    const pickLaneStatus=await readPickLaneOperationalStatus(env);
    rejectionReasons=list(object(pickLaneStatus?.scheduler).rejectionReasons);
  }catch(_){}
  try{
    const result=await runVerifiedLiveRadarScan(env,verifiedLiveScanOptions({}));
    const diagnostics=object(object(object(result?.bet365Verification).automaticFeed).diagnostics);
    return json({
      ok:true,
      at:new Date().toISOString(),
      matches:list(diagnostics.matches),
      queryTargets:list(diagnostics.queryTargetDetails),
      catalogEvents:list(diagnostics.catalogEventDetails),
      pipelineTrace:list(result?.bet365PipelineTrace),
      pipelineTraceSummary:object(result?.bet365PipelineTraceSummary),
      scheduler:{ rejectionReasons },
      safety:fixedSafety
    });
  }catch(error){
    const detail=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]');
    return json({ ok:false,error:'LIVE_BET365_MATCHING_DIAGNOSTICS_FAILED',detail,scheduler:{ rejectionReasons },safety:fixedSafety },424);
  }
}

export default { handleLiveBet365MatchingDiagnosticsAdmin };
