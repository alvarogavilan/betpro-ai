const test = require('node:test');
const assert = require('node:assert/strict');
const { registry, selectProvider, orchestrateProviderFetch, redactText, activeDiscoveryFeed } = require('../../src/ingestion/provider-orchestrator');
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

test('429 de catálogo Bet365 se propaga desde el descubrimiento activo', async()=>{
  const e = env({ BETPRO_ODDS_API_IO_KEY:'bet365-key' });
  await assert.rejects(
    activeDiscoveryFeed(e, async url => {
      assert.match(url, /api\.odds-api\.io\/v3\/events/);
      return response({}, 429);
    }),
    /odds_api_io_http_429/
  );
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
