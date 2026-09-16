const test = require('node:test');
const assert = require('node:assert/strict');
const { registry, selectProvider, orchestrateProviderFetch, redactText, activeDiscoveryFeed, mergeProviderEvents, quoteIdentity } = require('../../src/ingestion/provider-orchestrator');
const { runFeedPickPipeline } = require('../../src/ingestion/feed-pipeline');

class MemoryKV { constructor(){ this.map = new Map(); } async get(k){ return this.map.get(k) || null; } async put(k,v){ this.map.set(k,v); } }
const future = () => new Date(Date.now()+3600_000).toISOString();
function feed(ts=new Date().toISOString()){ return { events:[{ id:'e1', sport:'football', competition:'Test', startsAt:future(), homeTeam:'A', awayTeam:'B', status:'scheduled', odds:[{ market:'match_winner', selection:'A', decimalOdd:2.1, bookmaker:'Book', timestamp:ts }] }] }; }
function env(extra={}){ return { BETPRO_FEED_PROVIDER_ENABLED:'true', BETPRO_THE_ODDS_API_KEY:'k', BETPRO_API_FOOTBALL_KEY:'k2', BETPRO_API_FOOTBALL_URL:'https://api-football.test', BETPRO_FEED_PROVIDER_URL:'https://generic.test', LIVE_KV:new MemoryKV(), ...extra }; }

function response(data, status=200){ return { ok: status>=200 && status<300, status, json: async()=>data }; }

test('selección determinista ignora no configurados y respeta prioridad', async()=>{
  const selected = await selectProvider(env({ BETPRO_THE_ODDS_API_KEY:'' }), 'auto');
  assert.equal(selected.providerId, 'api-football');
});

test('proveedor deshabilitado no se selecciona', async()=>{
  assert.equal(await selectProvider(env({ BETPRO_FEED_PROVIDER_ENABLED:'false' }), 'auto'), null);
});

test('proveedor sin credenciales queda NOT_CONFIGURED', async()=>{
  const rows = await registry(env({ BETPRO_THE_ODDS_API_KEY:'' }));
  assert.equal(rows.find(r=>r.providerId==='the-odds-api').healthStatus, 'NOT_CONFIGURED');
});

test('timeout se clasifica y audita', async()=>{
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'', BETPRO_FEED_PROVIDER_URL:'' }), allowRemote:true, requestedProvider:'the-odds-api', fetchImpl:async()=>{ const e=new Error('timeout'); e.name='AbortError'; throw e; } });
  assert.equal(out.attempts[0].errorType, 'TIMEOUT');
});

test('error de autenticación', async()=>{
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'', BETPRO_FEED_PROVIDER_URL:'' }), allowRemote:true, requestedProvider:'the-odds-api', fetchImpl:async()=>response({},401) });
  assert.equal(out.attempts[0].errorType, 'AUTH_ERROR');
});

test('rate limit bloquea temporalmente', async()=>{
  const e=env({ BETPRO_API_FOOTBALL_KEY:'', BETPRO_FEED_PROVIDER_URL:'' });
  const out = await orchestrateProviderFetch({ env:e, allowRemote:true, requestedProvider:'the-odds-api', fetchImpl:async()=>response({},429) });
  assert.equal(out.attempts[0].errorType, 'RATE_LIMITED');
  const rows = await registry(e);
  assert.equal(rows.find(r=>r.providerId==='the-odds-api').healthStatus, 'RATE_LIMITED');
});

