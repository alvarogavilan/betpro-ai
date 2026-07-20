import { enqueueMarketingPost, listMarketingErrors, listMarketingQueue, processMarketingQueue, scheduleAutomaticGrowthPost } from '../marketing/x-marketing-os.js';
import { buildXReadinessDiagnostics } from '../marketing/x-readiness-diagnostics.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
function text(value){return typeof value==='string'?value.trim():'';}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));if(bearer.toLowerCase().startsWith('bearer '))return text(bearer.slice(7));return text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let index=0;index<a.length;index+=1)mismatch|=a.charCodeAt(index)^b.charCodeAt(index);return mismatch===0;}
async function readJson(request){try{const body=await request.json();return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
function enabled(value){return value===true||String(value||'').trim().toLowerCase()==='true';}
function readinessNow(options={}){const configured=Number(options.nowMs);return Number.isFinite(configured)?configured:Date.now();}
function credentialState(env={}){const credentials={consumerKey:Boolean(text(env.BETPRO_X_CONSUMER_KEY)),consumerSecret:Boolean(text(env.BETPRO_X_CONSUMER_SECRET)),accessToken:Boolean(text(env.BETPRO_X_ACCESS_TOKEN)),accessTokenSecret:Boolean(text(env.BETPRO_X_ACCESS_TOKEN_SECRET))};credentials.complete=Object.values(credentials).every(Boolean);return credentials;}

export async function xMarketingReadiness(env={},options={}){
  const credentials=credentialState(env),queueEnabled=enabled(env.BETPRO_X_MARKETING_QUEUE_ENABLED),automaticEnabled=enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED),kv=env.MARKETING_KV||env.LIVE_KV,kvReady=Boolean(kv?.get&&kv?.put),blockers=[];
  if(!credentials.consumerKey)blockers.push('X_CONSUMER_KEY_REQUIRED');
  if(!credentials.consumerSecret)blockers.push('X_CONSUMER_SECRET_REQUIRED');
  if(!credentials.accessToken)blockers.push('X_ACCESS_TOKEN_REQUIRED');
  if(!credentials.accessTokenSecret)blockers.push('X_ACCESS_TOKEN_SECRET_REQUIRED');
  if(!queueEnabled)blockers.push('X_MARKETING_QUEUE_DISABLED');
  if(!kvReady)blockers.push('MARKETING_KV_REQUIRED');
  let queueDepth=null,errorCount=null,diagnostics=null;
  if(kvReady){const queue=await listMarketingQueue(env),errors=await listMarketingErrors(env);queueDepth=Number(queue?.queueDepth||0);errorCount=Array.isArray(errors?.errors)?errors.errors.length:0;diagnostics=buildXReadinessDiagnostics(queue?.queue||[],errors?.errors||[],readinessNow(options));blockers.push(...diagnostics.blockers);}
  const uniqueBlockers=[...new Set(blockers)],automaticBlockers=[];
  if(!automaticEnabled)automaticBlockers.push('X_AUTOMATIC_POLICY_DISABLED');
  if(!credentials.complete)automaticBlockers.push('X_OAUTH_CREDENTIALS_INCOMPLETE');
  if(!queueEnabled)automaticBlockers.push('X_MARKETING_QUEUE_DISABLED');
  if(!kvReady)automaticBlockers.push('MARKETING_KV_REQUIRED');
  return{ok:true,ready:uniqueBlockers.length===0,blockers:uniqueBlockers,credentials,queueEnabled,automaticEnabled,automaticReadiness:{ready:automaticBlockers.length===0,blockers:[...new Set(automaticBlockers)]},freeTelegramLinkPresent:Boolean(text(env.BETPRO_FREE_TELEGRAM_URL)),kvReady,queueDepth,errorCount,diagnostics,policy:{version:'betpro-x-automatic-policy:v1',automaticKinds:['INSIGHT','MATCH','ODDS','THREAD'],pickAutomaticPublishing:false,dailyLimit:Number(env.BETPRO_X_AUTOMATIC_DAILY_LIMIT||4),minimumSpacingMinutes:Number(env.BETPRO_X_AUTOMATIC_MIN_SPACING_MINUTES||90),prohibitedClaims:true,evidenceRequired:true},safety:{publishes:false,testsCredentials:false,externalEffectsExecuted:false,pickHumanApprovalRequired:true,approvalModes:['HUMAN','AUTOMATIC_POLICY']}};
}

const ROUTES=new Set(['/api/admin/marketing/x/readiness','/api/admin/marketing/x/queue','/api/admin/marketing/x/errors','/api/admin/marketing/x/enqueue','/api/admin/marketing/x/process-next','/api/admin/marketing/x/schedule-growth']);
export async function handleXMarketingAdmin(request,env={}){
  const url=new URL(request.url);
  if(!ROUTES.has(url.pathname))return json({ok:false,error:'not_found'},404);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(url.pathname==='/api/admin/marketing/x/readiness'){if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);return json(await xMarketingReadiness(env));}
  if(url.pathname==='/api/admin/marketing/x/queue'){if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);return json(await listMarketingQueue(env));}
  if(url.pathname==='/api/admin/marketing/x/errors'){if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);return json(await listMarketingErrors(env));}
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(url.pathname==='/api/admin/marketing/x/enqueue'){const body=await readJson(request);if(!body)return json({ok:false,error:'invalid_json'},400);const result=await enqueueMarketingPost(env,body);return json(result,result.ok?202:422);}
  if(url.pathname==='/api/admin/marketing/x/schedule-growth'){const scheduled=await scheduleAutomaticGrowthPost(env);return json(scheduled,scheduled.ok?200:422);}
  const result=await processMarketingQueue(env);return json(result,result.ok?200:502);
}

export async function runScheduledXMarketing(env={}){
  if(!enabled(env.BETPRO_X_MARKETING_QUEUE_ENABLED))return{ok:true,processed:false,skipped:'x_marketing_queue_disabled'};
  if(enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED)&&!credentialState(env).complete)return{ok:true,processed:false,skipped:'x_oauth_credentials_incomplete'};
  const scheduled=await scheduleAutomaticGrowthPost(env);
  if(scheduled.ok===false)return{ok:false,processed:false,scheduled};
  const processed=await processMarketingQueue(env);
  return{ok:processed.ok!==false,scheduled,processed};
}

export default{handleXMarketingAdmin,runScheduledXMarketing,xMarketingReadiness};