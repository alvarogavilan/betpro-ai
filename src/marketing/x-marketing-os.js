import { publishApprovedXPost, PROHIBITED_CLAIMS } from './x-controlled-publisher.js';

const QUEUE_KEY = 'betpro:marketing:x:queue:v1';
const ERROR_KEY = 'betpro:marketing:x:errors:v1';
const SUPPORTED_KINDS = new Set(['MATCH','GOAL','ODDS','PICK','THREAD','IMAGE','INSIGHT','REPLY']);
const MULTIBOOK_LANGUAGE = /(?:comparar\s+(?:operadores|bookmakers|casas)|consenso\s+(?:de\s+)?(?:mercado|bookmakers|casas|multibook)|varias\s+casas|otros?\s+bookmakers?)/i;
const AUTOMATIC_KINDS = new Set(['MATCH','ODDS','THREAD','INSIGHT']);
const AUTO_SLOTS = Object.freeze([9,13,18,21]);
const RECENT_DUPLICATE_WINDOW_MS = 21 * 24 * 60 * 60 * 1000;
const text = (value) => String(value ?? '').trim();
const enabled = (value) => value === true || text(value).toLowerCase() === 'true';

const GROWTH_CALENDAR = Object.freeze({
  0: Object.freeze({
    9:{content:'Domingo de revisión: un buen análisis separa resultado y proceso. Acertar no convierte un mal precio en una buena decisión.',evidenceReference:'betpro-bible:process-over-outcome:v1'},
    13:{content:'Antes del prepartido revisamos alineaciones, bajas, calendario, estilo y mercado. Si una pieza crítica no está verificada, no hay pick.',evidenceReference:'betpro-bible:prematch-checklist:v1'},
    18:{content:'El LIVE exige contexto, no solo marcador: ritmo, tiros de calidad, zonas de ataque, cambios, fatiga y precio actual.',evidenceReference:'betpro-bible:live-context:v1'},
    21:{content:'Cierre semanal: registramos cuota tomada, cierre, CLV, resultado e invalidaciones. El historial no se edita para quedar mejor.',evidenceReference:'betpro-bible:transparent-ledger:v1'},
  }),
  1: Object.freeze({
    9:{content:'Una cuota baja no garantiza un acierto. BetPro AI compara probabilidad implícita, precio justo, dispersión y riesgo antes de hablar de Value.',evidenceReference:'betpro-bible:market-value-discipline:v1'},
    13:{content:'Comenzamos la semana con un filtro claro: Bet365 verificable y fresca, evidencia completa, Value positivo y comité sin vetos.',evidenceReference:'betpro-bible:governed-pick-pipeline:v1'},
    18:{content:'Un movimiento de cuota puede informar, pero nunca sustituye la lectura deportiva. Precio y partido deben contar la misma historia.',evidenceReference:'betpro-bible:market-sporting-alignment:v1'},
    21:{content:'¿Mayor probabilidad o mayor margen de Value? No existe una respuesta aislada: importa cuánto pagas por cada escenario.',evidenceReference:'betpro-bible:probability-price-tradeoff:v1'},
  }),
  2: Object.freeze({
    9:{content:'La probabilidad implícita sale de la cuota; la probabilidad propia sale del modelo y la evidencia. El Value aparece solo cuando la diferencia es real.',evidenceReference:'betpro-bible:implied-vs-model-probability:v1'},
    13:{content:'Bet365 aporta el precio; la probabilidad nace del modelo deportivo independiente. Solo hablamos de Value cuando la diferencia es real, fresca y defendible.',evidenceReference:'betpro-bible:bet365-price-model-independence:v1'},
    18:{content:'En directo, una estadística aislada puede engañar. Importan la secuencia, la calidad de las ocasiones y si la tesis sigue vigente.',evidenceReference:'betpro-bible:live-sequence-quality:v1'},
    21:{content:'Un tipster profesional explica también por qué no entra: precio insuficiente, noticia contradictoria, mercado débil o riesgo desproporcionado.',evidenceReference:'betpro-bible:no-bet-discipline:v1'},
  }),
  3: Object.freeze({
    9:{content:'Precio justo no significa precio exacto. Es una estimación con incertidumbre; por eso usamos margen mínimo de entrada y sensibilidad.',evidenceReference:'betpro-bible:fair-price-uncertainty:v1'},
    13:{content:'La forma reciente necesita contexto: rivales, localía, expulsiones, carga de minutos y calidad de las ocasiones. El resultado solo no basta.',evidenceReference:'betpro-bible:contextual-form:v1'},
    18:{content:'En LIVE no perseguimos una cuota porque haya subido. Primero comprobamos si el partido cambió y después si el nuevo precio compensa.',evidenceReference:'betpro-bible:live-price-chasing:v1'},
    21:{content:'¿Qué dato te hace descartar antes una selección: alineación, precio, cansancio, árbitro o mercado? Nuestro comité puede vetar por cualquiera.',evidenceReference:'betpro-bible:committee-vetoes:v1'},
  }),
  4: Object.freeze({
    9:{content:'Una muestra histórica grande puede seguir siendo mala si mezcla competiciones, épocas o contextos distintos. Calidad antes que volumen.',evidenceReference:'betpro-bible:sample-quality:v1'},
    13:{content:'Las noticias de última hora solo cuentan cuando están verificadas y afectan a la tesis. El rumor no sustituye una fuente fiable.',evidenceReference:'betpro-bible:verified-news:v1'},
    18:{content:'Minuto, marcador y posesión no describen todo el LIVE. Añadimos tiros, áreas de ataque, balón parado, cambios y comportamiento del precio.',evidenceReference:'betpro-bible:live-multisignal:v1'},
    21:{content:'La mejor selección también puede perder. El estándar profesional es que la decisión fuera defendible con la información disponible.',evidenceReference:'betpro-bible:decision-quality:v1'},
  }),
  5: Object.freeze({
    9:{content:'Viernes de mercado: buscamos diferencias entre probabilidad estimada y precio, no emociones ni necesidad de publicar.',evidenceReference:'betpro-bible:value-not-volume:v1'},
    13:{content:'Una combinada multiplica cuotas y también errores de estimación. Cada pierna debe superar su propio filtro y la correlación debe revisarse.',evidenceReference:'betpro-bible:accumulator-governance:v1'},
    18:{content:'Cuando el mercado corrige contra nuestra tesis, no lo ignoramos. Revisamos información nueva, liquidez y si el precio todavía conserva Value.',evidenceReference:'betpro-bible:adverse-market-move:v1'},
    21:{content:'Publicar menos puede ser una ventaja. La disciplina de no forzar picks protege el método, el registro y a la comunidad.',evidenceReference:'betpro-bible:selectivity:v1'},
  }),
  6: Object.freeze({
    9:{content:'Sábado no significa más picks por obligación. Significa más partidos que filtrar con el mismo estándar de evidencia y precio.',evidenceReference:'betpro-bible:weekend-selectivity:v1'},
    13:{content:'Antes del inicio contrastamos once, estructura táctica, ausencias, motivación, descanso, árbitro y cuota Bet365 vigente.',evidenceReference:'betpro-bible:final-prematch-review:v1'},
    18:{content:'En LIVE, velocidad no es precipitación: estadísticas actuales, mercado fresco y tesis todavía válida. Si falta una pieza, no hay pick.',evidenceReference:'betpro-bible:live-integrity:v1'},
    21:{content:'Transparencia de tipster: precio de entrada, mínimo aceptable, riesgos, invalidaciones, cierre y resultado. Todo queda registrado.',evidenceReference:'betpro-bible:tipster-transparency:v1'},
  }),
});
const ENGAGEMENT_ENDINGS = Object.freeze([
  '',
  ' ¿Qué señal mirarías primero?',
  ' El método importa más que el ruido.',
  ' Cada decisión queda registrada para medirla después.',
]);

