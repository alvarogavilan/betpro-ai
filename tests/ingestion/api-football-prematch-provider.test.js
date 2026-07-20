const assert = require('node:assert/strict');
const test = require('node:test');
const {
  API_FOOTBALL_BASE_URL,
  fetchProviderFeed,
  normalizeApiFootballBaseUrl,
  apiFootballPrematchDates,
  apiFootballOddsUrl,
  withinPrematchHorizon
} = require('../../src/ingestion/provider-adapters');

function response(payload,status=200){return{ok:status>=200&&status<300,status,json:async()=>payload};}
function fixture(id,date,home='Home Club',away='Away Club'){return{fixture:{id,date},league:{id:1,name:'Test League'},teams:{home:{id:10,name:home},away:{id:20,name:away}}};}
function oddsRow(id,date){return{fixture:{id,date},league:{id:1,name:'Test League'},update:'2026-07-20T21:55:00.000Z',bookmakers:[{id:2,name:'Pinnacle',bets:[{id:1,name:'Match Winner',values:[{value:'Home',odd:'2.10'},{value:'Draw',odd:'3.20'},{value:'Away',odd:'3.40'}]}]}]};}
function env(url='https://configured.invalid/dashboard'){return{BETPRO_FEED_PROVIDER_ENABLED:'true',BETPRO_FEED_PROVIDER:'api-football',BETPRO_API_FOOTBALL_KEY:'test',BETPRO_API_FOOTBALL_URL:url,BETPRO_FEED_TIMEOUT_MS:'5000'};}

const now=Date.parse('2026-07-20T22:00:00.000Z');

test('normalizes any non-official configured URL to the official API-Football host',()=>{
  assert.equal(normalizeApiFootballBaseUrl('https://configured.invalid/dashboard'),API_FOOTBALL_BASE_URL);
  assert.equal(normalizeApiFootballBaseUrl('not a url'),API_FOOTBALL_BASE_URL);
  assert.equal(normalizeApiFootballBaseUrl('https://v3.football.api-sports.io/fixtures?live=all'),API_FOOTBALL_BASE_URL);
  assert.equal(new URL(apiFootballOddsUrl('https://configured.invalid/path','2026-07-20')).origin,API_FOOTBALL_BASE_URL);
});

test('builds only today and tomorrow date probes',()=>{
  assert.deepEqual(apiFootballPrematchDates(now),['2026-07-20','2026-07-21']);
  const url=new URL(apiFootballOddsUrl(API_FOOTBALL_BASE_URL,'2026-07-21'));
  assert.equal(url.pathname,'/odds');
  assert.equal(url.searchParams.get('date'),'2026-07-21');
  assert.equal(url.searchParams.get('timezone'),'UTC');
  assert.equal(url.searchParams.get('page'),'1');
});

test('uses the current date first and stops after one odds page plus one fixture batch',async()=>{
  const calls=[],kickoff='2026-07-20T23:00:00.000Z';
  const fetchImpl=async(url,options={})=>{
    const parsed=new URL(url);calls.push({origin:parsed.origin,path:parsed.pathname,query:Object.fromEntries(parsed.searchParams),key:options.headers?.['x-apisports-key']});
    if(parsed.pathname==='/odds')return response({errors:[],response:[oddsRow(123,kickoff)]});
    if(parsed.pathname==='/fixtures')return response({errors:[],response:[fixture(123,kickoff)]});
    throw new Error(`unexpected:${url}`);
  };
  const feed=await fetchProviderFeed(env(),fetchImpl,now);
  assert.equal(feed.source,'api-football');
  assert.equal(feed.events.length,1);
  assert.equal(feed.events[0].homeTeam,'Home Club');
  assert.equal(feed.events[0].awayTeam,'Away Club');
  assert.equal(feed.events[0].odds.length,3);
  assert.equal(feed.events[0].odds.every(row=>row.bookmaker==='Pinnacle'),true);
  assert.deepEqual(calls.map(call=>call.path),['/odds','/fixtures']);
  assert.equal(calls[0].query.date,'2026-07-20');
  assert.equal(calls.every(call=>call.origin===API_FOOTBALL_BASE_URL),true);
  assert.equal(calls.every(call=>call.key==='test'),true);
  assert.equal(feed.discovery.attempts.length,1);
});

test('probes tomorrow only when today has no usable odds and stays within four calls',async()=>{
  const calls=[],kickoff='2026-07-21T12:00:00.000Z';
  const fetchImpl=async(url)=>{
    const parsed=new URL(url);calls.push({path:parsed.pathname,date:parsed.searchParams.get('date')});
    if(parsed.pathname==='/odds'&&parsed.searchParams.get('date')==='2026-07-20')return response({errors:[],response:[]});
    if(parsed.pathname==='/odds'&&parsed.searchParams.get('date')==='2026-07-21')return response({errors:[],response:[oddsRow(456,kickoff)]});
    if(parsed.pathname==='/fixtures')return response({errors:[],response:[fixture(456,kickoff,'Tomorrow Home','Tomorrow Away')]});
    throw new Error(`unexpected:${url}`);
  };
  const feed=await fetchProviderFeed(env('https://v3.football.api-sports.io'),fetchImpl,now);
  assert.equal(feed.events.length,1);
  assert.equal(feed.events[0].homeTeam,'Tomorrow Home');
  assert.deepEqual(calls.map(call=>call.path),['/odds','/odds','/fixtures']);
  assert.ok(calls.length<=4);
  assert.deepEqual(feed.discovery.attempts,[{date:'2026-07-20',oddsRows:0},{date:'2026-07-21',oddsRows:1}]);
});

test('drops events outside the strict next-24-hour prematch horizon',()=>{
  assert.equal(withinPrematchHorizon({startsAt:'2026-07-21T21:59:59.000Z'},now),true);
  assert.equal(withinPrematchHorizon({startsAt:'2026-07-21T22:00:01.000Z'},now),false);
  assert.equal(withinPrematchHorizon({startsAt:'2026-07-20T21:59:59.000Z'},now),false);
});

test('surfaces API-Football payload errors instead of treating them as empty data',async()=>{
  await assert.rejects(
    ()=>fetchProviderFeed(env(),async()=>response({errors:{rateLimit:'Too many requests'},response:[]}),now),
    /api_football_error_Too many requests/
  );
});