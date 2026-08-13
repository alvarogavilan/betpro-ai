import test from 'node:test';
import assert from 'node:assert/strict';
import entrypoint from '../../src/runtime/live-prematch-entrypoint-v50.js';
import {PRIVATE_TELEGRAM_CHAT_KEY} from '../../src/operations/private-telegram-bootstrap.js';

// 2026-08-13 real production evidence (issue #616, run 31652906680): a real, fully-qualified
// pick (all upstream gates already passed) reached the private-review handoff during a
// /api/admin/picks/scan-now cycle but failed with PRIVATE_REVIEW_DESTINATION_REQUIRED, because
// this manual entry point fell through to the unhydrated dispatch branch below -- unlike the
// scheduled cron cycles and /api/admin/picks/review/* routes, which already hydrate a
// KV-bootstrapped TELEGRAM_CHAT_ID via withPrivateReviewTelegramEnv before dispatching. This
// proves the fix by asserting the hydration KV read actually happens for this exact path,
// regardless of what the downstream handler ultimately returns.
test('/api/admin/picks/scan-now hydrates the KV-linked private Telegram chat before dispatching',async()=>{
  let readCount=0;
  const env={
    TELEGRAM_BOT_TOKEN:'bot',
    BETPRO_ADMIN_TOKEN:'test-admin-token',
    LIVE_KV:{
      async get(key){if(key===PRIVATE_TELEGRAM_CHAT_KEY){readCount+=1;return JSON.stringify({chatId:'999'});}return null;},
      async put(){},
      async delete(){},
      async list(){return{keys:[],list_complete:true};}
    }
  };
  // An unauthorized request still exercises hydration (it runs before the downstream handler's
  // own auth check), avoiding any need to mock the full governed-scan provider pipeline.
  const request=new Request('https://example.com/api/admin/picks/scan-now',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({confirmRemote:true})});
  await entrypoint.fetch(request,env,{});
  assert.equal(readCount,1,'withPrivateReviewTelegramEnv must read the bootstrapped private chat for this path');
});

test('/api/admin/picks/review/* routes keep their existing hydration behavior unchanged',async()=>{
  let readCount=0;
  const env={
    TELEGRAM_BOT_TOKEN:'bot',
    BETPRO_ADMIN_TOKEN:'test-admin-token',
    LIVE_KV:{
      async get(key){if(key===PRIVATE_TELEGRAM_CHAT_KEY){readCount+=1;return JSON.stringify({chatId:'999'});}return null;},
      async put(){},
      async delete(){},
      async list(){return{keys:[],list_complete:true};}
    }
  };
  const request=new Request('https://example.com/api/admin/picks/review/readiness',{method:'GET'});
  await entrypoint.fetch(request,env,{});
  assert.equal(readCount,1);
});
