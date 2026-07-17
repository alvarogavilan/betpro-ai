import adapter from '../ingestion/odds-api-io-bet365-adapter.js';

const { fetchBet365PrematchEvents, fetchBet365Reference, normalizeMoneyline, providerStatus } = adapter;
const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };
const MAX_CAPABILITY_PROBE_EVENTS = 3;
const MAX_RATE_LIMIT_RETRIES = 2;
const DEFAULT_RATE_LIMIT_DELAY_MS = 30_000;

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function json(body,status=200){ return new Response(JSON.stringify(body),{ status, headers:JSON_HEADERS }); }
function tokenFrom(request){ const bearer=text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token')); }
function sameText(left,right){ const a=text(left),b=text(right); if(!a||!b||a.length!==b.length) return false; let mismatch=0; for(let i=0;i<a.length;i++) mismatch|=a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }
function sleep(ms){ return new Promise(resolve=>setTimeout(resolve,ms)); }
function rateLimited(error){ return /429|rate/i.test(String(error?.message||error)); }
function retryDelay(env={},attempt=0){ const configured=Number(env.BETPRO_ODDS_API_IO_VERIFY_RETRY_DELAY_MS); const base=Number.isFinite(configured)&&configured>=0?configured:DEFAULT_RATE_LIMIT_DELAY_MS; return Math.min(65_000,base*Math.max(1,attempt+1)); }

async function boundedCapabilityProbe(env={}){
  const events=await fetchBet365PrematchEvents(env);
  const sampled=events.slice(0,MAX_CAPABILITY_PROBE_EVENTS);
  const quotes=[];
  let examined=0;
  for(const event of sampled){
    examined++;
    const { payload }=await fetchBet365Reference(text(env.BETPRO_ODDS_API_IO_KEY),event);
    const normalized=normalizeMoneyline(event,payload);
    quotes.push(...normalized.map(quote=>({ eventId:event.id,startsAt:event.startsAt,homeTeam:event.homeTeam,awayTeam:event.awayTeam,market:quote.market,selection:quote.selection,decimalOdd:quote.decimalOdd,bookmaker:quote.bookmaker,timestamp:quote.timestamp })));
    if(normalized.some(quote=>quote.bookmaker==='Bet365')) break;
  }
  return { events,quotes,examined };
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

export async function handleOddsApiIoVerifyAdmin(request, env={}){
  const safety={ dryRun:true, publish:false, telegram:false, x:false, betting:false, payments:false, externalEffectsExecuted:false };
  if(request.method!=='POST') return json({ ok:false,error:'method_not_allowed',safety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety },401);
  const status=providerStatus(env);
  if(!status.configured) return json({ ok:false,error:'provider_not_configured',provider:status,safety },424);
  try{
    const probe=await probeWithRateLimitRetry(env);
    const timestamps=probe.quotes.map(q=>Date.parse(q.timestamp)).filter(Number.isFinite);
    const bet365Returned=probe.quotes.some(q=>q.bookmaker==='Bet365');
    return json({
      ok:bet365Returned,
      provider:status,
      access:{ keyAccepted:true,bet365Returned,footballPrematchEvents:probe.events.length,eventsExamined:probe.examined,probeLimit:MAX_CAPABILITY_PROBE_EVENTS,rateLimitRetries:probe.rateLimitRetries,quotesReturned:probe.quotes.length,latestQuoteAt:timestamps.length?new Date(Math.max(...timestamps)).toISOString():null },
      sample:probe.quotes.slice(0,6),
      error:bet365Returned?null:'BET365_NOT_RETURNED_IN_BOUNDED_PROBE',
      safety
    },bet365Returned?200:424);
  }catch(error){
    const message=String(error?.message||error);
    const auth=/401|403|auth/i.test(message);
    const rate=rateLimited(error);
    return json({ ok:false,error:auth?'ODDS_API_IO_AUTH_OR_PLAN_DENIED':rate?'ODDS_API_IO_RATE_LIMITED':'ODDS_API_IO_VERIFY_FAILED',detail:message.replace(/[a-f0-9]{24,}/ig,'[REDACTED]'),provider:status,safety },auth?403:rate?429:424);
  }
}

export { MAX_CAPABILITY_PROBE_EVENTS, MAX_RATE_LIMIT_RETRIES, DEFAULT_RATE_LIMIT_DELAY_MS, boundedCapabilityProbe, probeWithRateLimitRetry, retryDelay };