// 2026-08-08 (issue #837, CEO directive): real evidence (bet365-the-odds-api-peer-test run,
// 2026-08-08T07:17Z) showed a live odds-api.io 429 on the Bet365 reference catalog fetch --
// the FIRST call activeDiscoveryFeed ever makes -- aborting the entire function, so The Odds
// API's own independent peer discovery never ran. The Odds API's real capability was never
// broken; it was never tried. This suite proves the decoupling: The Odds API discovery always
// runs regardless of odds-api.io's outcome, while Bet365 stays mandatory for any candidate to
// be accepted -- The Odds API never substitutes for it.
const REAL_MADRID = 'Real Madrid', BARCELONA = 'Barcelona';
function futureKickoff(offsetMs = 2 * 3600_000) { return new Date(Date.now() + offsetMs).toISOString(); }
function theOddsApiSportsList() { return [{ key:'soccer_epl', title:'English Premier League', group:'Soccer', active:true, has_outrights:false }]; }
function theOddsApiEvents(kickoff) { return [{ id:'toa-1', sport_key:'soccer_epl', sport_title:'EPL', commence_time:kickoff, home_team:REAL_MADRID, away_team:BARCELONA }]; }
function theOddsApiOdds(kickoff, freshIso, { line } = {}) {
  return [{
    id:'toa-1', sport_key:'soccer_epl', sport_title:'EPL', commence_time:kickoff, home_team:REAL_MADRID, away_team:BARCELONA,
    bookmakers:[
      { key:'unibet', title:'Unibet', markets:[{ key:'h2h', last_update:freshIso, outcomes:[{ name:REAL_MADRID, price:2.10 }, { name:'Draw', price:3.30 }, { name:BARCELONA, price:3.40 }] }] },
      { key:'williamhill', title:'William Hill', markets:[{ key:'h2h', last_update:freshIso, outcomes:[{ name:REAL_MADRID, price:2.05 }, { name:'Draw', price:3.35 }, { name:BARCELONA, price:3.50 }] }] }
    ]
  }];
}
function oddsApiIoCatalog(kickoff) { return [{ id:'bet365-1', league:{ name:'La Liga' }, date:kickoff, home:REAL_MADRID, away:BARCELONA }]; }
function bet365ReferenceOdds(freshIso, home=2.0, draw=3.25, away=3.6) { return { updatedAt:freshIso, bookmakers:{ Bet365:[{ name:'ML', updatedAt:freshIso, odds:[{ home, draw, away }] }] } }; }
function routedFetch(routes) {
  return async (url) => {
    const parsed = new URL(url);
    for (const [matcher, handler] of routes) {
      if (matcher(parsed)) return handler(parsed);
    }
    throw new Error(`unexpected_request:${url}`);
  };
}
function theOddsApiRoutes({ sportsStatus=200, eventsStatus=200, oddsStatus=200, kickoff, freshIso, oddsRows } = {}) {
  return [
    [p => p.hostname==='api.the-odds-api.com' && p.pathname==='/v4/sports/', () => response(sportsStatus===200?theOddsApiSportsList():{}, sportsStatus)],
    [p => p.hostname==='api.the-odds-api.com' && /\/v4\/sports\/.+\/events$/.test(p.pathname), () => response(eventsStatus===200?theOddsApiEvents(kickoff):{}, eventsStatus)],
    [p => p.hostname==='api.the-odds-api.com' && /\/v4\/sports\/.+\/odds\/?$/.test(p.pathname), () => response(oddsStatus===200?(oddsRows||theOddsApiOdds(kickoff,freshIso)):{}, oddsStatus)]
  ];
}

test('odds-api.io 429 en el catálogo Bet365 + The Odds API 200: el discovery continúa con peers reales', async()=>{
  const kickoff=futureKickoff(), freshIso=new Date().toISOString();
  const e=env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  const fetchImpl=routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response({}, 429)],
    ...theOddsApiRoutes({ kickoff, freshIso })
  ]);
  const result=await activeDiscoveryFeed(e, fetchImpl);
  assert.equal(result.events.length, 1, 'The Odds API must still return its own real fixture');
  const bookmakers=[...new Set(result.events[0].odds.map(q=>q.bookmaker))];
  assert.deepEqual(bookmakers.sort(), ['Unibet','William Hill'].sort());
  assert.equal(bookmakers.some(b=>b.toLowerCase()==='bet365'), false, 'no Bet365 quote must appear when the reference fetch never happened');
  assert.equal(result.bet365ReferenceCatalog.error, 'odds_api_io_http_429');
});

