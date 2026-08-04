const test = require('node:test');
const assert = require('node:assert/strict');
const {
  API_FOOTBALL_BASE_URL,
  API_FOOTBALL_MAX_PREMATCH_ROWS,
  API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE,
  apiFootballPrematchUrls,
  fetchProviderFeed,
  providerConfig
} = require('../../src/ingestion/provider-adapters');

const NOW=Date.parse('2099-08-12T23:30:00.000Z');
function env(extra={}){
  return {
    BETPRO_FEED_PROVIDER_ENABLED:'true',
    BETPRO_FEED_PROVIDER:'api-football',
    BETPRO_API_FOOTBALL_KEY:'fake',
    ...extra
  };
}
function response(payload){return{ok:true,json:async()=>payload};}

test('API-Football fallback is configured from the key even without a stored URL',()=>{
  const config=providerConfig(env(),NOW);
  assert.equal(config.provider,'api-football');
  assert.equal(config.urls.length,2);
  assert.equal(config.urls.every(url=>new URL(url).origin===API_FOOTBALL_BASE_URL),true);
  assert.equal(new URL(config.urls[0]).searchParams.get('date'),'2099-08-12');
  assert.equal(new URL(config.urls[1]).searchParams.get('date'),'2099-08-13');
  assert.equal(config.urls.every(url=>new URL(url).searchParams.get('page')==='1'),true);
});

test('unsafe configured host and live path are replaced by bounded official prematch URLs',()=>{
  const urls=apiFootballPrematchUrls(env({BETPRO_API_FOOTBALL_URL:'https://legacy.invalid/fixtures?live=all'}),NOW);
  assert.equal(urls.length,2);
  for(const url of urls){
    const parsed=new URL(url);
    assert.equal(parsed.origin,API_FOOTBALL_BASE_URL);
    assert.equal(parsed.pathname,'/odds');
    assert.equal(parsed.searchParams.has('live'),false);
    assert.equal(parsed.searchParams.get('page'),'1');
  }
});

test('an explicit official date inside twenty-four hours remains one request',()=>{
  const urls=apiFootballPrematchUrls(env({BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds?date=2099-08-13&bookmaker=8'}),NOW);
  assert.equal(urls.length,1);
  const parsed=new URL(urls[0]);
  assert.equal(parsed.origin,API_FOOTBALL_BASE_URL);
  assert.equal(parsed.pathname,'/odds');
  assert.equal(parsed.searchParams.get('date'),'2099-08-13');
  assert.equal(parsed.searchParams.get('bookmaker'),'8');
  assert.equal(parsed.searchParams.get('page'),'1');
});

test('fallback queries at most two dates and enriches the exact fixture through the official host',async()=>{
  const seen=[];
  const feed=await fetchProviderFeed(env({BETPRO_API_FOOTBALL_URL:'https://legacy.invalid/fixtures?live=all'}),async url=>{
    const parsed=new URL(url);
    seen.push(parsed);
    assert.equal(parsed.origin,API_FOOTBALL_BASE_URL);
    if(parsed.pathname==='/odds'&&parsed.searchParams.get('date')==='2099-08-12')return response({response:[]});
    if(parsed.pathname==='/odds'&&parsed.searchParams.get('date')==='2099-08-13')return response({response:[{
      fixture:{id:10},
      league:{name:'Test League'},
      update:'2099-08-12T23:29:00.000Z',
      bookmakers:[{name:'Book Three',bets:[{name:'Match Winner',values:[{value:'Home',odd:'2.1'},{value:'Draw',odd:'3.2'},{value:'Away',odd:'3.5'}]}]}]
    }]});
    if(parsed.pathname==='/fixtures')return response({response:[{
      fixture:{id:10,date:'2099-08-13T18:00:00.000Z'},
      league:{name:'Test League'},
      teams:{home:{name:'Home FC'},away:{name:'Away FC'}}
    }]});
    throw new Error(`unexpected_request:${url}`);
  },NOW);

  assert.deepEqual(seen.map(url=>url.pathname),['/odds','/odds','/fixtures']);
  assert.equal(seen[2].searchParams.get('ids'),'10');
  assert.equal(feed.events.length,1);
  assert.equal(feed.events[0].homeTeam,'Home FC');
  assert.equal(feed.events[0].awayTeam,'Away FC');
  assert.deepEqual(feed.events[0].odds.map(row=>row.selection),['home','draw','away']);
  assert.equal(feed.events[0].odds.every(row=>row.bookmaker==='Book Three'),true);
});

// 2026-08-04: real production evidence -- every real invocation observed this session showed
// this broad, unfiltered discovery path never once producing a usable candidate while its full
// pagination depth (previously 10 pages/date) let it legitimately occupy the real shared
// per-minute budget for minutes at a time, starving the actually-productive the-odds-api +
// third-bookmaker recovery path. This proves the bound is real (not just a renamed constant):
// a date with more pages than the limit stops fetching at the limit, not at the true page count.
test('pagination for a single date stops at the reduced page bound, not at the provider-reported total',async()=>{
  assert.equal(API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE,3);
  const seen=[];
  const trueTotalPages=API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE+2;
  const feed=await fetchProviderFeed(env({BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds?date=2099-08-12'}),async url=>{
    const parsed=new URL(url);
    seen.push(Number(parsed.searchParams.get('page')));
    return response({paging:{total:trueTotalPages},response:[{
      fixture:{id:seen.length,date:'2099-08-12T23:40:00.000Z'},
      league:{name:'Test League'},
      teams:{home:{name:`Home ${seen.length}`},away:{name:`Away ${seen.length}`}},
      update:'2099-08-12T23:29:00.000Z',
      bookmakers:[{name:'Book Three',bets:[{name:'Match Winner',values:[{value:'Home',odd:'2.1'}]}]}]
    }]});
  },NOW);
  assert.equal(seen.length,API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE);
  assert.deepEqual(seen,Array.from({length:API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE},(_,index)=>index+1));
  assert.equal(feed.discovery.stoppedEarly,true);
  assert.equal(feed.discovery.maxPagesPerDate,API_FOOTBALL_MAX_PREMATCH_PAGES_PER_DATE);
});

test('prematch response intake is hard-capped before fixture enrichment',async()=>{
  const rows=Array.from({length:API_FOOTBALL_MAX_PREMATCH_ROWS+15},(_,index)=>({
    fixture:{id:index+1,date:'2099-08-12T23:40:00.000Z'},
    league:{name:'Test League'},
    teams:{home:{name:`Home ${index}`},away:{name:`Away ${index}`}},
    update:'2099-08-12T23:29:00.000Z',
    bookmakers:[{name:'Book Three',bets:[{name:'Match Winner',values:[{value:'Home',odd:'2.1'}]}]}]
  }));
  let calls=0;
  const feed=await fetchProviderFeed(env({BETPRO_API_FOOTBALL_URL:'https://v3.football.api-sports.io/odds?date=2099-08-12'}),async()=>{calls++;return response({response:rows});},NOW);
  assert.equal(calls,1);
  assert.equal(feed.events.length,API_FOOTBALL_MAX_PREMATCH_ROWS);
});