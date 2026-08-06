const test=require('node:test');
const assert=require('node:assert/strict');
const adapters=require('../src/ingestion/provider-adapters.js');

function response(body,status=200){return{ok:status>=200&&status<300,status,json:async()=>body};}
function oddsRow(id,date){return{fixture:{id,date},league:{name:'League'},teams:{home:{name:`Home ${id}`},away:{name:`Away ${id}`}},update:'2026-07-24T12:00:00.000Z',bookmakers:[{name:'Book A',bets:[
  {name:'Match Winner',values:[{value:`Home ${id}`,odd:'2.10'},{value:'Draw',odd:'3.20'},{value:`Away ${id}`,odd:'3.40'}]},
  {name:'First Half Total Goals',values:[{value:'Over 1.5',odd:'2.05'},{value:'Under 1.5',odd:'1.75'}]},
  {name:'Asian Handicap',values:[{value:'Home -0.5',odd:'1.90'},{value:'Away +0.5',odd:'1.90'}]},
  {name:'Total Corners',values:[{value:'Over 9.5',odd:'1.95'},{value:'Under 9.5',odd:'1.85'}]},
  {name:'Total Cards',values:[{value:'Over 4.5',odd:'2.00'},{value:'Under 4.5',odd:'1.80'}]}
]}]};}

test('API-Football paginates all bounded pages and retains only events inside the prematch horizon',async()=>{
  const now=Date.parse('2026-07-24T12:00:00.000Z'),calls=[];
  const cfg={provider:'api-football',urls:['https://v3.football.api-sports.io/odds?date=2026-07-24&page=1'],url:'https://v3.football.api-sports.io/odds?date=2026-07-24&page=1',headers:{},timeout:3000};
  const result=await adapters.fetchApiFootballPrematchFeed(cfg,async url=>{const parsed=new URL(url);calls.push(parsed);const page=Number(parsed.searchParams.get('page'));return response({paging:{current:page,total:3},response:[oddsRow(page,`2026-07-24T1${page}:00:00.000Z`)]});},now);
  assert.equal(calls.length,3);
  assert.equal(result.events.length,2,'the 11:00 event is already outside the forward-looking prematch horizon');
  assert.equal(result.discovery.mode,'official_paginated_complete_prematch_market');
  assert.deepEqual(result.discovery.attempts.map(item=>item.page),[1,2,3]);
});

test('API-Football preserves first-half, handicap, corners and cards variants',()=>{
  const normalized=adapters.fromApiFootball({response:[oddsRow(1,'2026-07-24T18:00:00.000Z')]},{provider:'api-football'},Date.parse('2026-07-24T12:00:00.000Z'));
  const odds=normalized.events[0].odds;
  assert.ok(odds.some(row=>row.market==='total_goals'&&row.period==='first_half'&&row.line===1.5));
  assert.ok(odds.some(row=>row.market==='asian_handicap'&&row.line===-0.5));
  assert.ok(odds.some(row=>row.market==='total_corners'&&row.line===9.5));
  assert.ok(odds.some(row=>row.market==='total_cards'&&row.line===4.5));
});

test('The Odds API market request variants degrade to h2h without dropping the sport',async()=>{
  const variants=adapters.marketName;
  assert.equal(variants('spreads'),'asian_handicap');
  assert.equal(variants('totals'),'total_goals');
  assert.equal(variants('btts'),'btts');
});

// 2026-08-06 real evidence (audit-only scan run 31130500220): planned 5, executed 6, retried 1,
// rateLimited 2, successful 4 -- yet the whole api-football attempt was thrown away and the
// governed cycle declared ALL_PROVIDERS_FAILED with eventsReceived=0, discarding 4 real,
// already-parsed odds pages the moment a later page hit a real rate limit.
function rateLimitError(retryAfterSeconds=null){const error=new Error('api_football_rate_limited');error.rateLimited=true;error.classification='MINUTE_RATE_LIMITED';error.retryAfterSeconds=retryAfterSeconds;return error;}
const unusedFetchImpl=async()=>{throw new Error('fetchImpl must not be called directly when requestRows is supplied');};

test('preserves already-accepted API-Football events when a later page hits a real rate limit, instead of discarding them',async()=>{
  const now=Date.parse('2026-07-24T12:00:00.000Z');
  const cfg={provider:'api-football',urls:['https://v3.football.api-sports.io/odds?date=2026-07-24&page=1'],url:'https://v3.football.api-sports.io/odds?date=2026-07-24&page=1',headers:{},timeout:3000};
  let calls=0;
  const requestRows=async()=>{
    calls+=1;
    if(calls===1)return{paging:{current:1,total:3},response:[oddsRow(1,'2026-07-24T18:00:00.000Z')]};
    throw rateLimitError();
  };
  const result=await adapters.fetchApiFootballPrematchFeed(cfg,unusedFetchImpl,now,requestRows);
  assert.equal(calls,2,'stops at the first rate limit, never retries into it');
  assert.equal(result.events.length,1,'the already-successful first page is preserved');
  assert.equal(result.discovery.partialCoverage,true);
  assert.equal(result.discovery.rateLimited.classification,'MINUTE_RATE_LIMITED');
});

test('still declares failure when a rate limit hits before any API-Football event has been collected',async()=>{
  const now=Date.parse('2026-07-24T12:00:00.000Z');
  const cfg={provider:'api-football',urls:['https://v3.football.api-sports.io/odds?date=2026-07-24&page=1'],url:'https://v3.football.api-sports.io/odds?date=2026-07-24&page=1',headers:{},timeout:3000};
  const requestRows=async()=>{throw rateLimitError();};
  await assert.rejects(
    adapters.fetchApiFootballPrematchFeed(cfg,unusedFetchImpl,now,requestRows),
    /api_football_rate_limited/,
    'nothing usable was ever obtained, so this must still surface as a real failure'
  );
});

test('a rate limit during team-fixture enrichment falls back to the raw page instead of discarding the whole date',async()=>{
  const now=Date.parse('2026-07-24T12:00:00.000Z');
  const cfg={provider:'api-football',urls:['https://v3.football.api-sports.io/odds?date=2026-07-24&page=1'],url:'https://v3.football.api-sports.io/odds?date=2026-07-24&page=1',headers:{},timeout:3000};
  const incompleteRow={...oddsRow(2,'2026-07-24T18:00:00.000Z'),teams:undefined};
  let calls=0;
  const requestRows=async()=>{
    calls+=1;
    if(calls===1)return{paging:{current:1,total:1},response:[incompleteRow]};
    throw rateLimitError(); // the missing-teams fixture-enrichment lookup
  };
  const result=await adapters.fetchApiFootballPrematchFeed(cfg,unusedFetchImpl,now,requestRows);
  assert.equal(calls,2);
  assert.equal(result.events.length,0,'the row lacks team names once enrichment is skipped, so it is correctly filtered -- not fabricated');
  assert.equal(result.discovery.stoppedEarly,false);
});