test('The Odds API 2 peers + Bet365 cache válida: consenso final de 3 bookmakers reales', async()=>{
  const kickoff=futureKickoff(), freshIso=new Date().toISOString();
  const e=env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  const fetchImpl=routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response(oddsApiIoCatalog(kickoff))],
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/odds', () => response(bet365ReferenceOdds(freshIso))],
    ...theOddsApiRoutes({ kickoff, freshIso })
  ]);
  const result=await activeDiscoveryFeed(e, fetchImpl);
  assert.equal(result.events.length, 1);
  const bookmakers=[...new Set(result.events[0].odds.map(q=>q.bookmaker))];
  assert.equal(bookmakers.some(b=>b.toLowerCase()==='bet365'), true, 'Bet365 reference must be joined once available');
  assert.equal(bookmakers.length, 3, 'Bet365 + 2 real fresh peers = 3 canonical bookmakers');
  assert.equal(result.discovery.mode, 'active_consensus_plus_bet365_reference');
});

test('The Odds API 2 peers pero Bet365 ausente: nunca se sustituye, el candidato queda sin referencia', async()=>{
  const kickoff=futureKickoff(), freshIso=new Date().toISOString();
  const e=env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  const fetchImpl=routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response({error:'account_locked'}, 500)],
    ...theOddsApiRoutes({ kickoff, freshIso })
  ]);
  const result=await activeDiscoveryFeed(e, fetchImpl);
  assert.equal(result.events.length, 1);
  const bookmakers=[...new Set(result.events[0].odds.map(q=>q.bookmaker))];
  assert.equal(bookmakers.length, 2, 'only the 2 real peers are present -- The Odds API never fabricates a Bet365 row');
  assert.equal(bookmakers.some(b=>b.toLowerCase()==='bet365'), false);
});

test('Bet365 stale (>15min) no cuenta como referencia, aunque el proveedor la devuelva', async()=>{
  const kickoff=futureKickoff(), freshIso=new Date().toISOString(), stale=new Date(Date.now()-20*60_000).toISOString();
  const e=env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  const fetchImpl=routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response(oddsApiIoCatalog(kickoff))],
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/odds', () => response(bet365ReferenceOdds(stale))],
    ...theOddsApiRoutes({ kickoff, freshIso })
  ]);
  const result=await activeDiscoveryFeed(e, fetchImpl);
  const bookmakers=[...new Set(result.events[0].odds.map(q=>q.bookmaker))];
  assert.equal(bookmakers.some(b=>b.toLowerCase()==='bet365'), false, 'a stale Bet365 quote must never be joined in as a valid reference');
  assert.equal(bookmakers.length, 2);
});

// 2026-08-10 (issue #837, CEO directive): production evidence (run 31412936900, main ef2da6e)
// showed The Odds API finding 9 real, fresh peer-only events while odds-api.io was 429'd --
// zero Bet365 coverage, zero candidates, despite API-Football's own targeted Bet365 fallback
// having real headroom (minuteRemaining 417-449 of 450) and finding real, fresh quotes for
// fixtures The Odds API never surfaced. Root cause: discovery only ever asked "does odds-api.io's
// Bet365 catalog contain this Odds-API fixture?" -- when that catalog was empty, no Bet365-first
// path ever ran. These tests cover the new fallback: when odds-api.io produced no Bet365 catalog
// this cycle (candidates.length===0 and targetEvents.length===0, whatever the reason) and
// API-Football is configured, fetchApiFootballBet365Reference(...,[]) (already-existing, already
// freshness-gated code, MAX_QUOTE_AGE_MS unchanged) becomes the Bet365-first seed instead.
function apiFootballBet365OddsResponse({home=REAL_MADRID,away=BARCELONA,kickoff=futureKickoff(),update}={}){
  return { response:[{ fixture:{ id:9001, date:kickoff }, league:{ name:'La Liga' }, teams:{ home:{name:home}, away:{name:away} }, update, bookmakers:[{ id:8, name:'Bet365', bets:[{ id:1, name:'Match Winner', values:[{ value:'Home', odd:'2.00' },{ value:'Draw', odd:'3.25' },{ value:'Away', odd:'3.60' }] }] }] }] };
}
function apiFootballRoutes(oddsResponse){
  return [[p=>p.hostname==='v3.football.api-sports.io'&&p.pathname==='/odds', () => response(oddsResponse)]];
}

