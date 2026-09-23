import { enqueueMarketingPost, listMarketingErrors, listMarketingQueue, processMarketingQueue, scheduleAutomaticGrowthPost } from '../marketing/x-marketing-os.js';
import { buildXReadinessDiagnostics } from '../marketing/x-readiness-diagnostics.js';
import { runXGrowthCycle, listFollowRecommendations, approveFollowRecommendations } from '../marketing/x-discovery.js';
import { deleteApprovedXPost, updateXProfileBio, pinApprovedXPost } from '../marketing/x-controlled-publisher.js';

const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const CREDENTIAL_BLOCKERS=new Set(['X_CONSUMER_KEY_REQUIRED','X_CONSUMER_SECRET_REQUIRED','X_ACCESS_TOKEN_REQUIRED','X_ACCESS_TOKEN_SECRET_REQUIRED']);
const X_TELEGRAM_STATUS_KEY='betpro:marketing:x:telegram-status:v1';
function text(value){return typeof value==='string'?value.trim():'';}
function json(body,status=200){return new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});}
function tokenFrom(request){const bearer=text(request.headers.get('authorization'));if(bearer.toLowerCase().startsWith('bearer '))return text(bearer.slice(7));return text(request.headers.get('x-admin-token'));}
function sameText(left,right){const a=text(left),b=text(right);if(!a||!b||a.length!==b.length)return false;let mismatch=0;for(let index=0;index<a.length;index+=1)mismatch|=a.charCodeAt(index)^b.charCodeAt(index);return mismatch===0;}
async function readJson(request){try{const body=await request.json();return body&&typeof body==='object'&&!Array.isArray(body)?body:null;}catch{return null;}}
function enabled(value){return value===true||String(value||'').trim().toLowerCase()==='true';}
function readinessNow(options={}){const configured=Number(options.nowMs);return Number.isFinite(configured)?configured:Date.now();}
function credentialState(env={}){const credentials={consumerKey:Boolean(text(env.BETPRO_X_CONSUMER_KEY)),consumerSecret:Boolean(text(env.BETPRO_X_CONSUMER_SECRET)),accessToken:Boolean(text(env.BETPRO_X_ACCESS_TOKEN)),accessTokenSecret:Boolean(text(env.BETPRO_X_ACCESS_TOKEN_SECRET))};credentials.complete=Object.values(credentials).every(Boolean);return credentials;}
function timestamp(value){const parsed=Date.parse(value||'');return Number.isFinite(parsed)?parsed:0;}
function automaticPublications(queue=[]){return (Array.isArray(queue)?queue:[]).filter(post=>text(post?.state).toUpperCase()==='PUBLISHED'&&text(post?.approvalMode).toUpperCase()==='AUTOMATIC_POLICY').sort((a,b)=>timestamp(b?.publishedAt||b?.updatedAt||b?.createdAt)-timestamp(a?.publishedAt||a?.updatedAt||a?.createdAt));}
function publicationId(post={}){return text(post?.result?.postId||post?.result?.rootPostId)||null;}
function publicBlockers(readiness={}){const blockers=[...(Array.isArray(readiness?.blockers)?readiness.blockers:[]),...(Array.isArray(readiness?.automaticReadiness?.blockers)?readiness.automaticReadiness.blockers:[])].filter(blocker=>!CREDENTIAL_BLOCKERS.has(blocker));if(readiness?.credentials?.complete!==true)blockers.push('X_OAUTH_CREDENTIALS_INCOMPLETE');return[...new Set(blockers)];}
function privateTelegramCredentials(env={}){const alertToken=text(env.BETPRO_ALERT_BOT_TOKEN),alertChatId=text(env.BETPRO_ALERT_CHAT_ID),canonicalToken=text(env.TELEGRAM_BOT_TOKEN),canonicalChatId=text(env.TELEGRAM_CHAT_ID);if(alertToken&&alertChatId)return{token:alertToken,chatId:alertChatId};if(canonicalToken&&canonicalChatId)return{token:canonicalToken,chatId:canonicalChatId};return{token:alertToken||canonicalToken,chatId:alertChatId||canonicalChatId};}
function xOperationalSignature(status={}){return JSON.stringify({ready:status?.automaticPublishing?.ready===true,oauthConfigured:status?.oauthConfigured===true,blockers:[...(status?.automaticPublishing?.blockers||[])].sort(),postId:status?.lastAutomaticPublication?.postId||null,totalPublished:Number(status?.lastAutomaticPublication?.totalPublished||0),failed:Number(status?.queue?.failed||0)});}
function buildXOperationalTelegramMessage(status={}){
  const publication=status?.lastAutomaticPublication||{},automatic=status?.automaticPublishing||{},queue=status?.queue||{},blockers=Array.isArray(automatic.blockers)?automatic.blockers:[];
  if(publication.verified===true&&text(publication.postId))return ['✅ BETPRO AI — X PUBLICADO',`Post ID: ${text(publication.postId)}`,`Publicaciones automáticas verificadas: ${Number(publication.totalPublished||1)}`,'Política: contenido orgánico con evidencia y límites.','Picks automáticos: NO.'].join('\n');
  if(status?.oauthConfigured!==true)return ['⚠️ BETPRO AI — X AUTOMÁTICO BLOQUEADO','OAuth de X: incompleto.','Acción necesaria: configurar las cuatro credenciales OAuth en Cloudflare.','No se ha publicado ningún post ni se afirma crecimiento de seguidores.'].join('\n');
  if(blockers.length)return ['⚠️ BETPRO AI — X AUTOMÁTICO PENDIENTE',`Bloqueadores: ${blockers.slice(0,6).join(', ')}`,`Cola: ${Number(queue.depth||0)} · Fallidos: ${Number(queue.failed||0)}`,'No se ha publicado ningún post todavía.'].join('\n');
  return ['🟢 BETPRO AI — X AUTOMÁTICO LISTO','OAuth: completo.','Política automática: activa.','Picks automáticos: NO.',`Cola: ${Number(queue.depth||0)} · Próximos: ${Number(queue.scheduledFuture||0)}`,'El sistema publicará en la siguiente ventana gobernada.'].join('\n');
}
async function notifyXOperationalStatus(env={},status={},options={}){
  const store=env.MARKETING_KV||env.LIVE_KV,credentials=privateTelegramCredentials(env),fetchImpl=options.fetchImpl||globalThis.fetch;
  if(!store?.get||!store?.put)return{ok:true,notified:false,skipped:'marketing_kv_required'};
  if(!credentials.token||!credentials.chatId)return{ok:true,notified:false,skipped:'private_telegram_not_configured'};
  const signature=xOperationalSignature(status),previous=await store.get(X_TELEGRAM_STATUS_KEY);
  if(previous){try{if(JSON.parse(previous)?.signature===signature)return{ok:true,notified:false,idempotent:true};}catch{}}
  const response=await fetchImpl(`https://api.telegram.org/bot${credentials.token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:credentials.chatId,text:buildXOperationalTelegramMessage(status),disable_web_page_preview:true})});
  let payload=null;try{payload=await response.json();}catch{}
  if(!response.ok||payload?.ok!==true)return{ok:false,notified:false,error:'X_TELEGRAM_OPERATIONAL_STATUS_FAILED',httpStatus:Number(response.status||0)};
  const receipt={signature,at:new Date(readinessNow(options)).toISOString(),ready:status?.automaticPublishing?.ready===true,oauthConfigured:status?.oauthConfigured===true,postId:status?.lastAutomaticPublication?.postId||null,totalPublished:Number(status?.lastAutomaticPublication?.totalPublished||0),messageId:payload?.result?.message_id??null,chatId:String(payload?.result?.chat?.id??credentials.chatId)};
  await store.put(X_TELEGRAM_STATUS_KEY,JSON.stringify(receipt),{expirationTtl:60*60*24*90});
  return{ok:true,notified:true,messageId:receipt.messageId,chatId:receipt.chatId,postId:receipt.postId};
}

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

export async function xMarketingPublicStatus(env={},options={}){
  const readiness=await xMarketingReadiness(env,options),queueResult=readiness.kvReady?await listMarketingQueue(env):{queue:[],queueDepth:0},published=automaticPublications(queueResult.queue),last=published[0]||null,postId=publicationId(last),blockers=publicBlockers(readiness);
  return{ok:true,version:'betpro-x-public-status-v1',automaticPublishing:{enabled:readiness.automaticEnabled===true,ready:readiness.ready===true&&readiness.automaticReadiness?.ready===true,blockers},oauthConfigured:readiness.credentials?.complete===true,queue:{depth:Number(queueResult.queueDepth||0),states:readiness.diagnostics?.states||null,dueApproved:Number(readiness.diagnostics?.dueApproved||0),scheduledFuture:Number(readiness.diagnostics?.scheduledFuture||0),failed:Number(readiness.diagnostics?.failed||0)},lastAutomaticPublication:{verified:Boolean(postId),postId,publishedAt:text(last?.publishedAt)||null,totalPublished:published.filter(post=>publicationId(post)).length},policy:{pickAutomaticPublishing:false,evidenceRequired:true,prohibitedClaims:true,dailyLimit:readiness.policy?.dailyLimit??4,minimumSpacingMinutes:readiness.policy?.minimumSpacingMinutes??90},safety:{readOnly:true,secretsExposed:false,contentExposed:false,publishes:false,externalEffectsExecuted:false}};
}

export async function handleXMarketingPublicStatus(request,env={}){if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);return json(await xMarketingPublicStatus(env));}

const ROUTES=new Set(['/api/admin/marketing/x/readiness','/api/admin/marketing/x/queue','/api/admin/marketing/x/errors','/api/admin/marketing/x/enqueue','/api/admin/marketing/x/process-next','/api/admin/marketing/x/schedule-growth','/api/admin/marketing/x/delete-post','/api/admin/marketing/x/follow-recommendations','/api/admin/marketing/x/approve-follows','/api/admin/marketing/x/update-bio','/api/admin/marketing/x/pin-post']);
export async function handleXMarketingAdmin(request,env={}){
  const url=new URL(request.url);
  if(!ROUTES.has(url.pathname))return json({ok:false,error:'not_found'},404);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized'},401);
  if(url.pathname==='/api/admin/marketing/x/readiness'){if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);return json(await xMarketingReadiness(env));}
  if(url.pathname==='/api/admin/marketing/x/queue'){if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);return json(await listMarketingQueue(env));}
  if(url.pathname==='/api/admin/marketing/x/errors'){if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);return json(await listMarketingErrors(env));}
  // 2026-09-16 (real CEO report: "Twitter no hay manera que mejore?... necesitamos seguidores ya"):
  // buildFollowRecommendations() (x-discovery.js) already queued real candidates, but the only way
  // to see them was a Telegram digest capped at 3 with no way to act -- executedFollows stayed 0
  // not because follows are broken, but because there was no admin tool to approve more than that.
  // These two routes are the missing tool; the human-review requirement itself is untouched --
  // approve-follows still requires the caller to supply the exact authorIds they reviewed.
  if(url.pathname==='/api/admin/marketing/x/follow-recommendations'){if(request.method!=='GET')return json({ok:false,error:'method_not_allowed'},405);return json({ok:true,recommendations:await listFollowRecommendations(env)});}
  if(url.pathname==='/api/admin/marketing/x/approve-follows'){if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);const body=await readJson(request);if(!body)return json({ok:false,error:'invalid_json'},400);const result=await approveFollowRecommendations(env,body.authorIds,{approvedBy:text(body.approvedBy)});return json(result,result.ok?200:422);}
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed'},405);
  if(url.pathname==='/api/admin/marketing/x/enqueue'){const body=await readJson(request);if(!body)return json({ok:false,error:'invalid_json'},400);const result=await enqueueMarketingPost(env,body);return json(result,result.ok?202:422);}
  if(url.pathname==='/api/admin/marketing/x/schedule-growth'){const scheduled=await scheduleAutomaticGrowthPost(env);return json(scheduled,scheduled.ok?200:422);}
  // 2026-09-13 (explicit CEO order to remove real duplicate posts caused by the cross-path
  // idempotency bug fixed alongside this endpoint). Deliberately requires the CEO's own exact,
  // already-known postId in the request body -- never lists, searches, or infers which post(s)
  // to remove. Real, irreversible action on a live public account: fails closed on any missing
  // or malformed id rather than guessing.
  if(url.pathname==='/api/admin/marketing/x/delete-post'){const body=await readJson(request);const postId=text(body?.postId);if(!postId)return json({ok:false,error:'X_POST_ID_REQUIRED'},400);const result=await deleteApprovedXPost(postId,env);return json(result,result.ok?200:422);}
  // 2026-09-16 (real CEO report: "Twitter no hay manera que mejore?... necesitamos seguidores ya"):
  // no file anywhere touched the X profile bio or pinned tweet -- a classic near-zero-conversion
  // cause for a brand-new account. Both routes require the CEO's own exact, already-approved text
  // or already-published postId, same fail-closed shape as delete-post above -- never generated or
  // selected automatically.
  if(url.pathname==='/api/admin/marketing/x/update-bio'){const body=await readJson(request);const bio=text(body?.bio);if(!bio)return json({ok:false,error:'X_PROFILE_BIO_REQUIRED'},400);const result=await updateXProfileBio(bio,env);return json(result,result.ok?200:422);}
  if(url.pathname==='/api/admin/marketing/x/pin-post'){const body=await readJson(request);const postId=text(body?.postId);if(!postId)return json({ok:false,error:'X_POST_ID_REQUIRED'},400);const result=await pinApprovedXPost(postId,env);return json(result,result.ok?200:422);}
  const result=await processMarketingQueue(env);return json(result,result.ok?200:502);
}

export async function runScheduledXMarketing(env={},options={}){
  let result;
  let growthCycle=null;
  if(!enabled(env.BETPRO_X_MARKETING_QUEUE_ENABLED))result={ok:true,processed:false,skipped:'x_marketing_queue_disabled'};
  else if(enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED)&&!credentialState(env).complete)result={ok:true,processed:false,skipped:'x_oauth_credentials_incomplete'};
  else{
    // 2026-09-17 (real finding: two independent automatic content schedulers were both wired into
    // the live cron path -- this one via worker.scheduled() on every tick, and x-growth-engine-v2.js's
    // scheduleFollowerGrowthPost directly on the same "* * * * *" default tick, both competing for
    // the SAME shared automaticDailyLimit/automaticPostsForDay cap in x-marketing-os.js). The v2
    // engine runs first each tick and has real event-driven content (VERIFIED_PIPELINE_PROOF), so
    // this scheduler's own automatic call is retired here to leave a single, coherent posting
    // strategy -- scheduleAutomaticGrowthPost stays fully intact and callable as a deliberate manual
    // action via the existing /api/admin/marketing/x/schedule-growth route, just never automatically.
    const processed=await processMarketingQueue(env,options);result={ok:processed.ok!==false,processed};
    // Active follower-acquisition pass: real search + scored replies (queued for human review,
    // never auto-published) + a bounded, human-review-only follow recommendation list (zero
    // external effect -- following is never executed automatically, per owner directive).
    // Internally rate-limited to at most once per BETPRO_X_GROWTH_CYCLE_INTERVAL_MINUTES
    // regardless of how often this cron handler itself runs (as frequently as every minute), so it
    // never spams the search endpoint.
    growthCycle=await runXGrowthCycle(env,options).catch(error=>({ok:false,ran:false,error:String(error?.message||error)}));
  }
  const status=await xMarketingPublicStatus(env,options),operationalNotification=await notifyXOperationalStatus(env,status,options);
  return{
    ...result,
    growthCycle,
    operationalNotification:{ok:operationalNotification.ok,notified:operationalNotification.notified===true,idempotent:operationalNotification.idempotent===true,skipped:operationalNotification.skipped||null,messageReceiptPresent:operationalNotification.messageId!==null&&operationalNotification.messageId!==undefined,chatReceiptPresent:operationalNotification.chatId!==null&&operationalNotification.chatId!==undefined,postId:operationalNotification.postId||null,error:operationalNotification.error||null}
  };
}

export{X_TELEGRAM_STATUS_KEY,credentialState,automaticPublications,publicationId,publicBlockers,xOperationalSignature,buildXOperationalTelegramMessage,notifyXOperationalStatus};
export default{handleXMarketingAdmin,handleXMarketingPublicStatus,runScheduledXMarketing,xMarketingReadiness,xMarketingPublicStatus};
