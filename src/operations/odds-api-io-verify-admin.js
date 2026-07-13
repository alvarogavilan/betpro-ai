import adapter from '../ingestion/odds-api-io-bet365-adapter.js';

const { fetchBet365PrematchFeed, providerStatus } = adapter;
const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function json(body,status=200){ return new Response(JSON.stringify(body),{ status, headers:JSON_HEADERS }); }
function tokenFrom(request){ const bearer=text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token')); }
function sameText(left,right){ const a=text(left),b=text(right); if(!a||!b||a.length!==b.length) return false; let mismatch=0; for(let i=0;i<a.length;i++) mismatch|=a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }

export async function handleOddsApiIoVerifyAdmin(request, env={}){
  const safety={ dryRun:true, publish:false, telegram:false, x:false, betting:false, payments:false, externalEffectsExecuted:false };
  if(request.method!=='POST') return json({ ok:false,error:'method_not_allowed',safety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety },401);
  const status=providerStatus(env);
  if(!status.configured) return json({ ok:false,error:'provider_not_configured',provider:status,safety },424);
  try{
    const feed=await fetchBet365PrematchFeed(env);
    const quotes=feed.events.flatMap(event=>event.odds.map(quote=>({ eventId:event.id,startsAt:event.startsAt,homeTeam:event.homeTeam,awayTeam:event.awayTeam,market:quote.market,selection:quote.selection,decimalOdd:quote.decimalOdd,bookmaker:quote.bookmaker,timestamp:quote.timestamp })));
    const timestamps=quotes.map(q=>Date.parse(q.timestamp)).filter(Number.isFinite);
    return json({
      ok:true,
      provider:status,
      access:{ keyAccepted:true,bet365Returned:quotes.some(q=>q.bookmaker==='Bet365'),footballPrematchEvents:feed.events.length,quotesReturned:quotes.length,latestQuoteAt:timestamps.length?new Date(Math.max(...timestamps)).toISOString():null },
      sample:quotes.slice(0,6),
      safety
    });
  }catch(error){
    const message=String(error?.message||error);
    const auth=/401|403|auth/i.test(message);
    const rate=/429|rate/i.test(message);
    return json({ ok:false,error:auth?'ODDS_API_IO_AUTH_OR_PLAN_DENIED':rate?'ODDS_API_IO_RATE_LIMITED':'ODDS_API_IO_VERIFY_FAILED',detail:message.replace(/[a-f0-9]{24,}/ig,'[REDACTED]'),provider:status,safety },auth?403:rate?429:424);
  }
}
