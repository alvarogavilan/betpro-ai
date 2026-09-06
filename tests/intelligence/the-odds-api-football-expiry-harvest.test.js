const test=require('node:test');
const assert=require('node:assert/strict');
const harvest=require('../../src/intelligence/the-odds-api-football-expiry-harvest');

class KV{constructor(){this.map=new Map();}async get(k){return this.map.get(k)??null;}async put(k,v){this.map.set(k,v);}}
function response(body,headers={}){return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json',...headers}});}

test('football filter keeps only active soccer non-outrights',()=>{
  assert.equal(harvest.isFootballSport({key:'soccer_epl',group:'Soccer',active:true,has_outrights:false}),true);
  assert.equal(harvest.isFootballSport({key:'basketball_nba',group:'Basketball',active:true,has_outrights:false}),false);
  assert.equal(harvest.isFootballSport({key:'soccer_world_cup_winner',group:'Soccer',active:true,has_outrights:true}),false);
});

test('history dates are bounded and deterministic',()=>{
  const now=Date.parse('2026-09-07T12:00:00Z');
  const rows=harvest.historyDates({BETPRO_THE_ODDS_API_HISTORY_DAYS:'28',BETPRO_THE_ODDS_API_HISTORY_STEP_DAYS:'7'},now);
  assert.equal(rows.length,4);
  assert.equal(rows[0],'2026-08-31T12:00:00.000Z');
});

test('harvest stores raw current and historical football payloads and accounts provider credits',async()=>{
  const kv=new KV();
  const now=Date.parse('2026-09-07T12:00:00Z');
  let calls=0;
  const fetchImpl=async input=>{
    calls++;
    const u=new URL(input);
    if(u.pathname==='/v4/sports/')return response([{key:'soccer_test',group:'Soccer',title:'Test League',active:true,has_outrights:false},{key:'basketball_test',group:'Basketball',title:'Basket',active:true,has_outrights:false}],{'x-requests-remaining':'18640','x-requests-used':'1360','x-requests-last':'1'});
    if(u.pathname==='/v4/sports/soccer_test/odds/')return response([{id:'e1',sport_key:'soccer_test',home_team:'A',away_team:'B',bookmakers:[]}],{'x-requests-remaining':'18634','x-requests-used':'1366','x-requests-last':'6'});
    if(u.pathname==='/v4/historical/sports/soccer_test/odds/')return response({timestamp:'2026-08-31T12:00:00Z',data:[{id:'e0',bookmakers:[]}]},{'x-requests-remaining':'18628','x-requests-used':'1372','x-requests-last':'6'});
    throw new Error(`unexpected:${u.pathname}`);
  };
  const out=await harvest.runFootballExpiryHarvest({LIVE_KV:kv,BETPRO_THE_ODDS_API_KEY:'k',BETPRO_THE_ODDS_API_HISTORY_DAYS:'7',BETPRO_THE_ODDS_API_HISTORY_STEP_DAYS:'7',BETPRO_THE_ODDS_API_DAILY_HARVEST_TARGET:'1000',BETPRO_THE_ODDS_API_EXPIRY_DEADLINE:'2026-09-09T00:00:00Z'},{fetchImpl,nowMs:now,sportLimit:1});
  assert.equal(out.ok,true);
  assert.equal(out.sportsDiscovered,1);
  assert.equal(calls,3);
  assert.equal(out.index.creditsObserved,13);
  assert.equal(out.index.sports.soccer_test.currentSnapshots,1);
  assert.equal(out.index.sports.soccer_test.historicalSnapshots,1);
  assert.ok([...kv.map.keys()].some(k=>k.includes(':current_odds:')));
  assert.ok([...kv.map.keys()].some(k=>k.includes(':historical_odds:')));
});

test('deadline is a hard stop',async()=>{
  const out=await harvest.runFootballExpiryHarvest({LIVE_KV:new KV(),BETPRO_THE_ODDS_API_KEY:'k',BETPRO_THE_ODDS_API_EXPIRY_DEADLINE:'2026-09-09T00:00:00Z'},{nowMs:Date.parse('2026-09-09T00:00:00Z'),fetchImpl:async()=>{throw new Error('must not call');}});
  assert.equal(out.skipped,true);
  assert.equal(out.reason,'deadline_reached');
});