test('odds-api.io 429 + API-Football encuentra Bet365 fresca + The Odds API encuentra 2 peers: candidato con 3 bookmakers', async()=>{
  const kickoff=futureKickoff(), freshIso=new Date().toISOString();
  const e=env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  const fetchImpl=routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response({}, 429)],
    ...theOddsApiRoutes({ kickoff, freshIso }),
    ...apiFootballRoutes(apiFootballBet365OddsResponse({ kickoff, update:freshIso }))
  ]);
  const result=await activeDiscoveryFeed(e, fetchImpl);
  assert.equal(result.events.length, 1, 'the API-Football Bet365 seed must merge into the same real fixture, not create a duplicate');
  const bookmakers=[...new Set(result.events[0].odds.map(q=>q.bookmaker))];
  assert.equal(bookmakers.length, 3, 'Bet365 (API-Football) + 2 real fresh peers (The Odds API) = 3 canonical bookmakers');
  assert.equal(bookmakers.some(b=>b.toLowerCase()==='bet365'), true);
  assert.equal(result.discovery.mode, 'api_football_bet365_seed_after_odds_api_io_unavailable');
});

test('API-Football Bet365 fuera de su ventana PREMATCH de 3h vía el seed nunca cuenta como referencia', async()=>{
  const kickoff=futureKickoff(), freshIso=new Date().toISOString(), stale=new Date(Date.now()-4*60*60_000).toISOString();
  const e=env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  const fetchImpl=routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response({}, 429)],
    ...theOddsApiRoutes({ kickoff, freshIso }),
    ...apiFootballRoutes(apiFootballBet365OddsResponse({ kickoff, update:stale }))
  ]);
  const result=await activeDiscoveryFeed(e, fetchImpl);
  assert.equal(result.events.length, 1);
  const bookmakers=[...new Set(result.events[0].odds.map(q=>q.bookmaker))];
  assert.equal(bookmakers.length, 2, 'a stale API-Football Bet365 quote must never be joined in as a valid reference');
  assert.equal(bookmakers.some(b=>b.toLowerCase()==='bet365'), false);
});

test('API-Football Bet365 seed sin fixture exacto en The Odds API: nunca se mezcla con un fixture distinto', async()=>{
  const kickoff=futureKickoff(), freshIso=new Date().toISOString();
  const e=env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  const fetchImpl=routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response({}, 429)],
    ...theOddsApiRoutes({ kickoff, freshIso }),
    ...apiFootballRoutes(apiFootballBet365OddsResponse({ home:'Sevilla', away:'Betis', update:freshIso }))
  ]);
  const result=await activeDiscoveryFeed(e, fetchImpl);
  assert.equal(result.events.length, 2, 'the unmatched API-Football fixture must be appended standalone, never merged into an unrelated fixture');
  const realMadridEvent=result.events.find(event=>event.homeTeam===REAL_MADRID);
  const sevillaEvent=result.events.find(event=>event.homeTeam==='Sevilla');
  assert.equal([...new Set(realMadridEvent.odds.map(q=>q.bookmaker))].length, 2, 'the original real peer fixture keeps only its own 2 real peer bookmakers');
  assert.equal([...new Set(sevillaEvent.odds.map(q=>q.bookmaker))].some(b=>b.toLowerCase()==='bet365'), true, 'the standalone Bet365-only fixture is present, not fabricated into the wrong event');
});

