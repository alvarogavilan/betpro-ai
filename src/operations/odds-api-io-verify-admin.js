import adapter from '../ingestion/odds-api-io-bet365-adapter.js';

const { fetchBet365PrematchEvents, fetchBet365Reference, normalizeMoneyline, providerStatus } = adapter;
const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };
const MAX_CAPABILITY_PROBE_EVENTS = 12;
const MAX_RATE_LIMIT_RETRIES = 2;
const DEFAULT_RATE_LIMIT_DELAY_MS = 30_000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 15 * 60 * 1000;
const RATE_LIMIT_COOLDOWN_KEY = 'provider:odds-api-io:verify-cooldown:v1';

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function json(body,status=200){ return new Response(JSON.stringify(body),{ status, headers:JSON_HEADERS }); }
function tokenFrom(request){ const bearer=text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token')); }
function sameText(left,right){ const a=text(left),b=text(right); if(!a||!b||a.length!==b.length) return false; let mismatch=0; for(let i=0;i<a.length;i++) mismatch|=a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }
function explicitTrue(value){ return value===true||value===1||text(String(value??'')).toLowerCase()==='true'; }
function sleep(ms){ return new Promise(resolve=>setTimeout(resolve,ms)); }
function rateLimited(error){ return /429|rate/i.test(String(error?.message||error)); }
function retryDelay(env={},attempt=0){ const configured=Number(env.BETPRO_ODDS_API_IO_VERIFY_RETRY_DELAY_MS); const base=Number.isFinite(configured)&&configured>=0?configured:DEFAULT_RATE_LIMIT_DELAY_MS; return Math.min(65_000,base*Math.max(1,attempt+1)); }
function cooldownDuration(env={}){ const configured=Number(env.BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS); return Number.isFinite(configured)&&configured>=0?Math.min(6*60*60*1000,configured):DEFAULT_RATE_LIMIT_COOLDOWN_MS; }
function store(env={}){ return env.LIVE_KV || env.BETPRO_MEMORY || null; }

function selectCapabilityProbeEvents(events=[],limit=MAX_CAPABILITY_PROBE_EVENTS){
  if(events.length<=limit) return events.slice();
  const selected=[];
  const seen=new Set();
  for(let index=0;index<limit;index++){
    const position=Math.round(index*(events.length-1)/(limit-1));
    const event=events[position];
    const key=text(event?.id)||String(position);
    if(event&&!seen.has(key)){ selected.push(event); seen.add(key); }
  }
  return selected;
}

async function readCooldown(env={},nowMs=Date.now()){
  const kv=store(env);
  if(!kv?.get) return null;
  try{
    const raw=await kv.get(RATE_LIMIT_COOLDOWN_KEY);
    const parsed=raw?JSON.parse(raw):null;
    const untilMs=Date.parse(parsed?.until||'');
    if(!Number.isFinite(untilMs)||untilMs<=nowMs) return null;
    return { until:new Date(untilMs).toISOString(),remainingMs:untilMs-nowMs,reason:'ODDS_API_IO_RATE_LIMITED' };
  }catch(_){ return null; }
}

async function writeCooldown(env={},nowMs=Date.now()){
  const kv=store(env);
  const durationMs=cooldownDuration(env);
  const until=new Date(nowMs+durationMs).toISOString();
  if(kv?.put){
    try{ await kv.put(RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({ until,reason:'ODDS_API_IO_RATE_LIMITED' }),{ expirationTtl:Math.max(60,Math.ceil(durationMs/1000)) }); }catch(_){}
  }
  return { until,remainingMs:durationMs,reason:'ODDS_API_IO_RATE_LIMITED' };
}

async function clearCooldown(env={}){
  const kv=store(env);
  if(kv?.delete){ try{ await kv.delete(RATE_LIMIT_COOLDOWN_KEY); }catch(_){} }
}

async function boundedCapabilityProbe(env={}){
  const events=await fetchBet365PrematchEvents(env);
  const sampled=selectCapabilityProbeEvents(events);
  const quotes=[];
  let examined=0;
  for(const event of sampled){
    examined++;
    const { payload }=await fetchBet365Reference(text(env.BETPRO_ODDS_API_IO_KEY),event);
    const normalized=normalizeMoneyline(event,payload);
    quotes.push(...normalized.map(quote=>({ eventId:event.id,startsAt:event.startsAt,homeTeam:event.homeTeam,awayTeam:event.awayTeam,market:quote.market,selection:quote.selection,decimalOdd:quote.decimalOdd,bookmaker:quote.bookmaker,timestamp:quote.timestamp })));
    if(normalized.some(quote=>quote.bookmaker==='Bet365')) break;
  }
  return { events,quotes,examined,sampledEventIds:sampled.map(event=>event.id) };
}

async function probeWithRateLimitRetry(env={}){
  let retries=0;
  while(true){
    try{ return { ...(await boundedCapabilityProbe(env)),rateLimitRetries:retries }; }
    catch(error){
      if(!rateLimited(error)||retries>=MAX_RATE_LIMIT_RETRIES) throw error;
      await sleep(retryDelay(env,retries));
      retries++;
    }
  }
}

async function deepProbeRequested(request){
  const url=new URL(request.url);
  if(explicitTrue(url.searchParams.get('deepProbe'))||explicitTrue(request.headers.get('x-betpro-deep-probe'))) return true;
  try{ const body=await request.clone().json(); return explicitTrue(body?.deepProbe); }catch(_){ return false; }
}

function pipelineGateAccess(cooldown=null){
  return {
    keyAccepted:null,
    bet365Returned:null,
    deepProbeExecuted:false,
    pipelineOwnsQuoteVerification:true,
    candidateBlockedWithoutFreshBet365Quote:true,
    cooldownActive:Boolean(cooldown)
  };
}

export async function handleOddsApiIoVerifyAdmin(request, env={}){
  const safety={ dryRun:true, publish:false, telegram:false, x:false, betting:false, payments:false, externalEffectsExecuted:false };
  if(request.method!=='POST') return json({ ok:false,error:'method_not_allowed',safety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety },401);
  const status=providerStatus(env);
  if(!status.configured) return json({ ok:false,error:'provider_not_configured',provider:status,safety },424);
  const activeCooldown=await readCooldown(env);
  const deepProbe=await deepProbeRequested(request);
  if(!deepProbe){
    return json({
      ok:true,
      pipelineGateOpen:true,
      capabilityConfirmed:false,
      deferred:true,
      provider:status,
      access:pipelineGateAccess(activeCooldown),
      warning:activeCooldown?'ODDS_API_IO_RATE_LIMIT_COOLDOWN_ACTIVE':null,
      cooldown:activeCooldown,
      enforcement:{ bet365Mandatory:true,verifiedBy:'readiness_pipeline',candidateBlockedWithoutFreshBet365Quote:true },
      safety
    });
  }
  if(activeCooldown) return json({ ok:false,error:'ODDS_API_IO_RATE_LIMIT_COOLDOWN',detail:'Provider verification paused after repeated HTTP 429 responses.',cooldown:activeCooldown,provider:status,safety },429);
  try{
    const probe=await probeWithRateLimitRetry(env);
    const timestamps=probe.quotes.map(q=>Date.parse(q.timestamp)).filter(Number.isFinite);
    const bet365Returned=probe.quotes.some(q=>q.bookmaker==='Bet365');
    if(bet365Returned) await clearCooldown(env);
    return json({
      ok:bet365Returned,
      pipelineGateOpen:bet365Returned,
      capabilityConfirmed:bet365Returned,
      deferred:false,
      provider:status,
      access:{ keyAccepted:true,bet365Returned,deepProbeExecuted:true,pipelineOwnsQuoteVerification:false,footballPrematchEvents:probe.events.length,eventsExamined:probe.examined,probeLimit:MAX_CAPABILITY_PROBE_EVENTS,sampledEventIds:probe.sampledEventIds,rateLimitRetries:probe.rateLimitRetries,quotesReturned:probe.quotes.length,latestQuoteAt:timestamps.length?new Date(Math.max(...timestamps)).toISOString():null },
      sample:probe.quotes.slice(0,6),
      error:bet365Returned?null:'BET365_NOT_RETURNED_IN_BOUNDED_PROBE',
      safety
    },bet365Returned?200:424);
  }catch(error){
    const message=String(error?.message||error);
    const auth=/401|403|auth/i.test(message);
    const rate=rateLimited(error);
    const cooldown=rate?await writeCooldown(env):null;
    return json({ ok:false,pipelineGateOpen:false,capabilityConfirmed:false,deferred:false,error:auth?'ODDS_API_IO_AUTH_OR_PLAN_DENIED':rate?'ODDS_API_IO_RATE_LIMITED':'ODDS_API_IO_VERIFY_FAILED',detail:message.replace(/[a-f0-9]{24,}/ig,'[REDACTED]'),cooldown,provider:status,safety },auth?403:rate?429:424);
  }
}

export { MAX_CAPABILITY_PROBE_EVENTS, MAX_RATE_LIMIT_RETRIES, DEFAULT_RATE_LIMIT_DELAY_MS, DEFAULT_RATE_LIMIT_COOLDOWN_MS, RATE_LIMIT_COOLDOWN_KEY, selectCapabilityProbeEvents, boundedCapabilityProbe, probeWithRateLimitRetry, retryDelay, cooldownDuration, readCooldown, writeCooldown, deepProbeRequested, pipelineGateAccess };
