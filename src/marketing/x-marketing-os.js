import { publishApprovedXPost, PROHIBITED_CLAIMS } from './x-controlled-publisher.js';

const QUEUE_KEY = 'betpro:marketing:x:queue:v1';
const ERROR_KEY = 'betpro:marketing:x:errors:v1';
const SUPPORTED_KINDS = new Set(['MATCH','GOAL','ODDS','PICK','THREAD','IMAGE','INSIGHT']);
const AUTOMATIC_KINDS = new Set(['MATCH','ODDS','THREAD','INSIGHT']);
const AUTO_SLOTS = Object.freeze([9,13,18,21]);
const text = (value) => String(value ?? '').trim();
const enabled = (value) => value === true || text(value).toLowerCase() === 'true';

function nowIso(options = {}) { return text(options.now) || new Date().toISOString(); }
function identifier(prefix = 'x') { return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function boundedNumber(value, fallback, min, max) { const n=Number(value); return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback; }
function automaticDailyLimit(env={}) { return boundedNumber(env.BETPRO_X_AUTOMATIC_DAILY_LIMIT,4,1,6); }
function automaticSpacingMs(env={}) { return boundedNumber(env.BETPRO_X_AUTOMATIC_MIN_SPACING_MINUTES,90,30,360)*60*1000; }
function oauthReady(env={}) { return ['BETPRO_X_CONSUMER_KEY','BETPRO_X_CONSUMER_SECRET','BETPRO_X_ACCESS_TOKEN','BETPRO_X_ACCESS_TOKEN_SECRET'].every(key=>Boolean(text(env[key]))); }

function madridParts(value) {
  const date=new Date(value);
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(date);
  const get=type=>parts.find(part=>part.type===type)?.value||'';
  return { date:`${get('year')}-${get('month')}-${get('day')}`,hour:Number(get('hour')) };
}
function postText(post={}) { return post.kind==='THREAD'?(post.parts||[]).join('\n'):text(post.content); }
function sameMadridDay(value,date) { try{return madridParts(value).date===date;}catch{return false;} }
function automaticPostsForDay(queue=[],date='') { return queue.filter(post=>post.approvalMode==='AUTOMATIC_POLICY'&&sameMadridDay(post.createdAt||post.scheduledFor,date)&&post.state!=='FAILED'); }
function latestAutomaticTime(queue=[]) { return Math.max(0,...queue.filter(post=>post.approvalMode==='AUTOMATIC_POLICY').map(post=>Date.parse(post.publishedAt||post.scheduledFor||post.createdAt||'')).filter(Number.isFinite)); }
function contentDuplicate(queue=[],input={}) { const candidate=(input.kind==='THREAD'?(input.parts||[]).join('\n'):text(input.content)).toLowerCase(); return Boolean(candidate)&&queue.some(post=>postText(post).toLowerCase()===candidate&&post.state!=='FAILED'); }

async function readJson(kv, key, fallback) {
  if (!kv || typeof kv.get !== 'function') return fallback;
  const raw = await kv.get(key);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}
async function writeJson(kv, key, value) {
  if (!kv || typeof kv.put !== 'function') throw new Error('MARKETING_KV_REQUIRED');
  await kv.put(key, JSON.stringify(value));
}

function automaticPolicy(env={},input={},queue=[],options={}) {
  const blockers=[];
  const now=Date.parse(nowIso(options));
  const local=madridParts(nowIso(options));
  if(!enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED)) blockers.push('X_AUTOMATIC_POLICY_DISABLED');
  if(!oauthReady(env)) blockers.push('X_OAUTH_CREDENTIALS_INCOMPLETE');
  if(!AUTOMATIC_KINDS.has(text(input.kind).toUpperCase())) blockers.push('X_AUTOMATIC_KIND_NOT_ALLOWED');
  if(!text(input.evidenceReference)) blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  if(PROHIBITED_CLAIMS.test(text(input.content)||(input.parts||[]).join(' '))) blockers.push('X_PROHIBITED_MARKETING_CLAIM');
  if(contentDuplicate(queue,input)) blockers.push('X_DUPLICATE_CONTENT');
  if(automaticPostsForDay(queue,local.date).length>=automaticDailyLimit(env)) blockers.push('X_AUTOMATIC_DAILY_LIMIT_REACHED');
  const latest=latestAutomaticTime(queue);
  if(latest&&Number.isFinite(now)&&now-latest<automaticSpacingMs(env)) blockers.push('X_AUTOMATIC_MIN_SPACING_ACTIVE');
  return {ok:blockers.length===0,blockers:[...new Set(blockers)],reference:`betpro-x-automatic-policy:v1:${local.date}`,date:local.date};
}

