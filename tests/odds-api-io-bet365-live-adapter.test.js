const test=require('node:test');
const assert=require('node:assert/strict');
const adapter=require('../src/ingestion/odds-api-io-bet365-live-adapter.js');
const prematchAdapter=require('../src/ingestion/odds-api-io-bet365-adapter.js');

class MemoryKV{
  constructor(){ this.map=new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

test('matches live events when normalized teams are exact',()=>{
  const fixture={ homeTeam:'Real Betis Balompié',awayTeam:'Sevilla FC' };
  const result=adapter.matchLiveEvent(fixture,[{ id:'a',home:'Real Betis Balompie',away:'Sevilla' }]);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'a');
});

test('matches conservative provider aliases without reversing teams',()=>{
  const fixture={ homeTeam:'FC Copenhagen',awayTeam:'Viborg' };
  const result=adapter.matchLiveEvent(fixture,[{ id:'a',home:'FC Copenhagen Denmark',away:'Viborg FF' }]);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'a');
});

test('rejects generic shared tokens and reversed fixtures',()=>{
  assert.equal(adapter.sameTeams({ homeTeam:'United City',awayTeam:'Sporting Club' },{ home:'United Town',away:'Sporting Lisbon' }),false);
  assert.equal(adapter.sameTeams({ homeTeam:'FC Copenhagen',awayTeam:'Viborg' },{ home:'Viborg FF',away:'FC Copenhagen Denmark' }),false);
});

test('rejects ambiguous live event matches',()=>{
  const fixture={ homeTeam:'Alpha FC',awayTeam:'Beta' };
  const result=adapter.matchLiveEvent(fixture,[{ id:'a',home:'Alpha',away:'Beta' },{ id:'b',home:'Alpha FC',away:'Beta CF' }]);
  assert.equal(result.matched,false);
  assert.equal(result.reason,'BET365_LIVE_EVENT_AMBIGUOUS');
});

test('reports bounded normalized nearest candidates without relaxing matching',()=>{
  const fixture={ homeTeam:'Tecnico Universitario',awayTeam:'Aucas' };
  const candidates=adapter.nearestLiveCandidates(fixture,[
    { id:'near',home:'Técnico U.',away:'SD Aucas' },
    { id:'far',home:'Alpha',away:'Beta' },
    { id:'partial',home:'Tecnico',away:'Other' }
  ]);
  assert.equal(candidates.length,2);
  assert.equal(candidates[0].eventId,'near');
  assert.equal(candidates[0].home,'tecnico u');
  assert.equal(candidates[0].away,'sd aucas');
  assert.ok(candidates[0].score>candidates[1].score);
  assert.equal(adapter.matchLiveEvent(fixture,[{ id:'near',home:'Técnico U.',away:'SD Aucas' }]).matched,false);
});

test('fetches Bet365 payload only for matched fixture',async()=>{
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    if(url.includes('/events')) return new Response(JSON.stringify([{ id:'evt-7',home:'Alpha',away:'Beta' }]),{ status:200 });
    if(url.includes('/odds')) return new Response(JSON.stringify({ updatedAt:'2026-07-15T20:40:00.000Z',bookmakers:{ Bet365:[] } }),{ status:200 });
    throw new Error(`unexpected_${url}`);
  };
  const result=await adapter.fetchBet365LivePayloads({ BETPRO_ODDS_API_IO_KEY:'test-key' },[{ fixtureId:777,homeTeam:'Alpha FC',awayTeam:'Beta' }],fetchImpl);
  assert.equal(Object.keys(result.payloads).length,1);
  assert.equal(result.diagnostics.matches[0].matched,true);
  assert.equal(calls.length,2);
});

test('includes nearest candidates for an unmatched fixture',async()=>{
  const fetchImpl=async url=>{
    if(url.includes('/events')) return new Response(JSON.stringify([{ id:'evt-8',home:'Tecnico U.',away:'SD Aucas' }]),{ status:200 });
    throw new Error(`unexpected_${url}`);
  };
  const result=await adapter.fetchBet365LivePayloads({ BETPRO_ODDS_API_IO_KEY:'test-key' },[{ fixtureId:778,homeTeam:'Tecnico Universitario',awayTeam:'Aucas' }],fetchImpl);
  assert.equal(Object.keys(result.payloads).length,0);
  assert.equal(result.diagnostics.matches[0].matched,false);
  assert.equal(result.diagnostics.matches[0].nearestCandidates[0].eventId,'evt-8');
});

