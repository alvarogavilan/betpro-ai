const DEFAULT_MAX_ITEMS = 100;
const MAX_MAX_ITEMS = 250;
const DEFAULT_TIMEOUT_MS = 8000;

function text(value){ return typeof value === 'string' ? value.trim() : ''; }
function array(value){ return Array.isArray(value) ? value : []; }
function number(value,fallback){ const parsed=Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function normalizeTeam(value){ return text(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(fc|cf|afc|sc|club|football|futbol|balompie)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim(); }
function configured(env={}){ return Boolean(text(env.BETPRO_CONTEXT_FEED_URL)); }
function allowlistedPublishers(env={}){ return new Set(text(env.BETPRO_CONTEXT_ALLOWED_PUBLISHERS).split(',').map(value=>value.trim().toLowerCase()).filter(Boolean)); }
function maxItems(env={}){ return Math.max(1,Math.min(MAX_MAX_ITEMS,Math.floor(number(env.BETPRO_CONTEXT_MAX_ITEMS,DEFAULT_MAX_ITEMS)))); }
function timeoutMs(env={}){ return Math.max(1000,Math.min(15000,Math.floor(number(env.BETPRO_CONTEXT_TIMEOUT_MS,DEFAULT_TIMEOUT_MS)))); }
function providerStatus(env={}){
  return { providerId:'context-feed',configured:configured(env),allowlistedPublishers:allowlistedPublishers(env).size,maxItems:maxItems(env),externalEffects:false };
}
function fixtureMatches(item={},fixture={}){
  const home=normalizeTeam(fixture.homeTeam);
  const away=normalizeTeam(fixture.awayTeam);
  const itemHome=normalizeTeam(item.homeTeam);
  const itemAway=normalizeTeam(item.awayTeam);
  return Boolean(home&&away&&home===itemHome&&away===itemAway);
}
function sourceAllowed(source={},allowed=new Set()){
  const publisher=text(source.publisher).toLowerCase();
  return allowed.size>0 && publisher && allowed.has(publisher);
}
function normalizeItem(item={},allowed=new Set()){
  const sources=array(item.sources).filter(source=>sourceAllowed(source,allowed)).map(source=>({
    publisher:text(source.publisher),url:text(source.url),tier:text(source.tier||source.sourceTier),publishedAt:source.publishedAt||source.timestamp||null
  })).filter(source=>source.publisher&&source.url&&source.publishedAt);
  return {
    id:text(item.id||item.signalId),type:text(item.type).toLowerCase(),team:text(item.team),player:text(item.player),opponent:text(item.opponent),
    summary:text(item.summary||item.factualBasis),homeTeam:text(item.homeTeam),awayTeam:text(item.awayTeam),
    meetings:number(item.meetings,0),decisiveMatches:number(item.decisiveMatches,0),historyYears:number(item.historyYears,0),sources
  };
}
function dedupe(items=[]){
  const seen=new Set();
  return items.filter(item=>{
    const key=item.id || `${item.type}|${item.team}|${item.player}|${item.opponent}|${item.summary}`.toLowerCase();
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
async function fetchContextSignals(env={},fixture={},fetchImpl=fetch){
  if(!configured(env)) return { ok:false,error:'context_feed_not_configured',signals:[],provider:providerStatus(env) };
  const allowed=allowlistedPublishers(env);
  if(!allowed.size) return { ok:false,error:'context_feed_allowlist_required',signals:[],provider:providerStatus(env) };
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs(env));
  try{
    const url=new URL(text(env.BETPRO_CONTEXT_FEED_URL));
    url.searchParams.set('homeTeam',text(fixture.homeTeam));
    url.searchParams.set('awayTeam',text(fixture.awayTeam));
    if(text(fixture.fixtureId)) url.searchParams.set('fixtureId',text(fixture.fixtureId));
    url.searchParams.set('limit',String(maxItems(env)));
    const headers={ accept:'application/json' };
    const token=text(env.BETPRO_CONTEXT_FEED_TOKEN);
    if(token) headers.authorization=`Bearer ${token}`;
    const response=await fetchImpl(url.toString(),{ headers,signal:controller.signal });
    if(!response?.ok) throw new Error(`context_feed_http_${response?.status||'unknown'}`);
    const payload=await response.json();
    const raw=array(payload?.signals||payload?.items||payload);
    const normalized=dedupe(raw.filter(item=>fixtureMatches(item,fixture)).slice(0,maxItems(env)).map(item=>normalizeItem(item,allowed)))
      .filter(item=>item.type&&item.summary&&item.sources.length>0);
    return { ok:true,signals:normalized,received:raw.length,accepted:normalized.length,rejected:Math.max(0,raw.length-normalized.length),provider:providerStatus(env),safety:{ publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true } };
  }catch(error){
    const detail=String(error?.name==='AbortError'?'context_feed_timeout':error?.message||error).replace(/[a-f0-9]{24,}/ig,'[REDACTED]');
    return { ok:false,error:'CONTEXT_FEED_FETCH_FAILED',detail,signals:[],provider:providerStatus(env),safety:{ publish:false,telegram:false,x:false,betting:false,payments:false,externalEffectsExecuted:false,humanReviewRequired:true } };
  }finally{ clearTimeout(timer); }
}

module.exports={ DEFAULT_MAX_ITEMS,MAX_MAX_ITEMS,DEFAULT_TIMEOUT_MS,normalizeTeam,fixtureMatches,providerStatus,fetchContextSignals };