function nowIso(options = {}) { return text(options.now) || new Date().toISOString(); }
function identifier(prefix = 'x') { return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
function boundedNumber(value, fallback, min, max) { const n=Number(value); return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback; }
function automaticDailyLimit(env={}) { return boundedNumber(env.BETPRO_X_AUTOMATIC_DAILY_LIMIT,4,1,6); }
function automaticSpacingMs(env={}) { return boundedNumber(env.BETPRO_X_AUTOMATIC_MIN_SPACING_MINUTES,90,30,360)*60*1000; }
function oauthReady(env={}) { return ['BETPRO_X_CONSUMER_KEY','BETPRO_X_CONSUMER_SECRET','BETPRO_X_ACCESS_TOKEN','BETPRO_X_ACCESS_TOKEN_SECRET'].every(key=>Boolean(text(env[key]))); }
function madridParts(value) { const date=new Date(value); const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(date); const get=type=>parts.find(part=>part.type===type)?.value||''; return { date:`${get('year')}-${get('month')}-${get('day')}`,hour:Number(get('hour')) }; }
function madridDayIndex(date){ return new Date(`${date}T12:00:00.000Z`).getUTCDay(); }
function growthCycleIndex(date){ return Math.abs(Math.floor(Date.parse(`${date}T00:00:00.000Z`)/(7*24*60*60*1000)))%ENGAGEMENT_ENDINGS.length; }
// Secondary topical buckets used only when a caller opts into `extraVariety` (see
// hashtagsForContent below). Kept separate from the primary bucket/precedence so the default,
// widely depended-upon 2-tag output (primary topical + #BetProAI) never changes shape or value
// for existing callers -- this only ever ADDS a third, still keyword-driven and deterministic tag
// when there is real character budget for it, never at random and never claiming a "trend".
const SECONDARY_HASHTAG_BUCKETS = Object.freeze([
  { tag: '#PronosticosFutbol', pattern: /\b(?:pron[oó]sticos?|predicci[oó]n|previa)\b/ },
  { tag: '#ValueBetting', pattern: /\b(?:value|ev|expectativa)\b/ },
  { tag: '#DisciplinaDeportiva', pattern: /\b(?:proceso|disciplina|comit[eé]|veto)\b/ },
  { tag: '#EvidenciaVerificada', pattern: /\b(?:evidencia|verificad[oa]?|fuente)\b/ },
  { tag: '#FutbolAnalitica', pattern: /\b(?:modelo|probabilidad|estad[ií]stica|dato)\b/ }
]);
function hashtagsForContent(value='', options={}) {
  const content=text(value).toLowerCase();
  let topical='#AnalisisDeportivo';
  if (/\b(?:live|directo|minuto|marcador)\b/.test(content)) topical='#FutbolEnDirecto';
  else if (/\b(?:primera parte|descanso|gol|tiros?|xg)\b/.test(content)) topical='#EstadisticasFutbol';
  else if (/\b(?:bet365|cuota|value|precio|mercado)\b/.test(content)) topical='#ApuestasDeportivas';
  const tags=[topical,'#BetProAI'];
  if (options.extraVariety===true) {
    const extra=SECONDARY_HASHTAG_BUCKETS.find(bucket=>bucket.tag!==topical&&bucket.pattern.test(content));
    if (extra) {
      const budget=Number.isFinite(options.remainingChars)?options.remainingChars:280;
      const candidate=[topical,extra.tag,'#BetProAI'].join(' ');
      if (candidate.length<=budget) tags.splice(1,0,extra.tag);
    }
  }
  return tags;
}
function automaticTemplateFor(value,slot,env={}){
  const local=madridParts(value),day=madridDayIndex(local.date),base=GROWTH_CALENDAR[day]?.[slot],ending=ENGAGEMENT_ENDINGS[growthCycleIndex(local.date)]||'',cta=text(env.BETPRO_FREE_TELEGRAM_URL),suffix=cta?` Canal gratis: ${cta}`:'';
  if(!base)return null;
  const hashtags=hashtagsForContent(base.content);
  return{...base,content:`${base.content}${ending} ${hashtags.join(' ')}${suffix}`,hashtags,date:local.date,day,slot,cycle:growthCycleIndex(local.date)};
}
function postText(post={}) { return post.kind==='THREAD'?(post.parts||[]).join('\n'):text(post.content); }
function sameMadridDay(value,date) { try{return madridParts(value).date===date;}catch{return false;} }
function automaticPostsForDay(queue=[],date='') { return queue.filter(post=>post.approvalMode==='AUTOMATIC_POLICY'&&sameMadridDay(post.createdAt||post.scheduledFor,date)&&post.state!=='FAILED'); }
function latestAutomaticTime(queue=[]) { return Math.max(0,...queue.filter(post=>post.approvalMode==='AUTOMATIC_POLICY').map(post=>Date.parse(post.publishedAt||post.scheduledFor||post.createdAt||'')).filter(Number.isFinite)); }
function contentDuplicate(queue=[],input={},nowMs=Date.now()) { const candidate=(input.kind==='THREAD'?(input.parts||[]).join('\n'):text(input.content)).toLowerCase(); return Boolean(candidate)&&queue.some(post=>{const stamp=Date.parse(post.publishedAt||post.scheduledFor||post.createdAt||'');const recent=!Number.isFinite(stamp)||nowMs-stamp<=RECENT_DUPLICATE_WINDOW_MS;return recent&&postText(post).toLowerCase()===candidate&&post.state!=='FAILED';}); }
async function readJson(kv, key, fallback) { if (!kv || typeof kv.get !== 'function') return fallback; const raw = await kv.get(key); if (!raw) return fallback; try { return JSON.parse(raw); } catch { return fallback; } }
async function writeJson(kv, key, value) { if (!kv || typeof kv.put !== 'function') throw new Error('MARKETING_KV_REQUIRED'); await kv.put(key, JSON.stringify(value)); }
function automaticPolicy(env={},input={},queue=[],options={}) {
  const blockers=[]; const now=Date.parse(nowIso(options)); const local=madridParts(nowIso(options));
  if(!enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED)) blockers.push('X_AUTOMATIC_POLICY_DISABLED');
  if(!oauthReady(env)) blockers.push('X_OAUTH_CREDENTIALS_INCOMPLETE');
  if(!AUTOMATIC_KINDS.has(text(input.kind).toUpperCase())) blockers.push('X_AUTOMATIC_KIND_NOT_ALLOWED');
  if(!text(input.evidenceReference)) blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  const policyContent=text(input.content)||(input.parts||[]).join(' ');
  if(PROHIBITED_CLAIMS.test(policyContent)) blockers.push('X_PROHIBITED_MARKETING_CLAIM');
  if(MULTIBOOK_LANGUAGE.test(policyContent)) blockers.push('X_MULTIBOOK_LANGUAGE_PROHIBITED');
  if(contentDuplicate(queue,input,Number.isFinite(now)?now:Date.now())) blockers.push('X_DUPLICATE_CONTENT');
  if(automaticPostsForDay(queue,local.date).length>=automaticDailyLimit(env)) blockers.push('X_AUTOMATIC_DAILY_LIMIT_REACHED');
  const latest=latestAutomaticTime(queue); if(latest&&Number.isFinite(now)&&now-latest<automaticSpacingMs(env)) blockers.push('X_AUTOMATIC_MIN_SPACING_ACTIVE');
  return {ok:blockers.length===0,blockers:[...new Set(blockers)],reference:`betpro-x-automatic-policy:v2:${local.date}`,date:local.date};
}
export function buildMarketingPost(input = {}, options = {}) {
  const kind=text(input.kind).toUpperCase(),parts=Array.isArray(input.parts)?input.parts.map(text).filter(Boolean):[],content=text(input.content),shadowRecordId=text(input.shadowRecordId),blockers=[];
  if(!SUPPORTED_KINDS.has(kind))blockers.push('X_MARKETING_KIND_UNSUPPORTED');
  if(!content&&parts.length===0)blockers.push('X_MARKETING_CONTENT_REQUIRED');
  if(kind==='THREAD'&&parts.length<2)blockers.push('X_THREAD_REQUIRES_MULTIPLE_PARTS');
  if(kind!=='THREAD'&&content.length>280)blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  if(parts.some(part=>part.length>280))blockers.push('X_CHARACTER_LIMIT_EXCEEDED');
  const publicationText=content||parts.join(' ');
  if(MULTIBOOK_LANGUAGE.test(publicationText))blockers.push('X_MULTIBOOK_LANGUAGE_PROHIBITED');
  const replyToPostId=text(input.replyToPostId);
  if(kind==='REPLY'&&!replyToPostId)blockers.push('X_REPLY_TARGET_REQUIRED');
  if(kind==='REPLY'&&input.automaticPolicyRequested===true)blockers.push('X_REPLY_HUMAN_REVIEW_REQUIRED');
  if(!text(input.evidenceReference))blockers.push('EVIDENCE_REFERENCE_REQUIRED');
  if(kind==='PICK'&&!shadowRecordId)blockers.push('CANONICAL_SHADOW_RECORD_REQUIRED');
  const automatic=options.automaticPolicyApproved===true,human=input.humanReviewApproved===true;
  return {ok:blockers.length===0,blockers,post:{id:text(input.id)||identifier('xq'),kind,content,parts,imageUrl:text(input.imageUrl)||null,shadowRecordId:shadowRecordId||null,replyToPostId:replyToPostId||null,sourcePostUrl:text(input.sourcePostUrl)||null,sourceAuthor:text(input.sourceAuthor)||null,interactionReason:text(input.interactionReason)||null,evidenceReference:text(input.evidenceReference),approvalReference:human?text(input.approvalReference)||null:null,approvedBy:human?text(input.approvedBy)||null:null,humanReviewApproved:human,automaticPolicyApproved:automatic,automaticPolicyReference:automatic?text(options.automaticPolicyReference):null,approvalMode:automatic?'AUTOMATIC_POLICY':human?'HUMAN':null,state:automatic||human?'APPROVED_QUEUED':'PENDING_HUMAN_REVIEW',attempts:Number(input.attempts||0),maxAttempts:Math.max(1,Number(input.maxAttempts||3)),scheduledFor:text(input.scheduledFor)||nowIso(options),createdAt:nowIso(options),updatedAt:nowIso(options),externalEffectsExecuted:false}};
}
export async function enqueueMarketingPost(env = {}, input = {}, options = {}) { const kv=env.MARKETING_KV||env.LIVE_KV,queue=await readJson(kv,QUEUE_KEY,[]); let policy=null; if(input.automaticPolicyRequested===true){policy=automaticPolicy(env,input,queue,options);if(!policy.ok)return{ok:false,blockers:policy.blockers,automaticPolicy:true};} const built=buildMarketingPost(input,{...options,automaticPolicyApproved:Boolean(policy?.ok),automaticPolicyReference:policy?.reference}); if(!built.ok)return built;if(built.post.kind==='PICK'){const raw=await env?.LIVE_KV?.get?.(`betpro:shadow:picks:${built.post.shadowRecordId}`);if(!raw)return{ok:false,blockers:['CANONICAL_SHADOW_RECORD_NOT_FOUND']};} queue.push(built.post); await writeJson(kv,QUEUE_KEY,queue); return{ok:true,queued:built.post,queueDepth:queue.length,automaticPolicy:Boolean(policy?.ok)}; }
export async function listMarketingQueue(env = {}) { const queue=await readJson(env.MARKETING_KV||env.LIVE_KV,QUEUE_KEY,[]); return{ok:true,queue,queueDepth:queue.length}; }
async function appendError(env,record){const kv=env.MARKETING_KV||env.LIVE_KV,errors=await readJson(kv,ERROR_KEY,[]);errors.push(record);await writeJson(kv,ERROR_KEY,errors.slice(-100));}
function publicationRequest(post,content,replyToPostId=null){return{channel:'X',state:post.approvalMode==='AUTOMATIC_POLICY'?'PENDING_AUTOMATIC_POLICY':'PENDING_HUMAN_REVIEW',content,humanReviewApproved:post.humanReviewApproved===true,approvedBy:post.approvedBy,approvalReference:post.approvalReference,automaticPolicyApproved:post.automaticPolicyApproved===true,automaticPolicyReference:post.automaticPolicyReference,evidenceReference:post.evidenceReference,externalEffectsExecuted:false,replyToPostId};}
async function persistPickXReceipt(post={},result={},env={}){if(post.kind!=='PICK')return{ok:true,skipped:true};const id=text(post.shadowRecordId),kv=env?.LIVE_KV;if(!id||!kv?.get||!kv?.put)return{ok:false,error:'CANONICAL_SHADOW_STORE_REQUIRED'};const key=`betpro:shadow:picks:${id}`,raw=await kv.get(key);if(!raw)return{ok:false,error:'CANONICAL_SHADOW_RECORD_NOT_FOUND'};let record;try{record=JSON.parse(raw);}catch{return{ok:false,error:'CANONICAL_SHADOW_RECORD_INVALID'};}const receipt={ok:true,sent:true,channel:'X',postId:text(result.postId),publishedAt:nowIso(),approvalReference:post.approvalReference||null,evidenceReference:post.evidenceReference||null};record={...record,xPostId:receipt.postId,publicationDelivery:{...(record.publicationDelivery||{}),x:receipt},auditTrail:[...(Array.isArray(record.auditTrail)?record.auditTrail:[]),{event:'X_PICK_PUBLICATION_LINKED',at:receipt.publishedAt,postId:receipt.postId,externalEffectsExecuted:true}]};await kv.put(key,JSON.stringify(record));return{ok:true,receipt};}
async function publishThread(post,env,options={}){const results=[];let replyTo=null;for(const part of post.parts){const result=await publishApprovedXPost(publicationRequest(post,part,replyTo),env,options);results.push(result);if(!result.ok)return{ok:false,results};replyTo=result.postId;}return{ok:true,results,rootPostId:results[0]?.postId||null,approvalMode:post.approvalMode};}
export async function processMarketingQueue(env = {}, options = {}) { const kv=env.MARKETING_KV||env.LIVE_KV,queue=await readJson(kv,QUEUE_KEY,[]),now=new Date(nowIso(options)).getTime(); const index=queue.findIndex(post=>post.state==='APPROVED_QUEUED'&&new Date(post.scheduledFor).getTime()<=now); if(index<0)return{ok:true,processed:false,queueDepth:queue.length}; const post=queue[index];post.state='PUBLISHING';post.attempts+=1;post.updatedAt=nowIso(options);await writeJson(kv,QUEUE_KEY,queue); let result; try{result=post.kind==='THREAD'?await publishThread(post,env,options):await publishApprovedXPost(publicationRequest(post,post.content,post.replyToPostId),env,options);}catch(error){result={ok:false,blockers:['X_MARKETING_UNHANDLED_ERROR'],error:text(error?.message||error),externalEffectsExecuted:false};} post.updatedAt=nowIso(options); if(result.ok){const linked=await persistPickXReceipt(post,result,env);post.state=linked.ok?'PUBLISHED':'PUBLISHED_UNLINKED';post.externalEffectsExecuted=true;post.publishedAt=nowIso(options);post.result=result;post.canonicalLink=linked;}else{post.state=post.attempts>=post.maxAttempts?'FAILED':'APPROVED_QUEUED';post.lastError=result;await appendError(env,{postId:post.id,attempt:post.attempts,result,occurredAt:nowIso(options)});} queue[index]=post;await writeJson(kv,QUEUE_KEY,queue);return{ok:result.ok,processed:true,post,result,queueDepth:queue.length}; }
export async function scheduleAutomaticGrowthPost(env={},options={}) { if(!enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED))return{ok:true,scheduled:false,skipped:'x_automatic_policy_disabled'}; const now=nowIso(options),local=madridParts(now),slot=[...AUTO_SLOTS].reverse().find(hour=>hour<=local.hour); if(slot===undefined)return{ok:true,scheduled:false,skipped:'no_due_growth_slot'}; const id=`x-auto-${local.date}-${String(slot).padStart(2,'0')}`,queue=(await listMarketingQueue(env)).queue; if(queue.some(post=>post.id===id))return{ok:true,scheduled:false,idempotent:true,id}; const template=automaticTemplateFor(now,slot,env); if(!template)return{ok:false,scheduled:false,blockers:['X_GROWTH_TEMPLATE_REQUIRED']}; if(template.content.length>280)return{ok:false,scheduled:false,blockers:['X_CHARACTER_LIMIT_EXCEEDED']}; const result=await enqueueMarketingPost(env,{id,kind:'INSIGHT',content:template.content,evidenceReference:template.evidenceReference,automaticPolicyRequested:true,scheduledFor:now},{...options,now}); return{...result,scheduled:result.ok===true,slot,date:local.date,cycle:template.cycle}; }
export async function listMarketingErrors(env = {}) { const errors=await readJson(env.MARKETING_KV||env.LIVE_KV,ERROR_KEY,[]); return{ok:true,errors}; }
export { GROWTH_CALENDAR, ENGAGEMENT_ENDINGS, RECENT_DUPLICATE_WINDOW_MS, MULTIBOOK_LANGUAGE, automaticPolicy, automaticDailyLimit, automaticSpacingMs, madridParts, madridDayIndex, growthCycleIndex, hashtagsForContent, automaticTemplateFor, contentDuplicate };
export default { buildMarketingPost, enqueueMarketingPost, listMarketingQueue, processMarketingQueue, scheduleAutomaticGrowthPost, listMarketingErrors };
