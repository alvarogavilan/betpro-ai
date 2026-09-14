import assert from 'node:assert/strict';
import test from 'node:test';
import { buildShadowPickRecord, persistShadowPickRecord } from '../../src/operations/shadow-pick-ledger.js';

function proposal(overrides={}){
  return {
    status:'PENDING_HUMAN_REVIEW',
    candidate:{fixtureId:'fx-1',market:'total_goals',selection:'over_2_5',odds:1.91,observedAt:'2026-07-16T12:00:00Z'},
    safety:{humanReviewRequired:true},
    ...overrides
  };
}

class MemoryKV{
  constructor(){this.values=new Map();}
  async get(key){return this.values.get(key) ?? null;}
  async put(key,value){this.values.set(key,value);}
  async delete(key){this.values.delete(key);}
}

test('builds an immutable shadow record only from a pending human-review proposal',()=>{
  const result=buildShadowPickRecord({proposal:proposal(),now:'2026-07-16T12:01:00Z',evidenceHash:'sha256:test'});
  assert.equal(result.ok,true);
  assert.equal(result.record.schemaVersion,5);
  assert.equal(result.record.state,'SHADOW_PENDING_HUMAN_REVIEW');
  assert.equal(result.record.externalEffectsExecuted,false);
  assert.equal(result.record.humanReviewRequired,true);
});

test('preserves quantitative pricing, confidence and market comparison without recalculation',()=>{
  const quantitative=proposal({
    modelProbability:0.58,impliedProbability:0.5,edge:0.08,expectedValue:0.16,fairOdds:1.724137931,minimumAcceptableOdd:1.9,
    confidence:72,risk:31,riskLevel:'MEDIUM',dataQuality:91,
    availableOdds:[{bookmaker:'Bet365',odd:2},{bookmaker:'Pinnacle',odd:2.06},{bookmaker:'10Bet',odd:1.98}],
    consensusTrace:{dispersionPct:0.03,rangePct:0.05},
    marketComparison:{requiredFamilies:3,actualFamilies:3,ranked:[{market:'total_goals'}],discarded:[{market:'btts'},{market:'asian_handicap'}]},
    marketSelectionReason:'La alternativa seleccionada conserva el mejor equilibrio entre probabilidad, precio y riesgo documentado.',
    discardedMarkets:[{market:'btts',reason:'edge_inferior'}],
    candidate:{fixtureId:'fx-q',homeTeam:'Local',awayTeam:'Visitante',market:'total_goals',selection:'over_2_5',odds:2,observedAt:'2026-07-16T12:00:00Z',modelProbability:0.58,impliedProbability:0.5,edge:0.08,expectedValue:0.16,fairOdds:1.724137931,minimumAcceptableOdd:1.9,confidence:72,risk:31,riskLevel:'MEDIUM',dataQuality:91,bestAvailableOdds:2.06,bestAvailableBookmaker:'Pinnacle'}
  });
  const result=buildShadowPickRecord({proposal:quantitative,now:'2026-07-16T12:01:00Z',evidenceHash:'quant-hash'});
  const pub=result.record.publication;
  assert.equal(pub.modelProbability,0.58);
  assert.equal(pub.impliedProbability,0.5);
  assert.equal(pub.edge,0.08);
  assert.equal(pub.expectedValue,0.16);
  assert.equal(pub.fairOdds,1.724137931);
  assert.equal(pub.minimumAcceptableOdd,1.9);
  assert.equal(pub.confidence,72);
  assert.equal(pub.risk,31);
  assert.equal(pub.riskLevel,'MEDIUM');
  assert.equal(pub.dataQuality,91);
  assert.equal(pub.availableOdds.length,3);
  assert.equal(pub.consensusTrace.dispersionPct,0.03);
  assert.equal(pub.marketComparison.actualFamilies,3);
  assert.match(pub.marketSelectionReason,/mejor equilibrio/);
  assert.equal(pub.discardedMarkets.length,1);
});

