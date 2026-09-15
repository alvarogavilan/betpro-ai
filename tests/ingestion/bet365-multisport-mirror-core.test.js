import test from 'node:test';
import assert from 'node:assert/strict';
import { persistBet365MultisportRawPayload,readBet365MultisportMirrorIndex,readBet365MultisportMirrorEvent,computeLineMovements } from '../../src/ingestion/bet365-multisport-raw-mirror.js';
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

// 2026-09-15 (real CEO report: a table-tennis pick showed Bet365 "Under 92.5" for a match where
// the real Bet365 line was 77.5). Investigation found two independently-scheduled fetchers write
// into this same KV event key for table tennis via different odds-api.io query parameters, with a
// plain last-write-wins overwrite and no record of whether they ever agreed. This locks in that a
// genuine line change between two consecutive captures for the same market+direction is now
// recorded precisely (never a numeric plausibility guess, which real table-tennis totals would
// defeat -- they legitimately range ~40 to ~100+), and that each snapshot remembers which fetcher
// wrote it.
test('records a real line movement between two consecutive captures for the same market and direction',async()=>{
  const LIVE_KV=kv(),env={LIVE_KV};
  const marketsAt92=[{name:'Totals',odds:[{selection:'Over 92.5',price:1.9},{selection:'Under 92.5',price:1.9}]}];
  const marketsAt77=[{name:'Totals',odds:[{selection:'Over 77.5',price:1.9},{selection:'Under 77.5',price:1.9}]}];
  await persistBet365MultisportRawPayload(env,{id:'tt-1',sport:'table-tennis',home:'Stolfa, Jakub',away:'Cermak, Vladimir',bookmakers:{Bet365:marketsAt92}},{},1000,{source:'fetcher-a'});
  const second=await persistBet365MultisportRawPayload(env,{id:'tt-1',sport:'table-tennis',home:'Stolfa, Jakub',away:'Cermak, Vladimir',bookmakers:{Bet365:marketsAt77}},{},2000,{source:'fetcher-b'});
  assert.equal(second.fetcherSource,'fetcher-b');
  assert.equal(second.lineMovements.length,2);
  const overMovement=second.lineMovements.find(m=>m.direction==='OVER');
  assert.equal(overMovement.previousLine,92.5);
  assert.equal(overMovement.newLine,77.5);
  const event=await readBet365MultisportMirrorEvent(env,'table-tennis','tt-1');
  assert.equal(event.fetcherSource,'fetcher-b');
  assert.equal(event.previousFetcherSource,'fetcher-a');
  assert.equal(event.lineMovements.length,2);
  const index=await readBet365MultisportMirrorIndex(env,'table-tennis');
  assert.equal(index.events[0].fetcherSource,'fetcher-b');
  assert.equal(index.events[0].lineMovements.length,2);
});

test('reports no line movement when two consecutive captures agree', async()=>{
  const LIVE_KV=kv(),env={LIVE_KV};
  const markets=[{name:'Totals',odds:[{selection:'Over 77.5',price:1.9},{selection:'Under 77.5',price:1.9}]}];
  await persistBet365MultisportRawPayload(env,{id:'tt-2',sport:'table-tennis',home:'A',away:'B',bookmakers:{Bet365:markets}},{},1000,{source:'fetcher-a'});
  const second=await persistBet365MultisportRawPayload(env,{id:'tt-2',sport:'table-tennis',home:'A',away:'B',bookmakers:{Bet365:markets}},{},2000,{source:'fetcher-a'});
  assert.equal(second.lineMovements.length,0);
});

test('computeLineMovements ignores markets with no over/under direction (e.g. moneyline)', () => {
  const previous=[{name:'Match Winner',odds:[{selection:'A',price:1.5}]}];
  const next=[{name:'Match Winner',odds:[{selection:'A',price:1.8}]}];
  assert.deepEqual(computeLineMovements(previous,next),[]);
});
