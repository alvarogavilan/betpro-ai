const DEFAULT_TIMEOUT_MS = 3000;
const API_FOOTBALL_FIXTURE_BATCH_SIZE = 20;
const API_FOOTBALL_BASE_URL = 'https://v3.football.api-sports.io';
const API_FOOTBALL_MAX_PREMATCH_DATES = 2;
const API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE = 10;
const API_FOOTBALL_MAX_PREMATCH_ROWS = 250;
const API_FOOTBALL_PREMATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
const API_FOOTBALL_FILTER_KEYS = Object.freeze(['fixture', 'date', 'league', 'season', 'bookmaker', 'bet']);
const PROVIDERS = Object.freeze({
  generic: 'generic',
  theOddsApi: 'the-odds-api',
  apiFootball: 'api-football'
});

function nowIso(nowMs = Date.now()) { return new Date(nowMs).toISOString(); }
function envFlag(value) { return value === true || String(value || '').toLowerCase() === 'true'; }
function clean(value) { return String(value || '').trim(); }
function comparable(value) { return clean(value).toLocaleLowerCase(); }
function configuredProvider(env = {}) { return clean(env.BETPRO_FEED_PROVIDER || env.BETPRO_ODDS_PROVIDER || PROVIDERS.generic).toLowerCase(); }
function redact(value) { return value ? '[REDACTED]' : null; }
function requireSecret(env, key) { const value = clean(env[key]); if (!value) throw new Error(`provider_missing_env_${key}`); return value; }
function requireUrl(env, key = 'BETPRO_FEED_PROVIDER_URL') { const value = clean(env[key]); if (!value) throw new Error(`provider_missing_env_${key}`); return value; }
function withQuery(url, params = {}) {
  const u = new URL(url);
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') u.searchParams.set(key, value);
  return u.toString();
}
function timeoutMs(env = {}) { const n = Number(env.BETPRO_FEED_TIMEOUT_MS || DEFAULT_TIMEOUT_MS); return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS; }
async function fetchJson(url, { headers = {}, timeout = DEFAULT_TIMEOUT_MS, fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetchImpl(url, { signal: controller.signal, headers: { accept:'application/json', ...headers } });
    if (!res || !res.ok) throw new Error(`provider_http_${res?.status || 'unknown'}`);
    return await res.json().catch(() => { throw new Error('provider_invalid_json'); });
  } finally { clearTimeout(timer); }
}
function marketName(key = '') {
  const k = clean(key).toLowerCase();
  if (['h2h','match_winner','match winner','winner','1x2'].includes(k)) return 'match_winner';
  if (['totals','over_under','over/under','goals over/under','total_goals_over_2_5'].includes(k)) return 'total_goals_over_2_5';
  if (['btts','both_teams_to_score','both teams score'].includes(k)) return 'both_teams_to_score';
  return k;
}
function totalLine(outcome = {}) {
  const point = Number(outcome.point ?? outcome.handicap ?? outcome.line);
  if (Number.isFinite(point)) return point;
  const name = clean(outcome.name || outcome.value || outcome.selection);
  const match = name.match(/(?:over|under)\s*([0-9]+(?:\.[0-9]+)?)/i);
  return match ? Number(match[1]) : null;
}
function normalizeSelection(market, outcome = {}, context = {}) {
  const name = clean(outcome.name || outcome.value || outcome.selection);
  const normalized = comparable(name);
  if (market === 'match_winner') {
    if (context.homeTeam && normalized === comparable(context.homeTeam)) return 'home';
    if (context.awayTeam && normalized === comparable(context.awayTeam)) return 'away';
    if (['home','1','local'].includes(normalized)) return 'home';
    if (['away','2','visitor','visitante'].includes(normalized)) return 'away';
    if (['draw','x','tie','empate'].includes(normalized)) return 'draw';
    return null;
  }
  if (market === 'total_goals_over_2_5') {
    if (totalLine(outcome) !== 2.5) return null;
    if (/^over\b/i.test(name)) return 'over';
    if (/^under\b/i.test(name)) return 'under';
    return null;
  }
  if (market === 'both_teams_to_score') {
    if (['yes','sí','si','true'].includes(normalized)) return 'yes';
    if (['no','false'].includes(normalized)) return 'no';
    return null;
  }
  return null;
}
function canonicalQuote(market, outcome, context, fields) {
  const selection = normalizeSelection(market, outcome, context);
  if (!selection) return null;
  return { market, selection, ...fields };
}
function fromGeneric(data, meta = {}) {
  if (!data || !Array.isArray(data.events)) throw new Error('provider_invalid_response');
  return { ...data, source:data.source || meta.provider || PROVIDERS.generic, fetchedAt:data.fetchedAt || nowIso() };
}
function fromTheOddsApi(data, meta = {}) {
  if (!Array.isArray(data)) throw new Error('provider_invalid_response');
  const fetchedAt = nowIso();
  const events = data.map(event => {
    const context = { homeTeam:clean(event.home_team), awayTeam:clean(event.away_team) };
    return {
      id:clean(event.id), sport:clean(event.sport_key || event.sport_title || 'football').toLowerCase(), competition:clean(event.sport_title || event.league || event.sport_key),
      startsAt:event.commence_time, homeTeam:context.homeTeam, awayTeam:context.awayTeam, status:'scheduled',
      odds:(Array.isArray(event.bookmakers) ? event.bookmakers : []).flatMap(book => (Array.isArray(book.markets) ? book.markets : []).flatMap(market => {
        const normalizedMarket = marketName(market.key);
        return (Array.isArray(market.outcomes) ? market.outcomes : []).map(outcome => canonicalQuote(normalizedMarket,outcome,context,{
          decimalOdd:Number(outcome.price), bookmaker:clean(book.title || book.key || meta.provider), timestamp:book.last_update || market.last_update || fetchedAt
        })).filter(Boolean);
      }))
    };
  });
  return { source:PROVIDERS.theOddsApi, fetchedAt, events };
}
function apiFootballFixtureId(row = {}) { return clean(row.fixture?.id || row.id); }
function hasApiFootballTeams(row = {}) { return !!clean(row.teams?.home?.name) && !!clean(row.teams?.away?.name); }
function apiFootballFixturesUrl(oddsUrl, ids) {
  const u = new URL(oddsUrl);
  u.pathname = '/fixtures';
  u.search = '';
  u.searchParams.set('ids',ids.join('-'));
  return u.toString();
}
function utcDate(nowMs = Date.now(), offsetDays = 0) { return new Date(nowMs + offsetDays * 24 * 60 * 60 * 1000).toISOString().slice(0,10); }
function configuredApiFootballFilters(env = {}, nowMs = Date.now()) {
  const raw = clean(env.BETPRO_API_FOOTBALL_URL);
  if (!raw) return {};
  try {
    const configured = new URL(raw);
    if (configured.origin !== API_FOOTBALL_BASE_URL || !/^\/odds\/?$/i.test(configured.pathname)) return {};
    const filters = Object.fromEntries(API_FOOTBALL_FILTER_KEYS.flatMap(key => configured.searchParams.has(key) ? [[key,clean(configured.searchParams.get(key))]] : []));
    const allowedDates = new Set([utcDate(nowMs,0),utcDate(nowMs,1)]);
    if (filters.date && !allowedDates.has(filters.date)) delete filters.date;
    if (filters.season && !filters.league) delete filters.season;
    const bounded = Boolean(filters.fixture || filters.date || (filters.league && filters.season));
    return bounded ? filters : {};
  } catch { return {}; }
}
function apiFootballPrematchUrls(env = {}, nowMs = Date.now()) {
  const filters = configuredApiFootballFilters(env,nowMs);
  const build = extra => withQuery(`${API_FOOTBALL_BASE_URL}/odds`,{ ...filters, ...extra, timezone:'UTC', page:1 });
  if (filters.fixture || filters.date) return [build({})];
  if (filters.league && filters.season) return Array.from({ length:API_FOOTBALL_MAX_PREMATCH_DATES },(_,offset) => build({ date:utcDate(nowMs,offset) }));
  return Array.from({ length:API_FOOTBALL_MAX_PREMATCH_DATES },(_,offset) => withQuery(`${API_FOOTBALL_BASE_URL}/odds`,{ date:utcDate(nowMs,offset), timezone:'UTC', page:1 }));
}
function apiFootballPageUrl(url, page = 1) { const parsed = new URL(url); parsed.searchParams.set('page',String(Math.max(1,Math.floor(Number(page)||1)))); return parsed.toString(); }
function chunk(values,size) { const groups=[]; for(let index=0;index<values.length;index+=size)groups.push(values.slice(index,index+size)); return groups; }
async function enrichApiFootballRows(data,cfg,fetchImpl=fetch) {
  const rows = Array.isArray(data?.response) ? data.response : null;
  if (!rows) throw new Error('provider_invalid_response');
  const missingIds = [...new Set(rows.filter(row => !hasApiFootballTeams(row)).map(apiFootballFixtureId).filter(Boolean))];
  if (!missingIds.length) return data;
  const lookup = new Map();
  for (const ids of chunk(missingIds,API_FOOTBALL_FIXTURE_BATCH_SIZE)) {
    const fixtureData = await fetchJson(apiFootballFixturesUrl(cfg.url,ids),{ headers:cfg.headers, timeout:cfg.timeout, fetchImpl });
    const providerError = apiFootballErrors(fixtureData);
    if (providerError) throw new Error(`api_football_error_${providerError}`);
    const fixtures = Array.isArray(fixtureData?.response) ? fixtureData.response : [];
    for (const fixtureRow of fixtures) { const id=apiFootballFixtureId(fixtureRow); if(id)lookup.set(id,fixtureRow); }
  }
  return { ...data, response:rows.map(row => {
    if (hasApiFootballTeams(row)) return row;
    const fixtureRow = lookup.get(apiFootballFixtureId(row));
    if (!fixtureRow) return row;
    return { ...row, fixture:{ ...(fixtureRow.fixture || {}), ...(row.fixture || {}) }, league:row.league || fixtureRow.league, teams:fixtureRow.teams || row.teams };
  }) };
}
function apiFootballPreMatchOdds(row,meta,fetchedAt) {
  const context = { homeTeam:clean(row.teams?.home?.name), awayTeam:clean(row.teams?.away?.name) };
  return (Array.isArray(row.bookmakers) ? row.bookmakers : []).flatMap(book => (Array.isArray(book.bets) ? book.bets : []).flatMap(bet => {
    const normalizedMarket = marketName(bet.name || bet.label);
    return (Array.isArray(bet.values) ? bet.values : []).map(value => canonicalQuote(normalizedMarket,value,context,{
      decimalOdd:Number(value.odd), bookmaker:clean(book.name || meta.provider), timestamp:row.update || fetchedAt
    })).filter(Boolean);
  }));
}
function apiFootballLiveOdds(row,meta,fetchedAt) {
  const context = { homeTeam:clean(row.teams?.home?.name), awayTeam:clean(row.teams?.away?.name) };
  return (Array.isArray(row.odds) ? row.odds : []).flatMap(bet => {
    const normalizedMarket = marketName(bet.name || bet.label);
    return (Array.isArray(bet.values) ? bet.values : []).filter(value => value?.suspended !== true && value?.odd !== undefined && value?.odd !== null).map(value => canonicalQuote(normalizedMarket,value,context,{
      decimalOdd:Number(value.odd), bookmaker:clean(meta.bookmaker || 'API-Football live odds'), timestamp:row.update || fetchedAt
    })).filter(Boolean);
  });
}
function fromApiFootball(data,meta={},nowMs=Date.now()) {
  const rows = Array.isArray(data?.response) ? data.response : null;
  if (!rows) throw new Error('provider_invalid_response');
  const fetchedAt=nowIso(nowMs);
  const events=rows.map(row => {
    const fixture=row.fixture || {},league=row.league || {},teams=row.teams || {};
    const live=Array.isArray(row.odds)&&!Array.isArray(row.bookmakers);
    return {
      id:clean(fixture.id || row.fixture || row.id),sport:'football',competition:clean(league.name || row.league?.name || 'Live'),startsAt:fixture.date || row.update || fetchedAt,
      homeTeam:clean(teams.home?.name || row.teams?.home?.name),awayTeam:clean(teams.away?.name || row.teams?.away?.name),status:live?'in_progress':'scheduled',
      odds:live?apiFootballLiveOdds(row,meta,fetchedAt):apiFootballPreMatchOdds(row,meta,fetchedAt)
    };
  }).filter(event => event.id&&event.startsAt&&event.odds.length>0&&(event.status==='in_progress'||(event.homeTeam&&event.awayTeam)));
  return { source:PROVIDERS.apiFootball, fetchedAt, events };
}
function apiFootballErrors(data={}) {
  const errors=data?.errors;
  if(!errors)return'';
  if(typeof errors==='string')return clean(errors);
  if(Array.isArray(errors))return errors.map(clean).filter(Boolean).join(' | ');
  if(typeof errors==='object')return Object.values(errors).flat().map(clean).filter(Boolean).join(' | ');
  return'';
}
function withinApiFootballPrematchHorizon(event={},nowMs=Date.now()) {
  const startsAt=Date.parse(event?.startsAt || '');
  const remaining=startsAt-nowMs;
  return Number.isFinite(startsAt)&&remaining>=0&&remaining<=API_FOOTBALL_PREMATCH_HORIZON_MS;
}
function providerConfig(env={},nowMs=Date.now()) {
  const provider=configuredProvider(env);
  if(!envFlag(env.BETPRO_FEED_PROVIDER_ENABLED))throw new Error('remote_provider_not_configured');
  if(provider===PROVIDERS.theOddsApi){
    const apiKey=requireSecret(env,'BETPRO_THE_ODDS_API_KEY');
    const baseUrl=clean(env.BETPRO_THE_ODDS_API_URL)||'https://api.the-odds-api.com/v4/sports/soccer_epl/odds';
    return{provider,url:withQuery(baseUrl,{apiKey,regions:env.BETPRO_THE_ODDS_API_REGIONS||'eu',markets:env.BETPRO_THE_ODDS_API_MARKETS||'h2h,totals',oddsFormat:'decimal'}),headers:{},timeout:timeoutMs(env),secretEnv:['BETPRO_THE_ODDS_API_KEY']};
  }
  if(provider===PROVIDERS.apiFootball){
    const apiKey=requireSecret(env,'BETPRO_API_FOOTBALL_KEY');
    const urls=apiFootballPrematchUrls(env,nowMs);
    return{provider,url:urls[0],urls,headers:{'x-apisports-key':apiKey},timeout:timeoutMs(env),secretEnv:['BETPRO_API_FOOTBALL_KEY']};
  }
  return{provider:PROVIDERS.generic,url:requireUrl(env),headers:env.BETPRO_FEED_PROVIDER_TOKEN?{authorization:`Bearer ${env.BETPRO_FEED_PROVIDER_TOKEN}`}:{},timeout:timeoutMs(env),secretEnv:env.BETPRO_FEED_PROVIDER_TOKEN?['BETPRO_FEED_PROVIDER_TOKEN']:[]};
}
async function fetchApiFootballPrematchFeed(cfg,fetchImpl=fetch,nowMs=Date.now()) {
  const attempts=[],events=[],seen=new Set();
  let stoppedEarly=false;
  for(const baseUrl of cfg.urls.slice(0,API_FOOTBALL_MAX_PREMATCH_DATES)){
    let page=1,totalPages=1;
    while(page<=Math.min(totalPages,API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE)&&events.length<API_FOOTBALL_MAX_PREMATCH_ROWS){
      const url=apiFootballPageUrl(baseUrl,page);
      const data=await fetchJson(url,{headers:cfg.headers,timeout:cfg.timeout,fetchImpl});
      const providerError=apiFootballErrors(data);
      if(providerError)throw new Error(`api_football_error_${providerError}`);
      const rows=Array.isArray(data?.response)?data.response:null;
      if(!rows)throw new Error('provider_invalid_response');
      totalPages=Math.max(1,Math.floor(Number(data?.paging?.total)||1));
      const attempt={url:new URL(url).pathname,date:new URL(url).searchParams.get('date')||null,page,totalPages,oddsRows:rows.length,eventsAccepted:0};
      attempts.push(attempt);
      if(rows.length){
        const remaining=API_FOOTBALL_MAX_PREMATCH_ROWS-events.length;
        const enriched=await enrichApiFootballRows({...data,response:rows.slice(0,remaining)},{...cfg,url},fetchImpl);
        const normalized=fromApiFootball(enriched,cfg,nowMs);
        const accepted=normalized.events.filter(event=>withinApiFootballPrematchHorizon(event,nowMs));
        for(const event of accepted){const identity=event.id||`${event.homeTeam}|${event.awayTeam}|${event.startsAt}`;if(!identity||seen.has(identity))continue;seen.add(identity);events.push(event);}
        attempt.eventsAccepted=accepted.length;
      }
      if(!rows.length||page>=totalPages)break;
      page+=1;
    }
    if(totalPages>API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE||events.length>=API_FOOTBALL_MAX_PREMATCH_ROWS)stoppedEarly=true;
    if(events.length>=API_FOOTBALL_MAX_PREMATCH_ROWS)break;
  }
  return{source:PROVIDERS.apiFootball,fetchedAt:nowIso(nowMs),events,discovery:{mode:'official_paginated_prematch_odds',attempts,maxDateProbes:API_FOOTBALL_MAX_PREMATCH_DATES,maxPagesPerDate:API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE,maxRows:API_FOOTBALL_MAX_PREMATCH_ROWS,stoppedEarly}};
}
async function fetchProviderFeed(env={},fetchImpl=fetch,nowMs=Date.now()) {
  const cfg=providerConfig(env,nowMs);
  if(cfg.provider===PROVIDERS.apiFootball)return fetchApiFootballPrematchFeed(cfg,fetchImpl,nowMs);
  const data=await fetchJson(cfg.url,{headers:cfg.headers,timeout:cfg.timeout,fetchImpl});
  if(cfg.provider===PROVIDERS.theOddsApi)return fromTheOddsApi(data,cfg);
  return fromGeneric(data,cfg);
}
function providerStatus(env={}) {
  let cfg=null,error=null;
  try{cfg=providerConfig(env);}catch(value){error=String(value?.message||value);}
  return{enabled:envFlag(env.BETPRO_FEED_PROVIDER_ENABLED),provider:configuredProvider(env),configured:!!cfg,error,timeoutMs:timeoutMs(env),secrets:cfg?.secretEnv?.map(key=>({key,value:redact(env[key])}))||[]};
}
module.exports={PROVIDERS,API_FOOTBALL_BASE_URL,API_FOOTBALL_MAX_PREMATCH_DATES,API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE,API_FOOTBALL_MAX_PREMATCH_ROWS,API_FOOTBALL_PREMATCH_HORIZON_MS,providerConfig,providerStatus,fetchProviderFeed,fetchApiFootballPrematchFeed,apiFootballPrematchUrls,apiFootballPageUrl,configuredApiFootballFilters,utcDate,fromGeneric,fromTheOddsApi,fromApiFootball,enrichApiFootballRows,apiFootballFixturesUrl,apiFootballErrors,withinApiFootballPrematchHorizon,marketName,normalizeSelection};
