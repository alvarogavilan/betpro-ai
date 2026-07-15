import adapter from '../intelligence/api-football-live-radar-adapter.js';

const { buildApiFootballLiveRadar } = adapter;
const JSON_HEADERS = { 'content-type':'application/json; charset=utf-8', 'cache-control':'no-store' };
const API_BASE = 'https://v3.football.api-sports.io';
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 20;

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function json(body,status=200){ return new Response(JSON.stringify(body),{ status, headers:JSON_HEADERS }); }
function tokenFrom(request){ const bearer=text(request.headers.get('authorization')); return bearer.toLowerCase().startsWith('bearer ') ? text(bearer.slice(7)) : text(request.headers.get('x-admin-token')); }
function sameText(left,right){ const a=text(left),b=text(right); if(!a||!b||a.length!==b.length) return false; let mismatch=0; for(let i=0;i<a.length;i++) mismatch|=a.charCodeAt(i)^b.charCodeAt(i); return mismatch===0; }
function apiKey(env={}){ return text(env.BETPRO_API_FOOTBALL_KEY || env.API_SPORTS_KEY); }
function safeLimit(value){ const parsed=Number(value); return Number.isFinite(parsed) ? Math.max(1,Math.min(MAX_LIMIT,Math.floor(parsed))) : DEFAULT_LIMIT; }
function safety(){ return { dryRun:true,publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true }; }

async function apiGet(fetchImpl,key,path){
  const response=await fetchImpl(`${API_BASE}${path}`,{ headers:{ 'x-apisports-key':key } });
  if(!response.ok) throw new Error(`api_football_http_${response.status}`);
  const payload=await response.json();
  if(payload?.errors && Object.keys(payload.errors).length) throw new Error(`api_football_error_${JSON.stringify(payload.errors)}`);
  return Array.isArray(payload?.response) ? payload.response : [];
}

function fixtureSummary(fixture={}){
  return {
    fixtureId:fixture?.fixture?.id ?? null,
    status:fixture?.fixture?.status?.short ?? null,
    minute:fixture?.fixture?.status?.elapsed ?? null,
    competition:fixture?.league?.name ?? null,
    homeTeam:fixture?.teams?.home?.name ?? null,
    awayTeam:fixture?.teams?.away?.name ?? null,
    scoreline:`${fixture?.goals?.home ?? 0}-${fixture?.goals?.away ?? 0}`
  };
}

function coverageSummary(events=[]){
  const catalog=new Set();
  const supported=new Set();
  const signalled=[];
  for(const event of events){
    for(const market of event?.radar?.marketCoverage?.catalog || []) catalog.add(market);
    for(const market of event?.radar?.marketCoverage?.supportedByStats || []) supported.add(market);
    for(const item of event?.radar?.recommendedMarkets || []) signalled.push({ fixtureId:event.fixtureId,market:item.market,selection:item.selection,status:item.status });
  }
  return {
    marketFamiliesCatalogued:catalog.size,
    marketFamilies:[...catalog],
    marketFamiliesSupportedByStats:[...supported],
    signalsGenerated:signalled.length,
    signals:signalled,
    quotedMarkets:0,
    bet365VerifiedMarkets:0,
    picksReady:0,
    blocker:'LIVE_MARKET_QUOTES_REQUIRED'
  };
}

export async function runLiveRadarScan(env={},options={}){
  const key=apiKey(env);
  if(!key) return { ok:false,error:'api_football_not_configured',events:[],safety:safety() };
  const fetchImpl=options.fetchImpl || fetch;
  const limit=safeLimit(options.limit);
  const fixtures=(await apiGet(fetchImpl,key,'/fixtures?live=all')).slice(0,limit);
  const events=[];
  for(const fixture of fixtures){
    const fixtureId=fixture?.fixture?.id;
    let statistics=[];
    let statisticsError=null;
    try{
      if(fixtureId) statistics=await apiGet(fetchImpl,key,`/fixtures/statistics?fixture=${encodeURIComponent(fixtureId)}`);
    }catch(error){ statisticsError=String(error?.message||error); }
    const radar=buildApiFootballLiveRadar({ fixture,statistics });
    events.push({ ...fixtureSummary(fixture),statisticsError,radar });
  }
  const actionable=events.filter(event=>event.radar?.allowed && Array.isArray(event.radar?.recommendedMarkets) && event.radar.recommendedMarkets.length>0);
  return {
    ok:true,
    mode:'api-football-live-radar-scan-v2',
    liveFixturesReceived:fixtures.length,
    eventsAnalyzed:events.length,
    actionableEvents:actionable.length,
    events,
    candidates:actionable,
    marketCoverage:coverageSummary(events),
    safety:safety(),
    generatedAt:new Date().toISOString()
  };
}

export async function handleLiveRadarAdmin(request,env={}){
  const fixedSafety=safety();
  if(request.method!=='POST') return json({ ok:false,error:'method_not_allowed',safety:fixedSafety },405);
  if(!sameText(tokenFrom(request),env.BETPRO_ADMIN_TOKEN)) return json({ ok:false,error:'unauthorized',safety:fixedSafety },401);
  let body={};
  try{ body=await request.json(); }catch(_){}
  try{
    const result=await runLiveRadarScan(env,{ limit:body?.limit });
    return json(result,result.ok?200:424);
  }catch(error){
    const detail=String(error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]');
    const rate=/429|rate/i.test(detail);
    const auth=/401|403|auth/i.test(detail);
    return json({ ok:false,error:rate?'API_FOOTBALL_RATE_LIMITED':auth?'API_FOOTBALL_AUTH_DENIED':'LIVE_RADAR_SCAN_FAILED',detail,safety:fixedSafety },rate?429:auth?403:424);
  }
}