export function buildMarketingPost(input = {}, options = {}) {
  const kind = text(input.kind).toUpperCase();
  const parts = Array.isArray(input.parts) ? input.parts.map(text).filter(Boolean) : [];
  const content = text(input.content);
  const blockers = [];
  if (!SUPPORTED_KINDS.has(kind)) blockers.push('X_MARKETING_KIND_UNSUPPORTED');
  if (!content && parts.length === 0) blockers.push('X_MARKETING_CONTENT_REQUIRED');
  if (kind === 'THREAD' && parts.length < 2) blockers.push('X_THREAD_REQUIRES_MULTIPLE_PARTS');
  if (kind !== 'THREAD' && content.length > 280) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  if (parts.some((part) => part.length > 280)) blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  if (!text(input.evidenceReference)) blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  const automatic=options.automaticPolicyApproved===true;
  const human=input.humanReviewApproved===true;
  return {
    ok: blockers.length === 0,
    blockers,
    post: {
      id: text(input.id) || identifier('xq'), kind, content, parts,
      imageUrl: text(input.imageUrl) || null,
      evidenceReference: text(input.evidenceReference),
      approvalReference: human?text(input.approvalReference)||null:null,
      approvedBy: human?text(input.approvedBy)||null:null,
      humanReviewApproved: human,
      automaticPolicyApproved: automatic,
      automaticPolicyReference: automatic?text(options.automaticPolicyReference):null,
      approvalMode: automatic?'AUTOMATIC_POLICY':human?'HUMAN':null,
      state: automatic||human?'APPROVED_QUEUED':'PENDING_HUMAN_REVIEW',
      attempts: Number(input.attempts || 0),
      maxAttempts: Math.max(1, Number(input.maxAttempts || 3)),
      scheduledFor: text(input.scheduledFor) || nowIso(options),
      createdAt: nowIso(options), updatedAt: nowIso(options), externalEffectsExecuted: false
    }
  };
}

export async function enqueueMarketingPost(env = {}, input = {}, options = {}) {
  const kv=env.MARKETING_KV||env.LIVE_KV;
  const queue=await readJson(kv,QUEUE_KEY,[]);
  let policy=null;
  if(input.automaticPolicyRequested===true){ policy=automaticPolicy(env,input,queue,options); if(!policy.ok)return{ok:false,blockers:policy.blockers,automaticPolicy:true}; }
  const built=buildMarketingPost(input,{...options,automaticPolicyApproved:Boolean(policy?.ok),automaticPolicyReference:policy?.reference});
  if(!built.ok)return built;
  queue.push(built.post);
  await writeJson(kv,QUEUE_KEY,queue);
  return{ok:true,queued:built.post,queueDepth:queue.length,automaticPolicy:Boolean(policy?.ok)};
}

export async function listMarketingQueue(env = {}) { const queue=await readJson(env.MARKETING_KV||env.LIVE_KV,QUEUE_KEY,[]); return{ok:true,queue,queueDepth:queue.length}; }
async function appendError(env,record){const kv=env.MARKETING_KV||env.LIVE_KV,errors=await readJson(kv,ERROR_KEY,[]);errors.push(record);await writeJson(kv,ERROR_KEY,errors.slice(-100));}
function publicationRequest(post,content,replyToPostId=null){return{channel:'X',state:post.approvalMode==='AUTOMATIC_POLICY'?'PENDING_AUTOMATIC_POLICY':'PENDING_HUMAN_REVIEW',content,humanReviewApproved:post.humanReviewApproved===true,approvedBy:post.approvedBy,approvalReference:post.approvalReference,automaticPolicyApproved:post.automaticPolicyApproved===true,automaticPolicyReference:post.automaticPolicyReference,evidenceReference:post.evidenceReference,externalEffectsExecuted:false,replyToPostId};}
async function publishThread(post,env,options={}){const results=[];let replyTo=null;for(const part of post.parts){const result=await publishApprovedXPost(publicationRequest(post,part,replyTo),env,options);results.push(result);if(!result.ok)return{ok:false,results};replyTo=result.postId;}return{ok:true,results,rootPostId:results[0]?.postId||null,approvalMode:post.approvalMode};}

