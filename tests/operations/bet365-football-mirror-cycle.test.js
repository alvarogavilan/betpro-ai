const test=require('node:test');
const assert=require('node:assert/strict');

class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

function response(body,status=200){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});}

test('football mirror discovers live+pending Bet365 events and persists every raw market',async()=>{
  const {runBet365FootballMirrorCycle}=await import('../../src/operations/bet365-football-mirror-cycle.js');
  const {readBet365FootballMirrorEvent,readBet365FootballMirrorStatus}=await import('../../src/ingestion/bet365-football-raw-mirror.js');
  const kv=new MemoryKV();
  const calls=[];
  const fetchImpl=async input=>{
    const url=new URL(String(input));calls.push(url);
    if(url.pathname==='/v3/events'){
      const status=url.searchParams.get('status');
      if(status==='live')return response([{id:'live-1',sport:'football',status:'live',home:'Botafogo',away:'Palmeiras',league:{name:'Brazil Serie A'}}]);
      return response([{id:'pre-1',sport:'football',status:'pending',home:'Betis',away:'Levante',league:{name:'LaLiga'}}]);
    }
    if(url.pathname==='/v3/odds/multi')return response([
      {id:'live-1',updatedAt:'2026-09-07T12:00:00Z',bookmakers:{Bet365:[{name:'Team Shots on Target',odds:[{team:'Botafogo',line:5.5,over:2.1,under:1.66}]},{name:'Next 10 Minutes - Corner',odds:[{yes:1.53,no:2.37}]}]}},
      {id:'pre-1',updatedAt:'2026-09-07T12:00:00Z',bookmakers:{Bet365:[{name:'Player Shots on Target',odds:[{player:'Player X',line:1.5,over:2.0,under:1.72}]}]}}
    ]);
    throw new Error(`unexpected:${url}`);
  };
  const env={BETPRO_ODDS_API_IO_KEY:'secret',LIVE_KV:kv};
  const result=await runBet365FootballMirrorCycle(env,{fetchImpl,nowMs:Date.parse('2026-09-07T12:00:00Z'),maxEvents:20});
  assert.equal(result.ok,true);
  assert.equal(result.catalogRequests,2);
  assert.equal(result.oddsBatchRequests,1);
  assert.equal(result.eventsDiscovered,2);
  assert.equal(result.eventsPersisted,2);
  assert.equal(result.totalMarketsPersisted,3);
  assert.equal(calls.filter(url=>url.pathname==='/v3/odds/multi').length,1);
  const live=await readBet365FootballMirrorEvent(env,'live-1');
  assert.deepEqual(live.rawMarketNames,['Team Shots on Target','Next 10 Minutes - Corner']);
  assert.equal(live.markets[0].odds[0].line,5.5);
  const status=await readBet365FootballMirrorStatus(env);
  assert.equal(status.mirrorEvents,2);
});

test('football mirror fails closed on provider 429 and persists bounded status',async()=>{
  const {runBet365FootballMirrorCycle}=await import('../../src/operations/bet365-football-mirror-cycle.js');
  const {readBet365FootballMirrorStatus}=await import('../../src/ingestion/bet365-football-raw-mirror.js');
  const kv=new MemoryKV();
  let calls=0;
  const fetchImpl=async()=>{calls++;return response({error:'rate limit'},429);};
  const env={BETPRO_ODDS_API_IO_KEY:'secret',LIVE_KV:kv};
  const result=await runBet365FootballMirrorCycle(env,{fetchImpl,nowMs:Date.parse('2026-09-07T12:00:00Z')});
  assert.equal(result.ok,false);
  assert.equal(result.rateLimited,true);
  assert.equal(calls,1,'first 429 must stop further provider requests in this cycle');
  const status=await readBet365FootballMirrorStatus(env);
  assert.equal(status.rateLimited,true);
});
