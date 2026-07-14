const test = require('node:test');
const assert = require('node:assert/strict');
const { registry, selectProvider, orchestrateProviderFetch, redactText, shouldUseActiveDiscovery } = require('../../src/ingestion/provider-orchestrator');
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

test('readiness protegida activa descubrimiento aunque exista URL fija', ()=>{
  assert.equal(shouldUseActiveDiscovery({
    selectedProvider:'the-odds-api',
    requestedProvider:'the-odds-api',
    runtimeEnv:{ BETPRO_ODDS_API_IO_KEY:'configured', BETPRO_THE_ODDS_API_URL:'https://fixed.test/v4/sports/soccer_epl/odds' }
  }), true);
});

test('URL fija aislada conserva adaptador legacy sin referencia Bet365', ()=>{
  assert.equal(shouldUseActiveDiscovery({
    selectedProvider:'the-odds-api',
    requestedProvider:'the-odds-api',
    runtimeEnv:{ BETPRO_THE_ODDS_API_URL:'https://fixed.test/v4/sports/soccer_epl/odds' }
  }), false);
});

test('otros proveedores nunca activan descubrimiento de The Odds API', ()=>{
  assert.equal(shouldUseActiveDiscovery({
    selectedProvider:'api-football',
    requestedProvider:'the-odds-api',
    runtimeEnv:{ BETPRO_ODDS_API_IO_KEY:'configured' }
  }), false);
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

test('payload inválido', async()=>{
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'', BETPRO_FEED_PROVIDER_URL:'' }), allowRemote:true, requestedProvider:'the-odds-api', fetchImpl:async()=>response({ nope:true }) });
  assert.equal(out.attempts[0].errorType, 'INVALID_RESPONSE');
});

test('respuesta vacía', async()=>{
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'', BETPRO_FEED_PROVIDER_URL:'' }), allowRemote:true, requestedProvider:'the-odds-api', fetchImpl:async()=>response([]) });
  assert.equal(out.attempts[0].errorType, 'EMPTY_RESPONSE');
});

test('datos obsoletos', async()=>{
  const old = new Date(Date.now()-3600_000).toISOString();
  const out = await orchestrateProviderFetch({ env:env({ BETPRO_API_FOOTBALL_KEY:'' }), allowRemote:true, requestedProvider:'generic', fetchImpl:async()=>response(feed(old)) });
  assert.equal(out.attempts[0].errorType, 'STALE_DATA');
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