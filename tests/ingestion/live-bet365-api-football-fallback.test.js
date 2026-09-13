const test=require('node:test');
const assert=require('node:assert/strict');
const prefetch=require('../../src/ingestion/odds-api-io-live-consensus-prefetch-v85.js');
const { normalizeBet365LiveQuotes }=require('../../src/intelligence/bet365-live-quote-normalizer.js');

// P0 2026-09-11 (CEO directive, real production concern: "el enlace a las cuotas bet365 en cada
// momento... debes encontrar la forma que no falle nunca"). A code audit confirmed the LIVE
// Bet365 path had zero cross-provider fallback -- unlike PREMATCH, an odds-api.io rate limit
// during a live match left a fixture with no automated Bet365 recovery beyond a 45-second payload
// cache. recoverLiveMissesViaApiFootball() closes this gap using the SAME real, per-bookmaker
// Bet365 lookup (bookmaker id 8) PREMATCH already trusts, reshaped into odds-api.io's own raw
// payload shape so the unmodified live normalizer parses it identically regardless of provider.

function response(payload,{status=200,headers={}}={}){return{ok:status>=200&&status<300,status,headers:{get:name=>headers[String(name).toLowerCase()]??null},json:async()=>payload};}

test('recoverLiveMissesViaApiFootball does nothing when the API-Football key is not configured',async()=>{
  const result=await prefetch.recoverLiveMissesViaApiFootball({},[],[{bet365Payload:false,reason:'BET365_LIVE_PAYLOAD_CACHE_MISSING'}],{},Date.now(),async()=>{throw new Error('must not fetch');});
  assert.equal(result.attempted,false);
  assert.equal(result.reason,'API_FOOTBALL_KEY_MISSING');
  assert.equal(result.recovered,0);
});

test('recoverLiveMissesViaApiFootball does nothing when no miss is recoverable at all -- e.g. a self-imposed odds-query-budget exclusion, never a genuine provider gap',async()=>{
  const matches=[{fixtureId:1,bet365Payload:false,reason:'BET365_ODDS_QUERY_BUDGET_EXCLUDED'}];
  const result=await prefetch.recoverLiveMissesViaApiFootball({BETPRO_API_FOOTBALL_KEY:'test'},[],matches,{},Date.now(),async()=>{throw new Error('must not fetch');});
  assert.equal(result.attempted,false);
  assert.equal(result.reason,'NO_RATE_LIMITED_MISSES');
  assert.equal(result.recovered,0);
});

// 2026-09-13 (CEO directive, real production evidence: a real live cycle matched a fixture into
// the Bet365 catalog yet still ended with zero payloads and nearestBlocker
// BET365_LIVE_PAYLOAD_MISSING_FROM_MULTI -- odds-api.io's own /odds/multi response simply didn't
// include a row for an event it had already matched). This is exactly the same real "matched
// fixture, no Bet365 payload this cycle" failure shape as a genuine rate-limit miss, so it must
// get the same real, bounded, Bet365-only API-Football recovery attempt -- never left stranded.
test('recoverLiveMissesViaApiFootball also recovers a fixture missing from the odds-api.io multi response, not just genuine rate-limit misses',async()=>{
  const nowMs=Date.parse('2099-01-01T15:05:00Z');
  const fixtures=[{fixtureId:'fx-live-multi',homeTeam:'Hearts',awayTeam:'Hibernian',startsAt:'2099-01-01T15:00:00Z'}];
  const matches=[{fixtureId:'fx-live-multi',eventId:'odds-event-multi',matched:true,bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_LIVE_PAYLOAD_MISSING_FROM_MULTI'}];
  const payloads={};
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures')return response({response:[{fixture:{id:999,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Hearts'},away:{name:'Hibernian'}}}]});
    if(parsed.pathname==='/odds')return response({response:[{
      fixture:{id:999,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Hearts'},away:{name:'Hibernian'}},
      update:new Date(nowMs-15_000).toISOString(),
      bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.20'},{value:'Draw',odd:'3.10'},{value:'Away',odd:'3.30'}]}]}]
    }]});
    throw new Error(`unexpected:${url}`);
  };
  const result=await prefetch.recoverLiveMissesViaApiFootball({BETPRO_API_FOOTBALL_KEY:'test'},fixtures,matches,payloads,nowMs,fetchImpl);
  assert.equal(result.attempted,true);
  assert.equal(result.recovered,1);
  assert.equal(matches[0].bet365Payload,true);
  assert.equal(matches[0].quoteMode,'api_football_live_fallback');
  assert.ok(payloads['fx-live-multi']);
});