test('API-Football sin cuotas Bet365 disponibles: el discovery sigue fail-closed sin Bet365', async()=>{
  const kickoff=futureKickoff(), freshIso=new Date().toISOString();
  const e=env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  const fetchImpl=routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response({}, 429)],
    ...theOddsApiRoutes({ kickoff, freshIso }),
    ...apiFootballRoutes({ response:[] })
  ]);
  const result=await activeDiscoveryFeed(e, fetchImpl);
  assert.equal(result.events.length, 1);
  const bookmakers=[...new Set(result.events[0].odds.map(q=>q.bookmaker))];
  assert.equal(bookmakers.length, 2, 'no Bet365 quote must be fabricated when API-Football genuinely has none fresh');
  assert.equal(bookmakers.some(b=>b.toLowerCase()==='bet365'), false);
});

test('The Odds API falla por completo: no rompe la ruta -- orchestrateProviderFetch cae a api-football', async()=>{
  const e=env();
  const fetchImpl=routedFetch([
    [p=>p.hostname==='api.the-odds-api.com', () => { throw new Error('network_error'); }],
    [p=>p.hostname==='v3.football.api-sports.io'&&p.pathname==='/odds', () => response({ response:[{ fixture:{id:'f1',date:futureKickoff()}, league:{name:'L'}, teams:{home:{name:REAL_MADRID},away:{name:BARCELONA}}, bookmakers:[{ name:'Book', bets:[{ name:'match_winner', values:[{ value:'Home', odd:'2.2' }] }] }] }] })]
  ]);
  const out=await orchestrateProviderFetch({ env:e, allowRemote:true, requestedProvider:'the-odds-api', fetchImpl });
  assert.equal(out.ok, true);
  assert.equal(out.fallbackUsed, true);
  assert.equal(out.selectedProvider, 'api-football');
  assert.equal(out.attempts[0].providerId, 'the-odds-api');
  assert.equal(out.attempts[0].ok, false);
});

test('odds-api.io recupera en un ciclo posterior: ambos flujos se combinan de nuevo correctamente', async()=>{
  const kickoff=futureKickoff(), freshIso=new Date().toISOString();
  const e=env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  const degraded=await activeDiscoveryFeed(e, routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response({}, 429)],
    ...theOddsApiRoutes({ kickoff, freshIso })
  ]));
  assert.equal([...new Set(degraded.events[0].odds.map(q=>q.bookmaker))].some(b=>b.toLowerCase()==='bet365'), false);
  const recovered=await activeDiscoveryFeed(e, routedFetch([
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/events', () => response(oddsApiIoCatalog(kickoff))],
    [p=>p.hostname==='api.odds-api.io'&&p.pathname==='/v3/odds', () => response(bet365ReferenceOdds(freshIso))],
    ...theOddsApiRoutes({ kickoff, freshIso })
  ]));
  const recoveredBookmakers=[...new Set(recovered.events[0].odds.map(q=>q.bookmaker))];
  assert.equal(recoveredBookmakers.length, 3);
  assert.equal(recoveredBookmakers.some(b=>b.toLowerCase()==='bet365'), true);
});

test('quoteIdentity/mergeProviderEvents: duplicado exacto entre proveedores no cuenta dos veces', () => {
  const primary=[{ id:'e1', homeTeam:REAL_MADRID, awayTeam:BARCELONA, kickoff:futureKickoff(), odds:[{ bookmaker:'Bet365', market:'match_winner', selection:'home', decimalOdd:2.0, timestamp:new Date().toISOString() }] }];
  const secondary=[{ id:'e1-dup', homeTeam:REAL_MADRID, awayTeam:BARCELONA, kickoff:futureKickoff(), odds:[{ bookmaker:'Bet365', market:'match_winner', selection:'home', decimalOdd:2.05, timestamp:new Date().toISOString() }] }];
  const merged=mergeProviderEvents(primary, secondary);
  assert.equal(merged.length, 1, 'same fixture must not be duplicated');
  assert.equal(merged[0].odds.length, 1, 'the exact same bookmaker/market/selection/period/line must collapse to one quote, not two');
});

