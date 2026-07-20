const assert=require('node:assert/strict');
const test=require('node:test');

async function load(){return import('../scripts/request-private-review-telegram.mjs');}

test('requests the latest pending pick in the private Telegram channel',async()=>{
  const calls=[];
  const fetchImpl=async(url,options)=>{
    calls.push({url,options});
    return {ok:true,status:200,json:async()=>({ok:true,messageId:123,chatId:'private'})};
  };
  const {requestPrivateReviewTelegram}=await load();
  const result=await requestPrivateReviewTelegram({base:'https://worker.example/',adminToken:'secret',fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.messageId,123);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://worker.example/api/admin/picks/review/request');
  assert.equal(calls[0].options.method,'POST');
  assert.equal(calls[0].options.headers['x-admin-token'],'secret');
});

test('preserves idempotent duplicate review notifications as success',async()=>{
  const fetchImpl=async()=>({ok:true,status:200,json:async()=>({ok:true,idempotent:true,duplicate:true,reason:'REVIEW_OPPORTUNITY_ALREADY_NOTIFIED'})});
  const {requestPrivateReviewTelegram}=await load();
  const result=await requestPrivateReviewTelegram({base:'https://worker.example',adminToken:'secret',fetchImpl});
  assert.equal(result.ok,true);
  assert.equal(result.duplicate,true);
  assert.equal(result.idempotent,true);
});

test('surfaces Telegram delivery failures',async()=>{
  const fetchImpl=async()=>({ok:false,status:424,json:async()=>({ok:false,error:'TELEGRAM_REVIEW_NOT_CONFIGURED'})});
  const {requestPrivateReviewTelegram}=await load();
  const result=await requestPrivateReviewTelegram({base:'https://worker.example',adminToken:'secret',fetchImpl});
  assert.equal(result.ok,false);
  assert.equal(result.error,'TELEGRAM_REVIEW_NOT_CONFIGURED');
  assert.equal(result.httpStatus,424);
});
