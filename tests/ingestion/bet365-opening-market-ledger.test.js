import test from 'node:test';
import assert from 'node:assert/strict';
import { recordBet365MarketOpenings, readBet365OpeningEvent, MAX_HISTORY_POINTS_PER_MARKET } from '../../src/ingestion/bet365-opening-market-ledger.js';
import { persistBet365FootballRawPayload } from '../../src/ingestion/bet365-football-raw-mirror.js';

class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}
function snap(markets){return {eventId:'evt-1',homeTeam:'A',awayTeam:'B',startsAt:'2026-09-14T20:00:00Z',status:'pending',markets};}

test('records first seen market snapshot and later movement without losing the opening',async()=>{
  const kv=new MemoryKV(),env={LIVE_KV:kv};
  const first=await recordBet365MarketOpenings(env,snap([{name:'Totals',updatedAt:'2026-09-07T00:00:00Z',odds:[{hdp:2.5,over:'2.40',under:'1.57'}]}]),Date.parse('2026-09-07T00:00:00Z'));
  assert.equal(first.newMarkets,1);assert.equal(first.changedMarkets,0);
  const second=await recordBet365MarketOpenings(env,snap([{name:'Totals',updatedAt:'2026-09-07T00:00:10Z',odds:[{hdp:2.5,over:'2.05',under:'1.80'}]}]),Date.parse('2026-09-07T00:00:10Z'));
  assert.equal(second.newMarkets,0);assert.equal(second.changedMarkets,1);
  const stored=await readBet365OpeningEvent(env,'evt-1');
  assert.equal(stored.markets[0].opening.odds[0].over,'2.40');assert.equal(stored.markets[0].current.odds[0].over,'2.05');assert.equal(stored.markets[0].changeCount,1);assert.equal(stored.markets[0].firstSeenAt,'2026-09-07T00:00:00.000Z');assert.equal(stored.markets[0].lastChangedAt,'2026-09-07T00:00:10.000Z');
  assert.deepEqual(stored.markets[0].history.map(point=>point.snapshot.odds[0].over),['2.40','2.05']);
});

test('does not duplicate unchanged captures but retains every actual bounded price movement',async()=>{
  const kv=new MemoryKV(),env={LIVE_KV:kv};
  const market=(at,over)=>[{name:'Totals',updatedAt:at,odds:[{hdp:2.5,over,under:'1.80'}]}];
  await recordBet365MarketOpenings(env,snap(market('2026-09-07T00:00:00Z','2.40')),Date.parse('2026-09-07T00:00:00Z'));
  // Identical provider snapshot: same updatedAt and odds, so it is not a new market movement.
  await recordBet365MarketOpenings(env,snap(market('2026-09-07T00:00:00Z','2.40')),Date.parse('2026-09-07T00:00:05Z'));
  await recordBet365MarketOpenings(env,snap(market('2026-09-07T00:00:10Z','2.20')),Date.parse('2026-09-07T00:00:10Z'));
  await recordBet365MarketOpenings(env,snap(market('2026-09-07T00:00:20Z','2.05')),Date.parse('2026-09-07T00:00:20Z'));
  const stored=await readBet365OpeningEvent(env,'evt-1'),row=stored.markets[0];
  assert.equal(row.changeCount,2);
  assert.deepEqual(row.history.map(point=>point.snapshot.odds[0].over),['2.40','2.20','2.05']);
  assert.equal(MAX_HISTORY_POINTS_PER_MARKET,128);
});

test('raw mirror automatically feeds the opening ledger',async()=>{
  const kv=new MemoryKV(),env={LIVE_KV:kv};
  const payload={id:'evt-2',home:'Botafogo',away:'Palmeiras',date:'2026-09-14T20:00:00Z',status:'pending',bookmakers:{Bet365:[{name:'Player Shots on Target',odds:[{player:'A',over:'2.10'}]},{name:'Cards',odds:[{over:'1.90',under:'1.90'}]}]}};
  const result=await persistBet365FootballRawPayload(env,payload,{},Date.parse('2026-09-07T00:00:00Z'));assert.equal(result.marketCount,2);assert.equal(result.newMarkets,2);
  const ledger=await readBet365OpeningEvent(env,'evt-2');assert.equal(ledger.marketCount,undefined);assert.deepEqual(ledger.markets.map(row=>row.name),['Player Shots on Target','Cards']);
});