test('quoteIdentity: exact market/line mismatch nunca se une como si fueran el mismo mercado', () => {
  const a={ bookmaker:'Pinnacle', market:'asian_handicap', selection:'home', period:'full_match', line:-0.5 };
  const b={ bookmaker:'Pinnacle', market:'asian_handicap', selection:'home', period:'full_match', line:-1.0 };
  assert.notEqual(quoteIdentity(a), quoteIdentity(b), 'different lines for the same bookmaker/market/selection must never share an identity');
  const primary=[{ id:'e1', homeTeam:REAL_MADRID, awayTeam:BARCELONA, kickoff:futureKickoff(), odds:[a] }];
  const secondary=[{ id:'e1-dup', homeTeam:REAL_MADRID, awayTeam:BARCELONA, kickoff:futureKickoff(), odds:[b] }];
  const merged=mergeProviderEvents(primary, secondary);
  assert.equal(merged[0].odds.length, 2, 'both distinct lines must survive the merge as separate quotes');
});

test('payload inválido', async()=>{
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'', BETPRO_FEED_PROVIDER_URL:'' }), allowRemote:true, requestedProvider:'the-odds-api', fetchImpl:async()=>response({ nope:true }) });
  assert.equal(out.attempts[0].errorType, 'INVALID_RESPONSE');
});

test('respuesta vacía', async()=>{
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'', BETPRO_FEED_PROVIDER_URL:'' }), allowRemote:true, requestedProvider:'the-odds-api', fetchImpl:async()=>response([]) });
  assert.equal(out.attempts[0].errorType, 'EMPTY_RESPONSE');
});

// 2026-08-07 (issue #837): real evidence (production-pick-truth-run 21:29:02Z, 20 consecutive
// api-football failures) showed a provider whose entire raw response happened to have zero
// quotes under the freshness window get thrown away wholesale as ALL_PROVIDERS_FAILED -- even
// though it was a genuinely valid HTTP response with real fixtures. The per-quote freshness bar
// (MAX_QUOTE_AGE_MS, unchanged) still applies -- correctly, once, at the right granularity -- in
// feed-pipeline.js's buildMarketConsensus() (see tests/market-consensus.test.js's 'stale_quote'
// coverage). This orchestrator-level gate must never re-decide freshness a second time by
// discarding the whole provider.
test('todas las quotes obsoletas ya no bloquean al proveedor: el fixture se conserva para el filtrado por quote', async()=>{
  const old = new Date(Date.now()-3600_000).toISOString();
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'' }), allowRemote:true, requestedProvider:'generic', fetchImpl:async()=>response(feed(old)) });
  assert.equal(out.ok, true, 'a valid HTTP response with real fixtures must not become a provider failure');
  assert.equal(out.blocked, false);
  assert.equal(out.raw.events.length, 1, 'the fixture must survive so buildMarketConsensus() can filter it by quote');
  assert.equal(out.freshness.marketsAccepted, 0);
  assert.equal(out.freshness.marketsDiscarded, 1);
  assert.equal(out.attempts[0].ok, true);
  assert.equal(out.attempts[0].freshness.marketsAccepted, 0);
});

test('mezcla de quotes frescas y obsoletas: solo las frescas cuentan como aceptadas a nivel de proveedor', async()=>{
  const fresh = new Date().toISOString(), stale = new Date(Date.now()-3600_000).toISOString();
  const mixed = { events:[{ id:'e1', sport:'football', competition:'Test', startsAt:future(), homeTeam:'A', awayTeam:'B', status:'scheduled', odds:[
    { market:'match_winner', selection:'home', decimalOdd:2.1, bookmaker:'book-a', timestamp:fresh },
    { market:'match_winner', selection:'home', decimalOdd:2.0, bookmaker:'book-b', timestamp:stale }
  ] }] };
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'' }), allowRemote:true, requestedProvider:'generic', fetchImpl:async()=>response(mixed) });
  assert.equal(out.ok, true);
  assert.equal(out.freshness.marketsAccepted, 1);
  assert.equal(out.freshness.marketsDiscarded, 1);
  assert.equal(out.raw.events[0].odds.length, 2, 'both quotes stay on the fixture; per-quote rejection happens downstream, not here');
});