// Forensic identity audit (this session): the club-noise word list only stripped
// fc/cf/sc/afc/club/deportivo/calcio, missing many other real club-type abbreviations (nk, fk, sk, ofk,
// pfc, bk, ac, as, cd, ud, sv, vfb, tsv, mtk, if, umf, ca, rc, dbk, kf) that appeared verbatim in real
// Bet365 catalog data this session (e.g. "Kolding IF", "UMF Njardvik", "CA Tembetary", "RC Recreativo",
// "NK Celje", "DBK Fortuna Hjoerring"). Once stripped, these become an exact single-token match against
// the fixture's own name via the existing equal-length branch of conservativeTeamAlias -- no relaxation
// of the (deliberate, separately tested) "shorter side needs >=2 tokens" contiguous-alias floor.
// NOTE: a case that still needs that floor (e.g. "Corinthians" vs "Corinthians SP", where "SP" is a
// Brazilian state qualifier, not a club-type word) is intentionally NOT fixed here -- see
// 'does not accept a one-token alias' in test/odds-api-io-live-team-alias.test.js, which proves that
// floor is an existing, deliberate safeguard against false positives, not an accidental bug.
test('resolves club-type-prefixed Bet365 catalog names against the bare team name once the prefix is recognized as noise',()=>{
  assert.equal(adapter.conservativeTeamAlias('NK Celje','Celje'),true);
  assert.equal(adapter.conservativeTeamAlias('Kolding IF','Kolding'),true);
  assert.equal(adapter.conservativeTeamAlias('UMF Njardvik','Njardvik'),true);
  assert.equal(adapter.conservativeTeamAlias('CA Tembetary','Tembetary'),true);
  assert.equal(adapter.conservativeTeamAlias('RC Recreativo','Recreativo'),true);
});
test('does not strip a real disambiguating qualifier that only looks like a club-type prefix',()=>{
  assert.equal(adapter.conservativeTeamAlias('Corinthians','Corinthians SP'),false,'SP is a state qualifier, not a club-type word, and the one-token floor stays intact');
});
test('matches a live event end to end once a club-type prefix is stripped down to the same single token',()=>{
  const fixture={ homeTeam:'CA Tembetary',awayTeam:'Resistencia' };
  const result=adapter.matchLiveEvent(fixture,[{ id:'evt-9',home:'Tembetary',away:'Resistencia' }]);
  assert.equal(result.matched,true);
  assert.equal(result.event.id,'evt-9');
});
test('uses a fresh bounded shared Bet365 catalog before spending another live catalog request',async()=>{
  const now=Date.parse('2026-07-20T16:45:00.000Z');
  const kv=new MemoryKV();
  await kv.put(prematchAdapter.CATALOG_CACHE_KEY,JSON.stringify({
    fetchedAt:'2026-07-20T16:40:00.000Z',
    events:[{ id:'evt-cache',startsAt:'2026-07-20T16:10:00.000Z',homeTeam:'Alpha FC',awayTeam:'Beta' }]
  }));
  const calls=[];
  const fetchImpl=async url=>{
    calls.push(url);
    assert.equal(url.includes('/events'),false);
    return new Response(JSON.stringify({ updatedAt:'2026-07-20T16:44:00.000Z',bookmakers:{ Bet365:[] } }),{ status:200 });
  };
  const result=await adapter.fetchBet365LivePayloads(
    { BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:kv },
    [{ fixtureId:779,homeTeam:'Alpha FC',awayTeam:'Beta' }],
    fetchImpl,
    now
  );
  assert.equal(calls.length,1);
  assert.equal(calls[0].includes('/odds'),true);
  assert.equal(result.diagnostics.catalogCache.used,true);
  assert.equal(result.diagnostics.catalogCache.source,'shared_prematch_catalog');
  assert.equal(result.diagnostics.matches[0].eventId,'evt-cache');
  assert.equal(Object.keys(result.payloads).length,1);
});

test('refreshes a shared Bet365 catalog older than the normal freshness window',async()=>{
  const now=Date.parse('2026-07-20T16:45:00.000Z');
  const kv=new MemoryKV();
  await kv.put(prematchAdapter.CATALOG_CACHE_KEY,JSON.stringify({
    fetchedAt:'2026-07-20T16:20:00.000Z',
    events:[{ id:'stale-cache',startsAt:'2026-07-20T16:30:00.000Z',homeTeam:'Alpha',awayTeam:'Beta' }]
  }));
  const calls=[];
  const result=await adapter.fetchLiveCatalog({ BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:kv },async url=>{
    calls.push(url);
    return new Response(JSON.stringify([{ id:'provider-live',home:'Gamma',away:'Delta' }]),{ status:200 });
  },now);
  assert.equal(calls.length,1);
  assert.equal(calls[0].includes('/events'),true);
  assert.equal(result.cache.used,false);
  assert.equal(result.cache.reason,'CATALOG_CACHE_MISSING_OR_EXPIRED');
  assert.equal(result.events[0].id,'provider-live');
});

