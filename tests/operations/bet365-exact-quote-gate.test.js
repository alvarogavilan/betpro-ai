import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyExactBet365Quote } from '../../src/operations/bet365-exact-quote-gate.js';

class MemoryKV{constructor(entries=[]){this.map=new Map(entries);}async get(k){return this.map.get(k)??null;}async put(k,v){this.map.set(k,v);}}
const NOW='2026-09-07T10:00:00.000Z';
function env(){
  const eventId='getafe-celta';
  const index={schemaVersion:1,updatedAt:NOW,events:[{eventId,homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',startsAt:'2026-09-07T17:00:00.000Z',capturedAt:NOW,marketCount:1}]};
  const snap={schemaVersion:1,source:'odds-api.io',bookmaker:'Bet365',sport:'football',eventId,homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',startsAt:'2026-09-07T17:00:00.000Z',capturedAt:NOW,payloadUpdatedAt:NOW,marketCount:1,markets:[{name:'Asian Handicap',updatedAt:NOW,odds:[{selection:'Getafe CF -0.5',line:-0.5,odds:1.80},{selection:'RC Celta de Vigo +0.5',line:0.5,odds:2.05}]}]};
  return{LIVE_KV:new MemoryKV([
    ['operations:bet365-football-raw-mirror:index:v1',JSON.stringify(index)],
    [`operations:bet365-football-raw-mirror:event:v1:${encodeURIComponent(eventId)}`,JSON.stringify(snap)]
  ])};
}

test('exact Bet365 candidate line and price passes',async()=>{
  const result=await verifyExactBet365Quote(env(),{fixtureId:'getafe-celta',homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',kickoff:'2026-09-07T17:00:00.000Z',market:'asian_handicap',selection:'away',line:0.5,odds:2.05},{nowMs:Date.parse(NOW)});
  assert.equal(result.ok,true);
  assert.equal(result.verified.line,0.5);
  assert.equal(result.verified.decimalOdd,2.05);
});

test('Celta +0.25 is blocked when Bet365 mirror has Celta +0.50',async()=>{
  const result=await verifyExactBet365Quote(env(),{fixtureId:'getafe-celta',homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',kickoff:'2026-09-07T17:00:00.000Z',market:'asian_handicap',selection:'away',line:0.25,odds:2.75},{nowMs:Date.parse(NOW)});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['BET365_EXACT_MARKET_SELECTION_LINE_NOT_FOUND']);
});

test('same line but stale/wrong candidate odds is blocked',async()=>{
  const result=await verifyExactBet365Quote(env(),{fixtureId:'getafe-celta',homeTeam:'Getafe CF',awayTeam:'RC Celta de Vigo',kickoff:'2026-09-07T17:00:00.000Z',market:'asian_handicap',selection:'away',line:0.5,odds:2.75},{nowMs:Date.parse(NOW)});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['BET365_EXACT_ODD_MISMATCH']);
});

// 2026-09-09 (P0, real production evidence): the pre-built mirror index is an unguided sample of
// odds-api.io's first ~20-40 pending events -- a real accepted candidate whose fixture simply
// wasn't in that arbitrary sample must not die here with BET365_MIRROR_FIXTURE_NOT_FOUND when a
// real, verifiable Bet365 quote for it is genuinely fetchable right now. These prove the on-demand
// fallback finds it, verifies it with the exact same rigor, and persists it into the mirror.
test('a fixture missing from the mirror index is resolved on demand via the real odds-api.io catalog',async()=>{
  const kv=new MemoryKV();
  const testEnv={LIVE_KV:kv,BETPRO_ODDS_API_IO_KEY:'test-key'};
  const nowMs=Date.parse(NOW);
  const fetchImpl=async(url)=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/v3/events'){
      return{ok:true,status:200,json:async()=>[{id:'sevilla-betis',date:'2026-09-07T19:00:00.000Z',home:'Sevilla FC',away:'Real Betis',league:{name:'La Liga'}}]};
    }
    if(parsed.pathname==='/v3/odds'){
      assert.equal(parsed.searchParams.get('eventId'),'sevilla-betis');
      return{ok:true,status:200,json:async()=>({id:'sevilla-betis',home:'Sevilla FC',away:'Real Betis',date:'2026-09-07T19:00:00.000Z',bookmakers:{Bet365:[{name:'Match Winner',updatedAt:NOW,odds:[{selection:'home',odds:2.10},{selection:'draw',odds:3.20},{selection:'away',odds:3.60}]}]}})};
    }
    throw new Error(`unexpected_url_${url}`);
  };
  const result=await verifyExactBet365Quote(testEnv,{fixtureId:'af-999',homeTeam:'Sevilla FC',awayTeam:'Real Betis',kickoff:'2026-09-07T19:00:00.000Z',market:'match_winner',selection:'home',line:null,odds:2.10},{nowMs,fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.verified.decimalOdd,2.10);
  const persisted=await kv.get('operations:bet365-football-raw-mirror:event:v1:sevilla-betis');
  assert.ok(persisted,'on-demand match should persist into the shared mirror storage');
});

// 2026-09-09 (P0, real bug): Number(null)===0 made lineEq(undefined, null) compare a missing
// quote line against a fabricated 0 instead of null, so every no-line market family (match_winner,
// btts, double_chance, draw_no_bet) always failed this gate even with an exact, fresh, correct
// Bet365 quote. This exercises the ORIGINAL pre-built-index path (not the on-demand fallback) to
// prove the fix independently of it.
test('a real no-line match_winner candidate matches its Bet365 quote (line:null on both sides)',async()=>{
  const eventId='sevilla-betis';
  const index={schemaVersion:1,updatedAt:NOW,events:[{eventId,homeTeam:'Sevilla FC',awayTeam:'Real Betis',startsAt:'2026-09-07T19:00:00.000Z',capturedAt:NOW,marketCount:1}]};
  const snap={schemaVersion:1,source:'odds-api.io',bookmaker:'Bet365',sport:'football',eventId,homeTeam:'Sevilla FC',awayTeam:'Real Betis',startsAt:'2026-09-07T19:00:00.000Z',capturedAt:NOW,payloadUpdatedAt:NOW,marketCount:1,markets:[{name:'Match Winner',updatedAt:NOW,odds:[{selection:'home',odds:2.10},{selection:'draw',odds:3.20},{selection:'away',odds:3.60}]}]};
  const testEnv={LIVE_KV:new MemoryKV([
    ['operations:bet365-football-raw-mirror:index:v1',JSON.stringify(index)],
    [`operations:bet365-football-raw-mirror:event:v1:${encodeURIComponent(eventId)}`,JSON.stringify(snap)]
  ])};
  const result=await verifyExactBet365Quote(testEnv,{fixtureId:eventId,homeTeam:'Sevilla FC',awayTeam:'Real Betis',kickoff:'2026-09-07T19:00:00.000Z',market:'match_winner',selection:'home',line:null,odds:2.10},{nowMs:Date.parse(NOW)});
  assert.equal(result.ok,true);
  assert.equal(result.verified.decimalOdd,2.10);
});

test('on-demand fallback never fabricates a match and stays fail-closed when no real fixture matches',async()=>{
  const kv=new MemoryKV();
  const testEnv={LIVE_KV:kv,BETPRO_ODDS_API_IO_KEY:'test-key'};
  const fetchImpl=async(url)=>{
    const parsed=new URL(url);
    if(parsed.pathname==='/v3/events')return{ok:true,status:200,json:async()=>[{id:'unrelated',date:'2026-09-07T19:00:00.000Z',home:'Unrelated FC',away:'Other United',league:{name:'Somewhere'}}]};
    throw new Error(`unexpected_url_${url}`);
  };
  const result=await verifyExactBet365Quote(testEnv,{fixtureId:'af-999',homeTeam:'Sevilla FC',awayTeam:'Real Betis',kickoff:'2026-09-07T19:00:00.000Z',market:'match_winner',selection:'home',line:null,odds:2.10},{nowMs:Date.parse(NOW),fetchImpl});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['BET365_MIRROR_FIXTURE_NOT_FOUND']);
});

// 2026-09-13 (real production evidence, P0 issue #837): a genuinely good, real accepted
// PREMATCH candidate this cycle died with BET365_MIRROR_QUOTE_STALE even though its exact fixture
// WAS found in the broad mirror index -- just with a stale capturedAt (the broad mirror is
// refreshed by a separate, unguided cron sampling a bounded batch each cycle, so a specific
// fixture can legitimately go stale between refreshes). Previously finding a row here, even a
// stale one, skipped the on-demand refresh path entirely. These prove staleness now falls
// through to the same real on-demand refresh already proven above for the "missing" case.
test('a fixture found in the broad mirror but genuinely stale is refreshed on demand instead of failing', async () => {
  const eventId = 'getafe-celta';
  const staleAt = '2026-09-07T09:00:00.000Z'; // 60 minutes before NOW -- older than the 900s prematch freshness window
  const index = { schemaVersion: 1, updatedAt: staleAt, events: [{ eventId, homeTeam: 'Getafe CF', awayTeam: 'RC Celta de Vigo', startsAt: '2026-09-07T17:00:00.000Z', capturedAt: staleAt, marketCount: 1 }] };
  const staleSnap = { schemaVersion: 1, source: 'odds-api.io', bookmaker: 'Bet365', sport: 'football', eventId, homeTeam: 'Getafe CF', awayTeam: 'RC Celta de Vigo', startsAt: '2026-09-07T17:00:00.000Z', capturedAt: staleAt, payloadUpdatedAt: staleAt, marketCount: 1, markets: [{ name: 'Match Winner', updatedAt: staleAt, odds: [{ selection: 'home', odds: 1.5 }] }] };
  const kv = new MemoryKV([
    ['operations:bet365-football-raw-mirror:index:v1', JSON.stringify(index)],
    [`operations:bet365-football-raw-mirror:event:v1:${encodeURIComponent(eventId)}`, JSON.stringify(staleSnap)]
  ]);
  const testEnv = { LIVE_KV: kv, BETPRO_ODDS_API_IO_KEY: 'test-key' };
  const nowMs = Date.parse(NOW);
  let oddsFetchCount = 0;
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v3/events') return { ok: true, status: 200, json: async () => [{ id: eventId, date: '2026-09-07T17:00:00.000Z', home: 'Getafe CF', away: 'RC Celta de Vigo', league: { name: 'La Liga' } }] };
    if (parsed.pathname === '/v3/odds') {
      oddsFetchCount++;
      return { ok: true, status: 200, json: async () => ({ id: eventId, home: 'Getafe CF', away: 'RC Celta de Vigo', date: '2026-09-07T17:00:00.000Z', bookmakers: { Bet365: [{ name: 'Asian Handicap', updatedAt: NOW, odds: [{ selection: 'Getafe CF -0.5', line: -0.5, odds: 1.80 }, { selection: 'RC Celta de Vigo +0.5', line: 0.5, odds: 2.05 }] }] } }) };
    }
    throw new Error(`unexpected_url_${url}`);
  };
  const result = await verifyExactBet365Quote(testEnv, { fixtureId: eventId, homeTeam: 'Getafe CF', awayTeam: 'RC Celta de Vigo', kickoff: '2026-09-07T17:00:00.000Z', market: 'asian_handicap', selection: 'away', line: 0.5, odds: 2.05 }, { nowMs, fetchImpl });
  assert.equal(result.ok, true, 'a real, fresh on-demand quote must rescue a candidate whose broad-mirror row was merely stale, not absent');
  assert.equal(result.verified.decimalOdd, 2.05);
  assert.equal(oddsFetchCount, 1, 'the on-demand refresh must be a single bounded fetch, never a retry loop');
});

test('a stale broad-mirror row is kept as the fail-closed fallback when the on-demand refresh genuinely finds nothing', async () => {
  const eventId = 'getafe-celta';
  const staleAt = '2026-09-07T09:00:00.000Z';
  const index = { schemaVersion: 1, updatedAt: staleAt, events: [{ eventId, homeTeam: 'Getafe CF', awayTeam: 'RC Celta de Vigo', startsAt: '2026-09-07T17:00:00.000Z', capturedAt: staleAt, marketCount: 1 }] };
  const staleSnap = { schemaVersion: 1, source: 'odds-api.io', bookmaker: 'Bet365', sport: 'football', eventId, homeTeam: 'Getafe CF', awayTeam: 'RC Celta de Vigo', startsAt: '2026-09-07T17:00:00.000Z', capturedAt: staleAt, payloadUpdatedAt: staleAt, marketCount: 1, markets: [] };
  const kv = new MemoryKV([
    ['operations:bet365-football-raw-mirror:index:v1', JSON.stringify(index)],
    [`operations:bet365-football-raw-mirror:event:v1:${encodeURIComponent(eventId)}`, JSON.stringify(staleSnap)]
  ]);
  const testEnv = { LIVE_KV: kv, BETPRO_ODDS_API_IO_KEY: 'test-key' };
  const nowMs = Date.parse(NOW);
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    if (parsed.pathname === '/v3/events') return { ok: true, status: 200, json: async () => [] };
    throw new Error(`unexpected_url_${url}`);
  };
  const result = await verifyExactBet365Quote(testEnv, { fixtureId: eventId, homeTeam: 'Getafe CF', awayTeam: 'RC Celta de Vigo', kickoff: '2026-09-07T17:00:00.000Z', market: 'asian_handicap', selection: 'away', line: 0.5, odds: 2.05 }, { nowMs, fetchImpl });
  assert.equal(result.ok, false);
  assert.deepEqual(result.blockers, ['BET365_MIRROR_QUOTE_STALE'], 'must still fail closed on the real stale snapshot, never fabricate freshness');
});

test('a genuinely fresh broad-mirror row never triggers an on-demand refresh (cache-hit fast path preserved)', async () => {
  const testEnv = { ...env(), BETPRO_ODDS_API_IO_KEY: 'test-key' };
  const fetchImpl = async (url) => { throw new Error(`should never be called for a fresh row: ${url}`); };
  const result = await verifyExactBet365Quote(testEnv, { fixtureId: 'getafe-celta', homeTeam: 'Getafe CF', awayTeam: 'RC Celta de Vigo', kickoff: '2026-09-07T17:00:00.000Z', market: 'asian_handicap', selection: 'away', line: 0.5, odds: 2.05 }, { nowMs: Date.parse(NOW), fetchImpl });
  assert.equal(result.ok, true);
});
