'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {harvestBet365RawMirror}=require('../src/operations/bet365-raw-mirror-harvester.js');
const {readRawBet365Event}=require('../src/ingestion/bet365-raw-market-mirror.js');

function memoryKv(){const map=new Map();return{map,async get(k){return map.get(k)??null;},async put(k,v){map.set(k,v);}};}
function response(payload,status=200){return new Response(JSON.stringify(payload),{status,headers:{'content-type':'application/json'}});}

test('harvester discovers multi-sport Bet365 events and persists raw markets',async()=>{
  const kv=memoryKv();
  const env={BETPRO_ODDS_API_IO_KEY:'k',LIVE_KV:kv};
  const fetchImpl=async url=>{
    const u=new URL(url);
    if(u.pathname==='/v3/events'){
      const sport=u.searchParams.get('sport');
      return response([{id:`${sport}-1`,sport,date:'2026-09-07T20:00:00Z',home:'A',away:'B'}]);
    }
    if(u.pathname==='/v3/odds/multi'){
      const ids=u.searchParams.get('eventIds').split(',');
      return response(ids.map(id=>({id,sport:id.split('-1')[0],bookmakers:{Bet365:[{name:id.startsWith('basketball')?'Player Points':'Player Shots on Target',odds:[{player:'P',selection:'Over',line:1.5,odds:1.9}]}]}})));
    }
    throw new Error(`unexpected:${url}`);
  };
  const out=await harvestBet365RawMirror(env,{fetchImpl,nowMs:Date.parse('2026-09-07T19:00:00Z'),sports:['football','basketball'],statuses:['live'],maxEventsPerSportStatus:10});
  assert.equal(out.eventsDiscovered,2);
  assert.equal(out.oddsBatchRequests,1);
  assert.equal((await readRawBet365Event(env,'football','football-1')).marketCount,1);
  assert.equal((await readRawBet365Event(env,'basketball','basketball-1')).rawMarketNames[0],'Player Points');
});

test('harvester stops odds batching after a real 429',async()=>{
  const kv=memoryKv();
  const env={BETPRO_ODDS_API_IO_KEY:'k',LIVE_KV:kv};
  let oddsCalls=0;
  const events=Array.from({length:15},(_,i)=>({id:`e${i}`,sport:'football'}));
  const fetchImpl=async url=>{
    const u=new URL(url);
    if(u.pathname==='/v3/events')return response(events);
    if(u.pathname==='/v3/odds/multi'){oddsCalls++;return response({error:'limit'},429);}
    throw new Error('unexpected');
  };
  const out=await harvestBet365RawMirror(env,{fetchImpl,sports:['football'],statuses:['live']});
  assert.equal(oddsCalls,1);
  assert.equal(out.failures.some(x=>x.reason==='odds_api_io_http_429'),true);
});