test('reuses the bounded stale catalog while the provider cooldown is active',async()=>{
  const now=Date.parse('2026-07-20T16:45:00.000Z');
  const kv=new MemoryKV();
  await kv.put(prematchAdapter.CATALOG_CACHE_KEY,JSON.stringify({
    fetchedAt:'2026-07-20T16:20:00.000Z',
    events:[{ id:'stale-cache',startsAt:'2026-07-20T16:30:00.000Z',homeTeam:'Alpha',awayTeam:'Beta' }]
  }));
  await kv.put(adapter.RATE_LIMIT_COOLDOWN_KEY,JSON.stringify({
    until:'2026-07-20T17:00:00.000Z',reason:'ODDS_API_IO_RATE_LIMITED'
  }));
  const result=await adapter.fetchLiveCatalog(
    { BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:kv },
    async()=>{ throw new Error('must_not_call_provider'); },
    now,
    [{ fixtureId:780,homeTeam:'Alpha',awayTeam:'Beta' }]
  );
  assert.equal(result.suppressed,true);
  assert.equal(result.attempts.length,0);
  assert.equal(result.events.length,1);
  assert.equal(result.events[0].id,'stale-cache');
  assert.equal(result.cache.used,true);
  assert.equal(result.cache.usableAfterCooldown,true);
});

test('ignores shared catalog events outside the bounded live window',async()=>{
  const now=Date.parse('2026-07-20T16:45:00.000Z');
  const kv=new MemoryKV();
  await kv.put(prematchAdapter.CATALOG_CACHE_KEY,JSON.stringify({
    fetchedAt:'2026-07-20T16:40:00.000Z',
    events:[{ id:'future',startsAt:'2026-07-21T16:45:00.000Z',homeTeam:'Alpha',awayTeam:'Beta' }]
  }));
  const calls=[];
  const result=await adapter.fetchLiveCatalog({ BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:kv },async url=>{
    calls.push(url);
    return new Response(JSON.stringify([{ id:'provider-live',home:'Gamma',away:'Delta' }]),{ status:200 });
  },now);
  assert.equal(calls.length,1);
  assert.equal(result.cache.used,false);
  assert.equal(result.cache.reason,'NO_PLAUSIBLE_LIVE_EVENTS');
  assert.equal(result.events[0].id,'provider-live');
});

test('stops catalog fallback after 429 and shares verification cooldown',async()=>{
  const kv=new MemoryKV();
  const calls=[];
  const env={ BETPRO_ODDS_API_IO_KEY:'test-key',BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS:'60000',LIVE_KV:kv };
  const first=await adapter.fetchLiveCatalog(env,async url=>{
    calls.push(url);
    return new Response(JSON.stringify({ error:'rate limited' }),{ status:429 });
  });
  assert.equal(calls.length,1);
  assert.equal(first.attempts.length,1);
  assert.equal(first.cooldown.reason,'ODDS_API_IO_RATE_LIMITED');
  const stored=JSON.parse(await kv.get(adapter.RATE_LIMIT_COOLDOWN_KEY));
  assert.equal(stored.reason,'ODDS_API_IO_RATE_LIMITED');

  const second=await adapter.fetchLiveCatalog(env,async()=>{ throw new Error('must_not_call_provider'); });
  assert.equal(second.suppressed,true);
  assert.equal(second.events.length,0);
  assert.equal(second.attempts.length,0);
  assert.equal(second.cooldown.reason,'ODDS_API_IO_RATE_LIMITED');
});

test('uses provider reset headers for the shared 429 cooldown',async()=>{
  const kv=new MemoryKV();
  const reset=new Date(Date.now()+120000).toISOString();
  const env={ BETPRO_ODDS_API_IO_KEY:'test-key',BETPRO_ODDS_API_IO_VERIFY_COOLDOWN_MS:'60000',LIVE_KV:kv };
  const result=await adapter.fetchLiveCatalog(env,async()=>new Response(
    JSON.stringify({ error:'Rate limit exceeded. Please try again later.' }),
    { status:429,headers:{'x-ratelimit-limit':'5000','x-ratelimit-remaining':'0','x-ratelimit-reset':reset,'retry-after':'30'} }
  ));
  assert.equal(result.attempts[0].quota.limit,'5000');
  assert.equal(result.attempts[0].quota.remaining,'0');
  assert.equal(result.attempts[0].quota.reset,reset);
  assert.equal(result.cooldown.until,reset);
  assert.equal(result.cooldown.source,'x-ratelimit-reset');
  assert.equal(result.cooldown.detail,'Rate limit exceeded. Please try again later.');
  const stored=JSON.parse(await kv.get(adapter.RATE_LIMIT_COOLDOWN_KEY));
  assert.equal(stored.until,reset);
  assert.equal(stored.source,'x-ratelimit-reset');
});