'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const stream=require('../src/ingestion/odds-api-io-bet365-stream.js');

test('builds filtered Bet365 websocket URL without exposing unrelated filters',()=>{
  const url=new URL(stream.buildBet365StreamUrl('secret',{markets:['ML','Totals','Cards'],channels:['odds','scores','status'],sport:'football',status:'live',eventIds:['123','456'],lastSeq:42}));
  assert.equal(url.protocol,'wss:');
  assert.equal(url.hostname,'api.odds-api.io');
  assert.equal(url.searchParams.get('markets'),'ML,Totals,Cards');
  assert.equal(url.searchParams.get('channels'),'odds,scores,status');
  assert.equal(url.searchParams.get('eventIds'),'123,456');
  assert.equal(url.searchParams.get('lastSeq'),'42');
});

test('rejects odds stream without markets and market fanout beyond provider limit',()=>{
  assert.throws(()=>stream.buildBet365StreamUrl('secret',{channels:['odds']}),/markets_required/);
  assert.throws(()=>stream.buildBet365StreamUrl('secret',{channels:['odds'],markets:Array.from({length:21},(_,i)=>`M${i}`)}),/market_limit_exceeded/);
});

test('detects a missing sequence and fails closed',()=>{
  const state={status:'healthy',lastSeq:100,events:{}};
  const result=stream.applyStreamMessage(state,{type:'updated',seq:103,id:'m1',bookie:'Bet365',markets:[]},'2026-09-06T21:40:00.000Z');
  assert.equal(result.action,'sequence_gap');
  assert.equal(result.sequence.missingFrom,101);
  assert.equal(result.sequence.missingTo,102);
  assert.equal(result.state.status,'degraded');
  assert.equal(result.state.sequenceGaps,1);
  assert.equal(stream.degradedReason(result.state,60000,Date.parse('2026-09-06T21:40:10.000Z')),'BET365_STREAM_DEGRADED');
});

test('replaces full event markets instead of merging withdrawn lines',()=>{
  let state=stream.streamState({status:'healthy',lastSeq:10});
  let result=stream.applyStreamMessage(state,{type:'updated',seq:11,id:'m1',bookie:'Bet365',markets:[{name:'Totals',odds:[{hdp:2.5,over:'1.80',under:'2.00'}]},{name:'Botafogo Cards',odds:[{hdp:2.5,over:'1.90',under:'1.90'}]}]},'2026-09-06T21:40:00.000Z');
  state=result.state;
  assert.equal(state.events.m1.markets.length,2);
  result=stream.applyStreamMessage(state,{type:'updated',seq:12,id:'m1',bookie:'Bet365',markets:[{name:'Botafogo Cards',odds:[{hdp:2.5,over:'2.00',under:'1.80'}]}]},'2026-09-06T21:40:01.000Z');
  assert.equal(result.state.events.m1.markets.length,1);
  assert.equal(result.state.events.m1.markets[0].name,'Botafogo Cards');
});

test('records team-scoped market coverage and ignores duplicate replay',()=>{
  let result=stream.applyStreamMessage({}, {type:'updated',seq:1,id:'m1',bookie:'Bet365',markets:[{name:'Botafogo Cards'},{name:'Player Shots on Target'}]}, '2026-09-06T21:40:00.000Z');
  assert.equal(result.state.teamScopedSeen,2);
  assert.equal(result.state.playerPropsSeen,1);
  const duplicate=stream.applyStreamMessage(result.state,{type:'updated',seq:1,id:'m1',bookie:'Bet365',markets:[]},'2026-09-06T21:40:01.000Z');
  assert.equal(duplicate.action,'duplicate');
  assert.equal(duplicate.state.updatesReceived,1);
});