export async function processMarketingQueue(env = {}, options = {}) {
  const kv=env.MARKETING_KV||env.LIVE_KV,queue=await readJson(kv,QUEUE_KEY,[]),now=new Date(nowIso(options)).getTime();
  const index=queue.findIndex(post=>post.state==='APPROVED_QUEUED'&&new Date(post.scheduledFor).getTime()<=now);
  if(index<0)return{ok:true,processed:false,queueDepth:queue.length};
  const post=queue[index];post.state='PUBLISHING';post.attempts+=1;post.updatedAt=nowIso(options);await writeJson(kv,QUEUE_KEY,queue);
  let result;
  try{result=post.kind==='THREAD'?await publishThread(post,env,options):await publishApprovedXPost(publicationRequest(post,post.content),env,options);}catch(error){result={ok:false,blockers:['X_MARKETING_UNHANDLED_ERROR'],error:text(error?.message||error),externalEffectsExecuted:false};}
  post.updatedAt=nowIso(options);
  if(result.ok){post.state='PUBLISHED';post.externalEffectsExecuted=true;post.publishedAt=nowIso(options);post.result=result;}else{post.state=post.attempts>=post.maxAttempts?'FAILED':'APPROVED_QUEUED';post.lastError=result;await appendError(env,{postId:post.id,attempt:post.attempts,result,occurredAt:nowIso(options)});}
  queue[index]=post;await writeJson(kv,QUEUE_KEY,queue);return{ok:result.ok,processed:true,post,result,queueDepth:queue.length};
}

const AUTO_TEMPLATES=Object.freeze({
  9:{content:'Una cuota baja no significa una apuesta segura. BetPro AI compara probabilidad implícita, precio justo, dispersión y riesgo antes de hablar de Value.',evidenceReference:'betpro-bible:market-value-discipline:v1'},
  13:{content:'Nuestro estándar: Bet365 verificable, varias casas, evidencia deportiva, contexto de última hora, Value positivo, comité y revisión humana antes de publicar un pick.',evidenceReference:'betpro-bible:governed-pick-pipeline:v1'},
  18:{content:'En LIVE, velocidad no es precipitación: estadísticas actuales, mercado fresco y tesis todavía válida. Si falta una pieza, no hay pick.',evidenceReference:'betpro-bible:live-integrity:v1'},
  21:{content:'Transparencia de tipster: registrar precio de entrada, precio mínimo aceptable, riesgo, invalidaciones y resultado. Sin borrar errores y sin promesas garantizadas.',evidenceReference:'betpro-bible:tipster-transparency:v1'}
});
export async function scheduleAutomaticGrowthPost(env={},options={}){
  if(!enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED))return{ok:true,scheduled:false,skipped:'x_automatic_policy_disabled'};
  const now=nowIso(options),local=madridParts(now),slot=[...AUTO_SLOTS].reverse().find(hour=>hour<=local.hour);
  if(slot===undefined)return{ok:true,scheduled:false,skipped:'no_due_growth_slot'};
  const id=`x-auto-${local.date}-${String(slot).padStart(2,'0')}`;
  const queue=(await listMarketingQueue(env)).queue;
  if(queue.some(post=>post.id===id))return{ok:true,scheduled:false,idempotent:true,id};
  const template=AUTO_TEMPLATES[slot],cta=text(env.BETPRO_FREE_TELEGRAM_URL),suffix=cta?` Canal gratis: ${cta}`:'';
  const content=`${template.content}${suffix}`;
  if(content.length>280)return{ok:false,scheduled:false,blockers:['X_CHARACTER_LIMIT_EXCEEDED']};
  const result=await enqueueMarketingPost(env,{id,kind:'INSIGHT',content,evidenceReference:template.evidenceReference,automaticPolicyRequested:true,scheduledFor:now},{...options,now});
  return{...result,scheduled:result.ok===true,slot,date:local.date};
}

export async function listMarketingErrors(env = {}) { const errors=await readJson(env.MARKETING_KV||env.LIVE_KV,ERROR_KEY,[]); return{ok:true,errors}; }
export { automaticPolicy, automaticDailyLimit, automaticSpacingMs, madridParts };
export default { buildMarketingPost, enqueueMarketingPost, listMarketingQueue, processMarketingQueue, scheduleAutomaticGrowthPost, listMarketingErrors };