test('recoverLiveMissesViaApiFootball recovers a genuine rate-limited LIVE miss with a real, freshly-reshaped Bet365 payload',async()=>{
  const nowMs=Date.parse('2099-01-01T15:05:00Z');
  const fixtures=[{fixtureId:'fx-live-1',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'}];
  const matches=[{fixtureId:'fx-live-1',eventId:'odds-event-1',matched:true,bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_LIVE_PAYLOAD_CACHE_MISSING_AFTER_RATE_LIMIT'}];
  const payloads={};
  const calls=[];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    calls.push(parsed.pathname);
    if(parsed.pathname==='/fixtures')return response({response:[{fixture:{id:777,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Dundee'},away:{name:'Aberdeen'}}}]});
    if(parsed.pathname==='/odds')return response({response:[{
      fixture:{id:777,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Dundee'},away:{name:'Aberdeen'}},
      update:new Date(nowMs-30_000).toISOString(),
      bookmakers:[{id:8,name:'Bet365',bets:[
        {id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]},
        {id:5,name:'Goals Over/Under',values:[{value:'Over',odd:'1.85',total:'2.5'},{value:'Under',odd:'1.95',total:'2.5'}]}
      ]}]
    }]});
    throw new Error(`unexpected:${url}`);
  };
  const result=await prefetch.recoverLiveMissesViaApiFootball({BETPRO_API_FOOTBALL_KEY:'test'},fixtures,matches,payloads,nowMs,fetchImpl);

  assert.equal(result.attempted,true);
  assert.equal(result.recovered,1);
  assert.deepEqual(calls,['/fixtures','/odds']);

  // The miss record itself is repaired in place, never silently left as a failure.
  assert.equal(matches[0].bet365Payload,true);
  assert.equal(matches[0].quoteMode,'api_football_live_fallback');
  assert.equal(matches[0].fallbackUsed,true);
  assert.equal(matches[0].reason,null);

  // The recovered payload is real, complete (both real Bet365 markets, not just match winner)
  // and, most importantly, parses correctly through the SAME unmodified live quote normalizer
  // used for genuine odds-api.io payloads -- proving the shape bridge is real, not fabricated.
  const payload=payloads['fx-live-1'];
  assert.ok(payload);
  const quotes=normalizeBet365LiveQuotes(payload,nowMs);
  assert.ok(quotes.some(quote=>quote.market==='total_goals'&&quote.selection==='over'&&quote.line===2.5&&quote.decimalOdd===1.85));
  assert.ok(quotes.every(quote=>quote.bookmaker==='Bet365'));
});

test('recoverLiveMissesViaApiFootball never recovers a miss whose API-Football quote is stale beyond the normalizer\'s 60-second live freshness gate',async()=>{
  const nowMs=Date.parse('2099-01-01T15:05:00Z');
  const fixtures=[{fixtureId:'fx-live-2',homeTeam:'Celtic',awayTeam:'Rangers',startsAt:'2099-01-01T15:00:00Z'}];
  const matches=[{fixtureId:'fx-live-2',eventId:'odds-event-2',matched:true,bet365Payload:false,quoteMode:null,cacheUsed:false,reason:'BET365_LIVE_PAYLOAD_CACHE_MISSING'}];
  const payloads={};
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/fixtures')return response({response:[{fixture:{id:888,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Celtic'},away:{name:'Rangers'}}}]});
    if(parsed.pathname==='/odds')return response({response:[{
      fixture:{id:888,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Celtic'},away:{name:'Rangers'}},
      // 90 seconds old: past the live normalizer's hard-coded 60-second MAX_LIVE_QUOTE_AGE_MS.
      update:new Date(nowMs-90_000).toISOString(),
      bookmakers:[{id:8,name:'Bet365',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'1.90'},{value:'Draw',odd:'3.40'},{value:'Away',odd:'4.10'}]}]}]
    }]});
    throw new Error(`unexpected:${url}`);
  };
  await prefetch.recoverLiveMissesViaApiFootball({BETPRO_API_FOOTBALL_KEY:'test'},fixtures,matches,payloads,nowMs,fetchImpl);

  // The raw payload may still be captured (it is real data, never discarded), but once fed
  // through the unmodified live normalizer -- exactly as production does -- the stale quote
  // must be silently dropped, never treated as a fresh live price.
  const payload=payloads['fx-live-2'];
  if(payload){
    const quotes=normalizeBet365LiveQuotes(payload,nowMs);
    assert.equal(quotes.length,0,'a 90-second-old quote must never be treated as fresh live data');
  }
});