test('frontera de frescura de 900s: una quote exactamente en el límite cuenta como aceptada', async()=>{
  const boundary = new Date(Date.now()-900_000).toISOString();
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'' }), allowRemote:true, requestedProvider:'generic', fetchImpl:async()=>response(feed(boundary)) });
  assert.equal(out.ok, true);
  assert.equal(out.freshness.marketsAccepted, 1, 'exactly 900s old must still count as fresh (age<=windowSeconds)');
  assert.equal(out.freshness.marketsDiscarded, 0);
});

test('fallback correcto usa siguiente proveedor', async()=>{
  let calls=0;
  const out = await orchestrateProviderFetch({ env:env(), allowRemote:true, requestedProvider:'the-odds-api', fetchImpl:async()=>{ calls++; if(calls===1) return response({},429); return response({ response:[{ fixture:{id:'f1',date:future()}, league:{name:'L'}, teams:{home:{name:'A'},away:{name:'B'}}, bookmakers:[{ name:'Book', bets:[{ name:'match_winner', values:[{ value:'A', odd:'2.2'}] }] }] }] }); } });
  assert.equal(out.ok, true);
  assert.equal(out.fallbackUsed, true);
  assert.equal(out.selectedProvider, 'api-football');
});

test('todos los proveedores fallan devuelve bloqueado', async()=>{
  const out = await orchestrateProviderFetch({ env:env(), allowRemote:true, requestedProvider:'auto', fetchImpl:async()=>response({},500) });
  assert.equal(out.blocked, true);
  assert.equal(out.errorType, 'ALL_PROVIDERS_FAILED');
});

// 2026-09-16 (real CEO report: "no he recibido nada hoy en premium/gratis/twitter" -- a real,
// same-day full outage). Real evidence captured a live diagnostic where every provider attempt
// failed and the operator-facing rejectionReasons list was completely empty -- attempts already
// carried a real providerId+errorType+message each, but ALL_PROVIDERS_FAILED never surfaced them,
// so nobody could tell WHY. This is a pure visibility fix: it must never change which provider
// gets selected or how a failure is otherwise handled.
test('todos los proveedores fallan: rejectionReasons expone el motivo real de cada intento, no una lista vacía', async()=>{
  const out = await orchestrateProviderFetch({ env:env(), allowRemote:true, requestedProvider:'auto', fetchImpl:async()=>response({},500) });
  assert.equal(out.errorType, 'ALL_PROVIDERS_FAILED');
  assert.ok(out.rejectionReasons && Object.keys(out.rejectionReasons).length > 0, 'a real ALL_PROVIDERS_FAILED must never render an empty rejection reason list');
  assert.ok(Object.values(out.rejectionReasons).every(count => count > 0));
});

// 2026-09-16 (same real CEO report): a real production diagnostic captured this exact Cloudflare
// Workers runtime error during a live-fetch attempt -- previously it fell through to the generic
// NETWORK_ERROR bucket, indistinguishable from a real connectivity failure. This is the same class
// of bug already diagnosed once in api-football-backpressure.js's own module-level queue (fixed
// there via QUEUE_STALE_MS); classifying it distinctly here does not fix the underlying cross-
// invocation I/O reuse, but makes the next occurrence immediately diagnosable instead of hidden.
test('un error real de "I/O en nombre de una request distinta" de Cloudflare se clasifica de forma distinguible, no como NETWORK_ERROR genérico', async()=>{
  const out = await orchestrateProviderFetch({ env:env(), allowRemote:true, requestedProvider:'auto', fetchImpl:async()=>{ throw new Error('Cannot perform I/O on behalf of a different request. I/O objects (such as streams, request/response bodies, and others) created in the context of one request handler cannot be accessed from a different request\'s handler. (I/O type: SpanParent)'); } });
  assert.equal(out.errorType, 'ALL_PROVIDERS_FAILED');
  assert.ok(Object.keys(out.rejectionReasons).some(key => key.includes('CROSS_REQUEST_IO_ERROR')), 'must be classified distinctly, not silently folded into NETWORK_ERROR');
});