test('preserves the live status and entry conditions for post-approval delivery',()=>{
  const result=buildShadowPickRecord({now:'2026-07-16T12:00:30Z',proposal:proposal({candidate:{fixtureId:'fx-live',market:'corners_live',selection:'over',line:8.5,odds:1.9,observedAt:'2026-07-16T12:00:00Z',live:true,status:'LIVE',minute:63,score:'1-1',entryCondition:'La presión continúa',invalidationCondition:'Expulsión o cambio de ritmo'}})});
  assert.equal(result.record.publication.live,true);
  assert.equal(result.record.publication.minute,63);
  assert.equal(result.record.publication.score,'1-1');
  assert.equal(result.record.publication.entryCondition,'La presión continúa');
  assert.equal(result.record.publication.invalidationCondition,'Expulsión o cambio de ritmo');
});

test('fails closed when proposal is blocked or incomplete',()=>{
  const result=buildShadowPickRecord({proposal:proposal({status:'BLOCKED',candidate:{fixtureId:'fx-1'}})});
  assert.equal(result.ok,false);
  assert.equal(result.blockers.includes('PROPOSAL_NOT_PENDING_HUMAN_REVIEW'),true);
  assert.equal(result.blockers.includes('MARKET_REQUIRED'),true);
});

test('requires LIVE_KV for durable shadow evidence',async()=>{
  const result=await persistShadowPickRecord({}, {proposal:proposal()});
  assert.equal(result.ok,false);
  assert.deepEqual(result.blockers,['LIVE_KV_REQUIRED']);
});

test('persists once and refuses silent overwrite',async()=>{
  const LIVE_KV=new MemoryKV();
  const input={proposal:proposal(),recordId:'record-1',now:'2026-07-16T12:01:00Z'};
  const first=await persistShadowPickRecord({LIVE_KV},input);
  const second=await persistShadowPickRecord({LIVE_KV},input);
  assert.equal(first.persisted,true);
  assert.equal(second.persisted,false);
  assert.deepEqual(second.blockers,['SHADOW_RECORD_ALREADY_EXISTS']);
  assert.ok(await LIVE_KV.get('betpro:shadow:picks:latest'));
});

// 2026-09-14 (real CEO report: "me han vuelto a llegar repetidos picks"): the real review cycle
// (governed-pick-review-cycle.js -> handoffBestPickToPrivateReview -> persistShadowPickRecord)
// never passes an explicit recordId -- it relies entirely on the auto-derived fallback. The
// fallback used to include observedAt, so re-evaluating the exact same still-decisive
// fixture/market/selection on a later scan (a different observedAt, everything else identical)
// minted a brand-new recordId every time, sailing straight past SHADOW_RECORD_ALREADY_EXISTS and
// flowing through review/notification/auto-publish as if it were a new pick -- the same pick
// arriving over and over.
test('re-evaluating the exact same fixture/market/selection/line on a LATER scan (different observedAt) is recognized as the same logical pick, not a fresh duplicate',async()=>{
  const LIVE_KV=new MemoryKV();
  const firstScan=proposal({candidate:{fixtureId:'fx-repeat',homeTeam:'Independiente',awayTeam:'San Lorenzo',market:'total_goals',selection:'under',line:2.5,odds:1.43,observedAt:'2026-07-16T12:00:00Z'}});
  const secondScan=proposal({candidate:{fixtureId:'fx-repeat',homeTeam:'Independiente',awayTeam:'San Lorenzo',market:'total_goals',selection:'under',line:2.5,odds:1.43,observedAt:'2026-07-16T12:05:00Z'}});
  const first=await persistShadowPickRecord({LIVE_KV},{proposal:firstScan,now:'2026-07-16T12:00:30Z'});
  const second=await persistShadowPickRecord({LIVE_KV},{proposal:secondScan,now:'2026-07-16T12:05:30Z'});
  assert.equal(first.persisted,true);
  assert.equal(second.persisted,false,'a later re-evaluation of the identical opportunity must not mint a new record');
  assert.deepEqual(second.blockers,['SHADOW_RECORD_ALREADY_EXISTS']);
  assert.equal(first.record.recordId,second.record.recordId);
});