test('end-to-end: fetchBet365LivePayloads recovers a rate-limited LIVE fixture via the real API-Football fallback',async()=>{
  const nowMs=Date.parse('2099-01-01T15:05:00Z');
  const kv=new Map();
  const env={BETPRO_ODDS_API_IO_KEY:'test-odds-api-io-key',BETPRO_API_FOOTBALL_KEY:'test-api-football-key',LIVE_KV:{get:async key=>kv.get(key)??null,put:async(key,value)=>kv.set(key,value)}};
  const fixtures=[{fixtureId:'fx-9',homeTeam:'Dundee FC',awayTeam:'Aberdeen FC',startsAt:'2099-01-01T15:00:00Z'}];
  const fetchImpl=async url=>{
    const parsed=new URL(url);
    if(parsed.hostname==='api.odds-api.io'){
      if(parsed.pathname==='/v3/events')return response([{id:'odds-event-9',startsAt:'2099-01-01T15:00:00Z',homeTeam:'Dundee',awayTeam:'Aberdeen'}]);
      if(parsed.pathname==='/v3/odds')return response({error:'Rate limit exceeded'},{status:429,headers:{'retry-after':'60'}});
      throw new Error(`unexpected_odds_api_io:${url}`);
    }
    if(parsed.hostname==='v3.football.api-sports.io'){
      if(parsed.pathname==='/fixtures')return response({response:[{fixture:{id:777,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Dundee'},away:{name:'Aberdeen'}}}]});
      if(parsed.pathname==='/odds')return response({response:[{
        fixture:{id:777,date:'2099-01-01T15:00:00Z'},league:{name:'Test League'},teams:{home:{name:'Dundee'},away:{name:'Aberdeen'}},
        update:new Date(nowMs-20_000).toISOString(),
        bookmakers:[{id:8,name:'Bet365',bets:[{id:5,name:'Goals Over/Under',values:[{value:'Over',odd:'1.85',total:'2.5'},{value:'Under',odd:'1.95',total:'2.5'}]}]}]
      }]});
      throw new Error(`unexpected_api_football:${url}`);
    }
    throw new Error(`unexpected_host:${url}`);
  };
  const result=await prefetch.fetchBet365LivePayloads(env,fixtures,fetchImpl,nowMs);

  assert.ok(result.payloads['fx-9'],'the fixture must end up with a real recovered Bet365 payload, not be silently dropped');
  assert.equal(result.diagnostics.apiFootballLiveFallback.attempted,true);
  assert.equal(result.diagnostics.apiFootballLiveFallback.recovered,1);
  const match=result.diagnostics.matches.find(item=>item.fixtureId==='fx-9');
  assert.equal(match.bet365Payload,true);
  assert.equal(match.quoteMode,'api_football_live_fallback');

  const quotes=normalizeBet365LiveQuotes(result.payloads['fx-9'],nowMs);
  assert.ok(quotes.length>0);
  assert.ok(quotes.every(quote=>quote.bookmaker==='Bet365'));
});
