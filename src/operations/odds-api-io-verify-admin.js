import adapter from '../ingestion/odds-api-io-bet365-adapter.js';

const { BASE_URL, insidePrematchWindow, normalizeCatalogEvent, eventLimit, normalizeMoneyline, providerStatus } = adapter;
const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };
const MAX_CAPABILITY_PROBE_EVENTS = 12;
const MAX_RATE_LIMIT_RETRIES = 0;
const DEFAULT_RATE_LIMIT_DELAY_MS = 30_000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 15 * 60 * 1000;
const MAX_RATE_LIMIT_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const RATE_LIMIT_COOLDOWN_KEY = 'provider:odds-api-io:verify-cooldown:v1';

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function json(body,status=200){ return new Response(JSON.stringify(body),{ status, headers:JSON_HEADERS }); }
function tokenFrom(request){ const bearer=text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token')); }
function sameText(left,right){ const a=text(left),b=text(right); if(!a||!b||a.length!==b.length) return false; let mismatch=0; for(let i=0;i<a.length;i++) mismatch|=a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }
function explicitTrue(value){ return value===true||value===1||text(String(value??'')).toLowerCase()==='true'; }
function sleep(ms){ return new Promise(resolve=>setTimeout(resolve,ms)); }
function rateLimited(error){ return Number(error?.status)===429 || /429|rate/i.test(String(error?.message||error)); }
function retryDelay(env={},attempt=0){ const configured=Number(env.BETPRO_ODDS_API_IO_VERIFY_RETRY_DELAY_MS); const base=Number.isFinite(configured)&&configured>=0?configured:DEFAULT_RATE_LIMIT_DELAY_MS; return Math.min(65_000,base*Math.max(1,attempt+1)); }
function cooldownDuration(env={}){ const configured=Number(env.BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS); return Number.isFinite(configured)&&configured>=0?Math.min(MAX_RATE_LIMIT_COOLDOWN_MS,configured):DEFAULT_RATE_LIMIT_COOLDOWN_MS; }
function store(env={}){ return env.LIVE_KV || env.BETPRO_MEMORY || null; }
function responseHeader(response,name){ try{return text(response?.headers?.get?.(name));}catch{return ''; } }
function safeErrorDetail(body){ return text(body?.error||body?.message).slice(0,200)||null; }
function parseResetMs(value){ const raw=text(value); if(!raw)return null; const numeric=Number(raw); if(Number.isFinite(numeric))return numeric>1e12?numeric:numeric*1000; const parsed=Date.parse(raw); return Number.isFinite(parsed)?parsed:null; }
function parseRetryAfterMs(value,nowMs=Date.now()){ const raw=text(value); if(!raw)return null; const seconds=Number(raw); if(Number.isFinite(seconds)&&seconds>=0)return nowMs+seconds*1000; const parsed=Date.parse(raw); return Number.isFinite(parsed)?parsed:null; }
function rateLimitMetadata(response,body){ const resetMs=parseResetMs(responseHeader(response,'x-ratelimit-reset')); return { limit:responseHeader(response,'x-ratelimit-limit')||null,remaining:responseHeader(response,'x-ratelimit-remaining')||null,reset:resetMs===null?null:new Date(resetMs).toISOString(),retryAfter:responseHeader(response,'retry-after')||null,detail:safeErrorDetail(body) }; }
function cooldownTarget(env={},nowMs=Date.now(),rateLimit={}){ const resetMs=parseResetMs(rateLimit?.reset); if(Number.isFinite(resetMs)&&resetMs>nowMs)return{untilMs:Math.min(resetMs,nowMs+MAX_RATE_LIMIT_COOLDOWN_MS),source:'x-ratelimit-reset'}; const retryAfterMs=parseRetryAfterMs(rateLimit?.retryAfter,nowMs); if(Number.isFinite(retryAfterMs)&&retryAfterMs>nowMs)return{untilMs:Math.min(retryAfterMs,nowMs+MAX_RATE_LIMIT_COOLDOWN_MS),source:'retry-after'}; return{untilMs:nowMs+cooldownDuration(env),source:'configured-fallback'}; }
function apiUrl(path,params={}){ const url=new URL(`${BASE_URL}${path}`); for(const [name,value] of Object.entries(params))if(value!==undefined&&value!==null&&value!=='')url.searchParams.set(name,value); return url.toString(); }
async function fetchJson(url,fetchImpl=fetch){ const response=await fetchImpl(url,{headers:{accept:'application/json'}}); let body=null,invalid=false; try{body=await response.json();}catch{invalid=true;} if(!response?.ok){ const error=new Error(`odds_api_io_http_${response?.status||'unknown'}`); error.status=Number(response?.status||0)||null; if(error.status===429)error.rateLimit=rateLimitMetadata(response,body); throw error; } if(invalid)throw new Error('odds_api_io_invalid_json'); return body; }
function deferredRateLimitGate(provider,cooldown,error='ODDS_API_IO_RATE_LIMITED',detail='The diagnostic deep probe is deferred. The governed pipeline must still provide a fresh Bet365 quote before probability, Value, committee or human review.'){
  return { ok:true,pipelineGateOpen:true,capabilityConfirmed:false,deferred:true,provider,access:{keyAccepted:null,bet365Returned:false,deepProbeExecuted:true,pipelineOwnsQuoteVerification:true,verificationDeferred:true,deferredReason:'RATE_LIMIT',footballPrematchEvents:null,eventsExamined:0,probeLimit:MAX_CAPABILITY_PROBE_EVENTS,sampledEventIds:[],rateLimitRetries:0,quotesReturned:0,latestQuoteAt:null},sample:[],error,detail,cooldown };
}
function pipelineGateAccess(cooldown=null){
  return { keyAccepted:null,bet365Returned:null,deepProbeExecuted:false,pipelineOwnsQuoteVerification:true,candidateBlockedWithoutFreshBet365Quote:true,cooldownActive:Boolean(cooldown) };
}

function selectCapabilityProbeEvents(events=[],limit=MAX_CAPABILITY_PROBE_EVENTS){
  if(events.length<=limit) return events.slice();
  const selected=[],seen=new Set();
  for(let index=0;index<limit;index++){ const position=Math.round(index*(events.length-1)/(limit-1)),event=events[position],key=text(event?.id)||String(position); if(event&&!seen.has(key)){ selected.push(event); seen.add(key); } }
  return selected;
}
async function readCooldown(env={},nowMs=Date.now()){ const kv=store(env); if(!kv?.get)return null; try{ const raw=await kv.get(RATE_LIMIT_COOLDOWN_KEY),parsed=raw?JSON.parse(raw):null,untilMs=Date.parse(parsed?.until||''); if(!Number.isFinite(untilMs)||untilMs<=nowMs)return null; return{...parsed,until:new Date(untilMs).toISOString(),remainingMs:untilMs-nowMs,reason:'ODDS_API_IO_RATE_LIMITED'}; }catch{return null;} }
async function writeCooldown(env={},nowMs=Date.now(),rateLimit={}){ const kv=store(env),target=cooldownTarget(env,nowMs,rateLimit),durationMs=Math.max(1000,target.untilMs-nowMs),stored={until:new Date(target.untilMs).toISOString(),reason:'ODDS_API_IO_RATE_LIMITED',source:target.source,limit:text(rateLimit?.limit)||null,remaining:text(rateLimit?.remaining)||null,reset:text(rateLimit?.reset)||null,retryAfter:text(rateLimit?.retryAfter)||null,detail:text(rateLimit?.detail).slice(0,200)||null}; if(kv?.put){try{await kv.put(RATE_LIMIT_COOLDOWN_KEY,JSON.stringify(stored),{expirationTtl:Math.max(60,Math.ceil(durationMs/1000))});}catch{}} return{...stored,remainingMs:durationMs}; }
async function clearCooldown(env={}){ const kv=store(env); if(kv?.delete){try{await kv.delete(RATE_LIMIT_COOLDOWN_KEY);}catch{}} }
async function fetchCapabilityEvents(env={},fetchImpl=fetch,nowMs=Date.now()){ const apiKey=text(env.BETPRO_ODDS_API_IO_KEY),payload=await fetchJson(apiUrl('/events',{apiKey,sport:'football',status:'pending',limit:eventLimit(env)}),fetchImpl); if(!Array.isArray(payload))throw new Error('odds_api_io_invalid_events_response'); return payload.filter(event=>insidePrematchWindow(event,nowMs)).map(normalizeCatalogEvent); }
async function fetchCapabilityReference(env={},event={},fetchImpl=fetch){ return fetchJson(apiUrl('/odds',{apiKey:text(env.BETPRO_ODDS_API_IO_KEY),eventId:event.id,bookmakers:'Bet365'}),fetchImpl); }
async function boundedCapabilityProbe(env={},fetchImpl=fetch,nowMs=Date.now()){ const events=await fetchCapabilityEvents(env,fetchImpl,nowMs),sampled=selectCapabilityProbeEvents(events),quotes=[]; let examined=0; for(const event of sampled){examined++;const payload=await fetchCapabilityReference(env,event,fetchImpl),normalized=normalizeMoneyline(event,payload,nowMs);quotes.push(...normalized.map(quote=>({eventId:event.id,startsAt:event.startsAt,homeTeam:event.homeTeam,awayTeam:event.awayTeam,market:quote.market,selection:quote.selection,decimalOdd:quote.decimalOdd,bookmaker:quote.bookmaker,timestamp:quote.timestamp})));if(normalized.some(quote=>quote.bookmaker==='Bet365'))break;} return{events,quotes,examined,sampledEventIds:sampled.map(event=>event.id)}; }
async function probeWithRateLimitRetry(env={},fetchImpl=fetch,nowMs=Date.now()){ let retries=0; while(true){try{return{...(await boundedCapabilityProbe(env,fetchImpl,nowMs)),rateLimitRetries:retries};}catch(error){if(!rateLimited(error)||retries>=MAX_RATE_LIMIT_RETRIES)throw error;await sleep(retryDelay(env,retries));retries++;}} }
async function deepProbeRequested(request){ const url=new URL(request.url); if(explicitTrue(url.searchParams.get('deepProbe'))||explicitTrue(request.headers.get('x-betpro-deep-probe')))return true; try{const body=await request.clone().json();return explicitTrue(body?.deepProbe);}catch{return false;} }

export async function handleOddsApiIoVerifyAdmin(request, env={}){
  const safety={dryRun:true,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false};
  if(request.method!=='POST')return json({ok:false,error:'method_not_allowed',safety},405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN))return json({ok:false,error:'unauthorized',safety},401);
  const status=providerStatus(env);
  if(!status.configured)return json({ok:false,pipelineGateOpen:false,capabilityConfirmed:false,deferred:false,error:'provider_not_configured',provider:status,safety},424);
  const activeCooldown=await readCooldown(env),deepProbe=await deepProbeRequested(request);
  if(!deepProbe){
    return json({ok:true,pipelineGateOpen:true,capabilityConfirmed:false,deferred:true,provider:status,access:pipelineGateAccess(activeCooldown),warning:activeCooldown?'ODDS_API_IO_RATE_LIMIT_COOLDOWN_ACTIVE':null,cooldown:activeCooldown,enforcement:{bet365Mandatory:true,verifiedBy:'readiness_pipeline',candidateBlockedWithoutFreshBet365Quote:true},safety});
  }
  if(activeCooldown)return json({...deferredRateLimitGate(status,activeCooldown,'ODDS_API_IO_RATE_LIMIT_COOLDOWN'),safety},200);
  try{
    const probe=await probeWithRateLimitRetry(env),timestamps=probe.quotes.map(q=>Date.parse(q.timestamp)).filter(Number.isFinite),bet365Returned=probe.quotes.some(q=>q.bookmaker==='Bet365');
    if(bet365Returned)await clearCooldown(env);
    return json({ok:bet365Returned,pipelineGateOpen:bet365Returned,capabilityConfirmed:bet365Returned,deferred:false,provider:status,access:{keyAccepted:true,bet365Returned,deepProbeExecuted:true,pipelineOwnsQuoteVerification:false,verificationDeferred:false,footballPrematchEvents:probe.events.length,eventsExamined:probe.examined,probeLimit:MAX_CAPABILITY_PROBE_EVENTS,sampledEventIds:probe.sampledEventIds,rateLimitRetries:probe.rateLimitRetries,quotesReturned:probe.quotes.length,latestQuoteAt:timestamps.length?new Date(Math.max(...timestamps)).toISOString():null},sample:probe.quotes.slice(0,6),error:bet365Returned?null:'BET365_NOT_RETURNED_IN_BOUNDED_PROBE',safety},bet365Returned?200:424);
  }catch(error){
    const message=String(error?.message||error),auth=/401|403|auth/i.test(message),rate=rateLimited(error);
    if(rate){const cooldown=await writeCooldown(env,Date.now(),error?.rateLimit||{});return json({...deferredRateLimitGate(status,cooldown,'ODDS_API_IO_RATE_LIMITED',message.replace(/[a-f0-9]{24,}/ig,'[REDACTED]')),safety},200);}
    return json({ok:false,pipelineGateOpen:false,capabilityConfirmed:false,deferred:false,error:auth?'ODDS_API_IO_AUTH_OR_PLAN_DENIED':'ODDS_API_IO_VERIFY_FAILED',detail:message.replace(/[a-f0-9]{24,}/ig,'[REDACTED]'),provider:status,safety},auth?403:424);
  }
}

export { MAX_CAPABILITY_PROBE_EVENTS,MAX_RATE_LIMIT_RETRIES,DEFAULT_RATE_LIMIT_DELAY_MS,DEFAULT_RATE_LIMIT_COOLDOWN_MS,MAX_RATE_LIMIT_COOLDOWN_MS,RATE_LIMIT_COOLDOWN_KEY,selectCapabilityProbeEvents,boundedCapabilityProbe,probeWithRateLimitRetry,retryDelay,cooldownDuration,parseResetMs,parseRetryAfterMs,rateLimitMetadata,cooldownTarget,readCooldown,writeCooldown,deferredRateLimitGate,pipelineGateAccess,deepProbeRequested };