// 2026-08-06 real evidence (audit-only scan run 31130500220): API-Football planned 5, executed 6,
// successful 4, rateLimited 2 in the same real cycle -- yet the whole attempt used to be thrown
// away by fetchApiFootballPrematchFeed the moment the rate-limited page hit, so this exact same
// scenario (real, already-parsed odds on an earlier page, a real 429 on a later one) would have
// reached this orchestrator as attempt.ok=false and produced ALL_PROVIDERS_FAILED with zero
// events -- even though real, governable odds had already been obtained.
test('datos parciales reales de API-Football (una página válida, la siguiente con 429) evitan ALL_PROVIDERS_FAILED', async()=>{
  let calls=0;
  const out = await orchestrateProviderFetch({
    env:env(),
    allowRemote:true,
    requestedProvider:'api-football',
    fetchImpl:async()=>{
      calls++;
      if(calls===1) return response({ paging:{current:1,total:2}, response:[{ fixture:{id:'f1',date:future()}, league:{name:'L'}, teams:{home:{name:'A'},away:{name:'B'}}, bookmakers:[{ name:'Book', bets:[{ name:'match_winner', values:[{ value:'A', odd:'2.2'}] }] }] }] });
      return response({},429);
    }
  });
  assert.equal(out.ok, true, 'the already-obtained page must count as a real success, not ALL_PROVIDERS_FAILED');
  assert.notEqual(out.errorType, 'ALL_PROVIDERS_FAILED');
  assert.equal(out.selectedProvider, 'api-football');
  assert.equal(out.raw.events.length, 1);
});

test('presupuesto diario agotado bloquea llamadas', async()=>{
  const e=env({ BETPRO_PROVIDER_DAILY_BUDGET:'0' });
  let calls=0;
  const out = await orchestrateProviderFetch({ env:e, allowRemote:true, requestedProvider:'auto', fetchImpl:async()=>{ calls++; return response(feed()); } });
  assert.equal(calls, 0);
  assert.equal(out.blocked, true);
});

test('contadores KV registran éxitos', async()=>{
  const e=env();
  const out = await orchestrateProviderFetch({ env:e, allowRemote:true, requestedProvider:'generic', fetchImpl:async()=>response(feed()) });
  assert.equal(out.ok, true);
  const rows = await registry(e);
  assert.equal(rows.find(r=>r.providerId==='generic').quota.successes, 1);
});

test('redacción de secretos', ()=>{
  assert.equal(redactText('authorization: Bearer abc apiKey=secret'), 'authorization=[REDACTED] abc apiKey=[REDACTED]');
});

test('fixture por defecto y pipeline dry-run completo sin externos', async()=>{
  const out = await runFeedPickPipeline({ env:env() });
  assert.equal(out.dryRun, true);
  assert.equal(out.selectedProvider, 'fixture');
  assert.equal(out.externalEffects.telegramSent, false);
  assert.ok(out.bestPick);
});

test('proveedor remoto bloqueado sin confirmación', async()=>{
  let calls=0;
  const out = await runFeedPickPipeline({ env:env(), source:'remote', requestedProvider:'generic', fetchImpl:async()=>{ calls++; return response(feed()); } });
  assert.equal(calls, 0);
  assert.equal(out.ok, false);
  assert.equal(out.metrics.providerError, 'REMOTE_NOT_CONFIRMED');
});

test('respuesta operativa completa y serializable', async()=>{
  const out = await runFeedPickPipeline({ env:env(), source:'remote', requestedProvider:'generic', allowRemote:true, fetchImpl:async()=>response(feed()) });
  for (const key of ['dryRun','requestedProvider','selectedProvider','fallbackUsed','attempts','providerHealth','startedAt','completedAt','durationMs','quota','freshness','eventsReceived','opportunitiesAccepted','opportunitiesRejected','rejectionReasons','bestPick','picks','blocked','metrics','twitterPreview','telegramPreview','externalEffects']) assert.ok(Object.hasOwn(out,key), key);
  assert.doesNotThrow(()=>JSON.stringify(out));
});
