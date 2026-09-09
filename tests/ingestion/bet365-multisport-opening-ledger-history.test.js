import test from 'node:test';
import assert from 'node:assert/strict';
import {recordBet365MultisportOpenings,readBet365MultisportOpeningEvent,MAX_HISTORY_POINTS_PER_MARKET} from '../../src/ingestion/bet365-multisport-opening-ledger.js';

class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}
const snap=(markets)=>({sport:'table-tennis',eventId:'tt-1',competition:'Setka Cup',homeTeam:'A',awayTeam:'B',startsAt:'2026-09-10T02:30:00Z',status:'pending',markets});
const market=(at,home)=>[{name:'Match Winner',updatedAt:at,odds:[{home,away:'2.00'}]}];

test('multisport ledger retains opening plus intermediate real movements without unchanged duplicates',async()=>{
  const kv=new MemoryKV(),env={LIVE_KV:kv};
  await recordBet365MultisportOpenings(env,snap(market('2026-09-10T00:00:00Z','1.90')),Date.parse('2026-09-10T00:00:00Z'));
  await recordBet365MultisportOpenings(env,snap(market('2026-09-10T00:00:00Z','1.90')),Date.parse('2026-09-10T00:00:05Z'));
  await recordBet365MultisportOpenings(env,snap(market('2026-09-10T00:00:10Z','1.80')),Date.parse('2026-09-10T00:00:10Z'));
  await recordBet365MultisportOpenings(env,snap(market('2026-09-10T00:00:20Z','1.72')),Date.parse('2026-09-10T00:00:20Z'));
  const stored=await readBet365MultisportOpeningEvent(env,'table-tennis','tt-1'),row=stored.markets[0];
  assert.equal(stored.schemaVersion,2);
  assert.equal(row.opening.odds[0].home,'1.90');
  assert.equal(row.current.odds[0].home,'1.72');
  assert.equal(row.changeCount,2);
  assert.deepEqual(row.history.map(point=>point.snapshot.odds[0].home),['1.90','1.80','1.72']);
  assert.equal(MAX_HISTORY_POINTS_PER_MARKET,128);
});
