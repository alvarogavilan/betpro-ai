import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePrivateTelegramPickAdmin } from '../src/operations/private-telegram-pick-admin.js';

function kvWith(record){
  const key=`betpro:shadow:picks:${record.recordId}`;
  const store=new Map([[key,JSON.stringify(record)],['betpro:shadow:picks:latest',JSON.stringify({key,recordId:record.recordId,createdAt:record.createdAt})]]);
  return {store,async get(k){return store.get(k)??null;},async put(k,v){store.set(k,String(v));}};
}

const baseRecord={
  recordId:'fixture-1:match_winner:home:2026-07-18t00:00:00-000z',
  state:'SHADOW_PENDING_HUMAN_REVIEW',fixtureId:'fixture-1',market:'match_winner',selection:'home',odds:3,
  createdAt:'2026-07-18T00:00:00.000Z',observedAt:'2026-07-17T23:44:45.272Z',humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,
  publication:{homeTeam:'Londrina',awayTeam:'Botafogo',competition:'Brazil Serie B',market:'match_winner',selection:'home',odds:3,bookmaker:'Bet365',sportsThesis:'Tesis auditada.',bet365Verified:true,committeeApproved:true},telegram:{sent:false}
};

function request(path,body,method='POST'){
  return new Request(`https://example.test${path}`,{method,headers:{'x-admin-token':'secret','content-type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body)});
}

test('requires explicit human approval',async()=>{
  const LIVE_KV=kvWith(baseRecord);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:false}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV});
  assert.equal(response.status,409);
  const payload=await response.json();
  assert.ok(payload.blockers.includes('EXPLICIT_HUMAN_APPROVAL_REQUIRED'));
});

test('rejects pending pick with mandatory reason and audit trail',async()=>{
  const LIVE_KV=kvWith(baseRecord);
  const missing=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV});
  assert.equal(missing.status,400);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{recordId:baseRecord.recordId,reason:'Cuota ya deteriorada'}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV});
  assert.equal(response.status,200);
  const key=`betpro:shadow:picks:${baseRecord.recordId}`;
  const stored=JSON.parse(LIVE_KV.store.get(key));
  assert.equal(stored.state,'HUMAN_REJECTED');
  assert.equal(stored.humanReviewRejectionReason,'Cuota ya deteriorada');
  assert.equal(stored.auditTrail.at(-1).event,'HUMAN_REJECTED');
  assert.equal(stored.odds,3);
  assert.equal(stored.observedAt,baseRecord.observedAt);
});

test('sends once to private Telegram and persists audit state',async()=>{
  const LIVE_KV=kvWith(baseRecord);
  const originalFetch=globalThis.fetch;
  let sends=0;
  globalThis.fetch=async(url,init)=>{ sends+=1; assert.match(String(url),/api\.telegram\.org/); const body=JSON.parse(init.body); assert.equal(body.chat_id,'private-chat'); return new Response(JSON.stringify({ok:true,result:{message_id:77,chat:{id:'private-chat'}}}),{status:200,headers:{'content-type':'application/json'}}); };
  try{
    const env={BETPRO_ADMIN_TOKEN:'secret',TELEGRAM_BOT_TOKEN:'bot-token',TELEGRAM_CHAT_ID:'private-chat',LIVE_KV};
    const first=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env);
    assert.equal(first.status,200);
    const payload=await first.json();
    assert.equal(payload.state,'HUMAN_APPROVED_TELEGRAM_SENT');
    assert.equal(payload.telegram.messageId,77);
    const second=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env);
    const secondPayload=await second.json();
    assert.equal(secondPayload.idempotent,true);
    assert.equal(sends,1);
  } finally { globalThis.fetch=originalFetch; }
});

test('settles only approved pick, computes CLV, and preserves original observation',async()=>{
  const pendingKv=kvWith(baseRecord);
  const blocked=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/settle',{outcome:'WON',closingOdds:2.5}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:pendingKv});
  assert.equal(blocked.status,409);
  const approved={...baseRecord,state:'HUMAN_APPROVED_TELEGRAM_SENT',humanReviewApproved:true,humanReviewApprovedAt:'2026-07-18T00:10:00.000Z',externalEffectsExecuted:true,telegram:{sent:true,messageId:77,chatId:'private-chat'}};
  const LIVE_KV=kvWith(approved);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/settle',{recordId:approved.recordId,outcome:'WON',closingOdds:2.5,source:'API_FOOTBALL_VERIFIED'}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV});
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.equal(payload.state,'SETTLED');
  assert.equal(payload.settlement.clv,0.2);
  const key=`betpro:shadow:picks:${approved.recordId}`;
  const stored=JSON.parse(LIVE_KV.store.get(key));
  assert.equal(stored.odds,3);
  assert.equal(stored.observedAt,baseRecord.observedAt);
  assert.equal(stored.closingOdds,2.5);
  assert.equal(stored.outcome,'WON');
  assert.equal(stored.auditTrail.at(-1).event,'PICK_SETTLED');
  const duplicate=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/settle',{outcome:'WON',closingOdds:2.5}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV});
  assert.equal(duplicate.status,409);
  const duplicatePayload=await duplicate.json();
  assert.ok(duplicatePayload.blockers.includes('PICK_ALREADY_SETTLED'));
});