test('a genuinely different line for the same fixture/market/selection is still its own distinct pick',async()=>{
  const LIVE_KV=new MemoryKV();
  const overUnder25=proposal({candidate:{fixtureId:'fx-repeat',market:'total_goals',selection:'under',line:2.5,odds:1.43,observedAt:'2026-07-16T12:00:00Z'}});
  const overUnder35=proposal({candidate:{fixtureId:'fx-repeat',market:'total_goals',selection:'under',line:3.5,odds:1.20,observedAt:'2026-07-16T12:00:00Z'}});
  const first=await persistShadowPickRecord({LIVE_KV},{proposal:overUnder25,now:'2026-07-16T12:00:30Z'});
  const second=await persistShadowPickRecord({LIVE_KV},{proposal:overUnder35,now:'2026-07-16T12:00:30Z'});
  assert.equal(first.persisted,true);
  assert.equal(second.persisted,true);
  assert.notEqual(first.record.recordId,second.record.recordId);
});

test('persists without requesting Telegram review or using the network',async()=>{
  const LIVE_KV=new MemoryKV();
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>{throw new Error('network must not be used during persistence');};
  try{
    const result=await persistShadowPickRecord({
      LIVE_KV,
      BETPRO_ALERT_BOT_TOKEN:'token',
      BETPRO_ALERT_CHAT_ID:'private',
      BETPRO_ADMIN_TOKEN:'admin',
      BETPRO_PUBLIC_BASE_URL:'https://example.test'
    },{
      proposal:proposal({candidate:{fixtureId:'fx-2',homeTeam:'Home',awayTeam:'Away',market:'total_goals',selection:'over_2_5',odds:1.91,observedAt:'2026-07-16T12:00:00Z'}}),
      recordId:'record-review',
      now:'2026-07-16T12:02:00Z'
    });
    assert.equal(result.persisted,true);
    assert.equal(result.record.telegram.reviewRequested,false);
    assert.equal(result.record.externalEffectsExecuted,false);
    assert.deepEqual(result.record.auditTrail,[]);
  }finally{
    globalThis.fetch=originalFetch;
  }
});

// Diagnosis: persistShadowPickRecord() made two sequential unguarded LIVE_KV.put() calls -- the
// durable record itself, then the "betpro:shadow:picks:latest" pointer used by admin tooling
// (e.g. private-telegram-pick-admin.js's latestRecord()) to find the most recent pending pick.
// If the second write failed, the exception propagated uncaught into handoffBestPickToPrivateReview()
// (pick-review-handoff.js), which has no try/catch around this call -- aborting the rest of that
// governed review cycle tick even though the actual pick record had already been safely persisted.
test('persists the record even when the secondary latest-pointer write fails, without throwing',async()=>{
  const LIVE_KV=new MemoryKV();
  const originalPut=LIVE_KV.put.bind(LIVE_KV);
  LIVE_KV.put=async(key,value)=>{
    if(key==='betpro:shadow:picks:latest')throw new Error('kv_put_failed');
    return originalPut(key,value);
  };
  const result=await persistShadowPickRecord({LIVE_KV},{proposal:proposal(),recordId:'record-pointer-failure',now:'2026-07-16T12:02:00Z'});
  assert.equal(result.persisted,true);
  assert.equal(result.latestPointerPersisted,false);
  assert.match(result.latestPointerError,/kv_put_failed/);
  assert.ok(LIVE_KV.values.has(result.key), 'the record itself must still be durably persisted');
  assert.equal(LIVE_KV.values.has('betpro:shadow:picks:latest'), false, 'the pointer write genuinely failed and must not appear to have succeeded');
});

test('persists safely when private Telegram is not configured',async()=>{
  const LIVE_KV=new MemoryKV();
  const result=await persistShadowPickRecord({LIVE_KV},{proposal:proposal(),recordId:'record-no-telegram',now:'2026-07-16T12:02:00Z'});
  assert.equal(result.persisted,true);
  assert.equal(result.record.telegram.reviewRequested,false);
  assert.equal(result.externalEffectsExecuted,false);
  assert.ok(await LIVE_KV.get(result.key));
});
