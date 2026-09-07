import test from 'node:test';
import assert from 'node:assert/strict';
import { persistBet365MultisportRawPayload,readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent } from '../../src/ingestion/bet365-multisport-raw-mirror.js';
import { readBet365MultisportOpeningIndex,readBet365MultisportOpeningEvent } from '../../src/ingestion/bet365-multisport-opening-ledger.js';
function kv(){const m=new Map();return{async get(k){return m.get(k)??null;},async put(k,v){m.set(k,v);}};}
test('multisport mirror keeps sports isolated and records openings',async()=>{
  const LIVE_KV=kv(),env={LIVE_KV};
  await persistBet365MultisportRawPayload(env,{id:'nba-1',sport:'basketball',league:{name:'NBA'},home:'A',away:'B',bookmakers:{Bet365:[{name:'Moneyline',odds:[{name:'A',price:1.8}]}]}},{},1000);
  await persistBet365MultisportRawPayload(env,{id:'tennis-1',sport:'tennis',league:{name:'ATP'},home:'P1',away:'P2',bookmakers:{Bet365:[{name:'Match Winner',odds:[{name:'P1',price:1.6}]}]}},{},2000);
  const basketball=await readBet365MultisportMirrorIndex(env,'basketball'),tennis=await readBet365MultisportMirrorIndex(env,'tennis');
  assert.equal(basketball.events.length,1);assert.equal(basketball.events[0].eventId,'nba-1');assert.equal(tennis.events.length,1);assert.equal(tennis.events[0].eventId,'tennis-1');
  const event=await readBet365MultisportMirrorEvent(env,'basketball','nba-1');assert.equal(event.sport,'basketball');assert.equal(event.marketCount,1);
  const openings=await readBet365MultisportOpeningIndex(env,'basketball');assert.equal(openings.events[0].newMarkets,1);
  const opening=await readBet365MultisportOpeningEvent(env,'basketball','nba-1');assert.equal(opening.sport,'basketball');assert.equal(opening.markets[0].opening.name,'Moneyline');
  assert.equal(await readBet365MultisportMirrorEvent(env,'tennis','nba-1'),null);
});
