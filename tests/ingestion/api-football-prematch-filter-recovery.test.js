const assert = require('node:assert/strict');
const test = require('node:test');
const {
  API_FOOTBALL_BASE_URL,
  configuredApiFootballFilters,
  apiFootballPrematchUrls,
  fetchProviderFeed
} = require('../../src/ingestion/provider-adapters');

const NOW=Date.parse('2026-07-20T22:30:00.000Z');
function env(url){return{BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'api-football',BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:url,BETPRO_FEED_TIMEOUT_MS:'5000'};}
function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}
function oddsRow(id,date){return{fixture:{id},league:{name:'Test League'},update:'2026-07-20T22:25:00.000Z',bookmakers:[{name:'Pinnacle',bets:[{name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]}]};}
function fixture(id,date){return{fixture:{id,date},league:{name:'Test League'},teams:{home:{name:'Home Club'},away:{name:'Away Club'}}};}

test('ignores filters from an unsafe host and rebuilds official today and tomorrow URLs',()=>{
  const configured='https://legacy.invalid/odds?date=2020-01-01&bookmaker=8';
  assert.deepEqual(configuredApiFootballFilters(env(configured),NOW),{});
  const urls=apiFootballPrematchUrls(env(configured),NOW);
  assert.equal(urls.length,2);
  assert.deepEqual(urls.map(value=>new URL(value).searchParams.get('date')),['2026-07-20','2026-07-21']);
  assert.equal(urls.every(value=>new URL(value).origin===API_FOOTBALL_BASE_URL),true);
});

test('drops official dates outside the governed today-or-tomorrow window',()=>{
  const configured='https://v3.football.api-sports.io/odds?date=2026-07-10&bookmaker=8';
  assert.deepEqual(configuredApiFootballFilters(env(configured),NOW),{});
  const urls=apiFootballPrematchUrls(env(configured),NOW);
  assert.deepEqual(urls.map(value=>new URL(value).searchParams.get('date')),['2026-07-20','2026-07-21']);
});

test('preserves a current official date and supplementary bookmaker filter',()=>{
  const configured='https://v3.football.api-sports.io/odds?date=2026-07-21&bookmaker=8';
  const filters=configuredApiFootballFilters(env(configured),NOW);
  assert.deepEqual(filters,{date:'2026-07-21',bookmaker:'8'});
  const urls=apiFootballPrematchUrls(env(configured),NOW);
  assert.equal(urls.length,1);
  const parsed=new URL(urls[0]);
  assert.equal(parsed.searchParams.get('date'),'2026-07-21');
  assert.equal(parsed.searchParams.get('bookmaker'),'8');
  assert.equal(parsed.searchParams.get('timezone'),'UTC');
});

test('keeps complete today-and-tomorrow coverage while deduplicating an event inside twenty-four hours',async()=>{
  const calls=[],kickoff='2026-07-20T23:30:00.000Z';
  const feed=await fetchProviderFeed(env('https://legacy.invalid/fixtures?live=all'),async url=>{
    const parsed=new URL(url);calls.push(parsed);
    if(parsed.pathname==='/odds')return response({errors:[],response:[oddsRow(10,kickoff)]});
    if(parsed.pathname==='/fixtures')return response({errors:[],response:[fixture(10,kickoff)]});
    throw new Error(`unexpected:${url}`);
  },NOW);
  assert.equal(feed.events.length,1);
  assert.equal(feed.events[0].homeTeam,'Home Club');
  assert.equal(feed.events[0].odds.length,3);
  assert.deepEqual(calls.map(call=>call.pathname),['/odds','/fixtures','/odds','/fixtures']);
  assert.equal(feed.discovery.stoppedEarly,false);
  assert.equal(feed.discovery.attempts.length,2);
});

test('tries tomorrow after an empty today response and never exceeds four calls',async()=>{
  const calls=[],kickoff='2026-07-21T12:00:00.000Z';
  const feed=await fetchProviderFeed(env('https://legacy.invalid/fixtures?live=all'),async url=>{
    const parsed=new URL(url);calls.push(parsed);
    if(parsed.pathname==='/odds'&&parsed.searchParams.get('date')==='2026-07-20')return response({errors:[],response:[]});
    if(parsed.pathname==='/odds'&&parsed.searchParams.get('date')==='2026-07-21')return response({errors:[],response:[oddsRow(20,kickoff)]});
    if(parsed.pathname==='/fixtures')return response({errors:[],response:[fixture(20,kickoff)]});
    throw new Error(`unexpected:${url}`);
  },NOW);
  assert.equal(feed.events.length,1);
  assert.deepEqual(calls.map(call=>call.pathname),['/odds','/odds','/fixtures']);
  assert.ok(calls.length<=4);
  assert.equal(feed.discovery.attempts.length,2);
});

test('rejects events beyond the next twenty-four hours and exposes provider payload errors',async()=>{
  const far='2026-07-22T23:00:00.000Z';
  const empty=await fetchProviderFeed(env('https://legacy.invalid/fixtures?live=all'),async url=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/odds')return response({errors:[],response:[oddsRow(30,far)]});
    return response({errors:[],response:[fixture(30,far)]});
  },NOW);
  assert.deepEqual(empty.events,[]);
  // 2026-08-04: since #766 routed this call through the shared requestApiFootballRows() queue,
  // a real rate-limit-shaped error ("Too many requests") is now caught by isRateLimited() and
  // retried once before rejecting -- a more correct outcome than the old direct-fetch passthrough
  // (a bare `api_football_error_${text}` string with no retry, no classification, invisible to
  // the shared per-minute budget). Confirmed via classifyApiFootballError's own MINUTE_RATE_LIMITED
  // pattern (tests/intelligence/api-football-backpressure.test.js), not guessed.
  await assert.rejects(
    ()=>fetchProviderFeed(env('https://legacy.invalid/fixtures?live=all'),async()=>response({errors:{rateLimit:'Too many requests'},response:[]}),NOW),
    error=>{
      assert.equal(error.message,'api_football_rate_limited');
      assert.equal(error.rateLimited,true);
      assert.equal(error.classification,'MINUTE_RATE_LIMITED');
      return true;
    }
  );
});