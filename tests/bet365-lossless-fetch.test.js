'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createLosslessBet365Fetch}=require('../src/ingestion/odds-api-io-bet365-lossless-fetch.js');
const {readRawBet365Event}=require('../src/ingestion/bet365-raw-market-mirror.js');

function memoryKv(){const map=new Map();return{map,async get(k){return map.get(k)??null;},async put(k,v){map.set(k,v);}};}
function response(payload){return new Response(JSON.stringify(payload),{status:200,headers:{'content-type':'application/json'}});}

test('captures a single Bet365 /odds payload before downstream normalization',async()=>{
  const kv=memoryKv();
  const env={LIVE_KV:kv};
  const payload={sport:'football',bookmakers:{Bet365:[{name:'Unknown Exotic Player Market',odds:[{player:'X',selection:'Yes',odds:2.4}]}]}};
  const wrapped=createLosslessBet365Fetch(env,async()=>response(payload),{nowMs:Date.parse('2026-09-06T22:00:00Z')});
  const out=await wrapped('https://api.odds-api.io/v3/odds?eventId=e-1&bookmakers=Bet365');
  assert.equal(out.ok,true);
  const stored=await readRawBet365Event(env,'football','e-1');
  assert.equal(stored.marketCount,1);
  assert.equal(stored.rawMarketNames[0],'Unknown Exotic Player Market');
});

test('captures every Bet365 event returned by /odds/multi',async()=>{
  const kv=memoryKv();
  const env={LIVE_KV:kv};
  const payload=[
    {id:'a',sport:'football',bookmakers:{Bet365:[{name:'Player Shots on Target',odds:[{player:'P1',selection:'2+',odds:2.1}]}]}},
    {id:'b',sport:'basketball',bookmakers:{Bet365:[{name:'Player Points',odds:[{player:'P2',selection:'Over',line:28.5,odds:1.9}]}]}}
  ];
  const wrapped=createLosslessBet365Fetch(env,async()=>response(payload),{nowMs:Date.parse('2026-09-06T22:01:00Z')});
  await wrapped('https://api.odds-api.io/v3/odds/multi?eventIds=a,b&bookmakers=Bet365');
  assert.equal((await readRawBet365Event(env,'football','a')).marketCount,1);
  assert.equal((await readRawBet365Event(env,'basketball','b')).rawMarketNames[0],'Player Points');
});

test('does not persist non-Bet365 payloads',async()=>{
  const kv=memoryKv();
  const env={LIVE_KV:kv};
  const wrapped=createLosslessBet365Fetch(env,async()=>response({id:'x',sport:'football',bookmakers:{Other:[{name:'ML',odds:[]}]}}));
  await wrapped('https://api.odds-api.io/v3/odds?eventId=x&bookmakers=Other');
  assert.equal(await readRawBet365Event(env,'football','x'),null);
});
