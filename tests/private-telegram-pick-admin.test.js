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
  createdAt:'2026-07-18T00:00:00.000Z',humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,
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
