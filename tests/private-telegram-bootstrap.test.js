import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePrivateTelegramBootstrap,capturePrivateTelegramBootstrapUpdate,withPrivateReviewTelegramEnv,PRIVATE_TELEGRAM_CHAT_KEY } from '../src/operations/private-telegram-bootstrap.js';

const ADMIN='TEST_ADMIN';
const BOT='TEST_BOT';
function kv(){const store=new Map();return{store,async get(k){return store.get(k)??null;},async put(k,v){store.set(k,String(v));},async delete(k){store.delete(k);}};}
function adminRequest(method='POST'){return new Request('https://betpro.example/api/admin/telegram/private/bootstrap',{method,headers:{'x-admin-token':ADMIN}});}

function telegramFetch(){
  return async url=>{
    if(String(url).includes('/getMe'))return new Response(JSON.stringify({ok:true,result:{username:'BetProPrivateBot'}}),{status:200,headers:{'content-type':'application/json'}});
    if(String(url).includes('/setWebhook'))return new Response(JSON.stringify({ok:true,result:true}),{status:200,headers:{'content-type':'application/json'}});
    if(String(url).includes('/sendMessage'))return new Response(JSON.stringify({ok:true,result:{message_id:1}}),{status:200,headers:{'content-type':'application/json'}});
    return new Response(JSON.stringify({ok:false}),{status:404,headers:{'content-type':'application/json'}});
  };
}

test('admin bootstrap creates a short-lived signed start link without exposing the bot token',async()=>{
  const LIVE_KV=kv(),previous=globalThis.fetch;globalThis.fetch=telegramFetch();
  try{
    const response=await handlePrivateTelegramBootstrap(adminRequest(),{BETPRO_ADMIN_TOKEN:ADMIN,TELEGRAM_BOT_TOKEN:BOT,LIVE_KV});
    assert.equal(response.status,200);const body=await response.json();
    assert.equal(body.botUsername,'BetProPrivateBot');
    assert.match(body.startParameter,/^[a-f0-9]{36}$/);
    assert.equal(body.startUrl,`https://t.me/BetProPrivateBot?start=${body.startParameter}`);
    assert.doesNotMatch(JSON.stringify(body),new RegExp(BOT));
  }finally{globalThis.fetch=previous;}
});

test('only the exact bootstrap nonce from a private chat is persisted',async()=>{
  const LIVE_KV=kv(),previous=globalThis.fetch;globalThis.fetch=telegramFetch();
  try{
    const bootstrap=await handlePrivateTelegramBootstrap(adminRequest(),{BETPRO_ADMIN_TOKEN:ADMIN,TELEGRAM_BOT_TOKEN:BOT,LIVE_KV});
    const {startParameter}=await bootstrap.json();
    const wrong=new Request('https://betpro.example/api/telegram/pick-review-webhook',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:{text:'/start deadbeefdeadbeefdeadbeefdeadbeefdead',chat:{id:111,type:'private'}}})});
    assert.equal(await capturePrivateTelegramBootstrapUpdate(wrong,{TELEGRAM_BOT_TOKEN:BOT,LIVE_KV}),null);
    assert.equal(await LIVE_KV.get(PRIVATE_TELEGRAM_CHAT_KEY),null);
    const valid=new Request('https://betpro.example/api/telegram/pick-review-webhook',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({message:{text:`/start ${startParameter}`,chat:{id:222,type:'private'}}})});
    const captured=await capturePrivateTelegramBootstrapUpdate(valid,{TELEGRAM_BOT_TOKEN:BOT,LIVE_KV});
    assert.equal(captured.status,200);
    const stored=JSON.parse(await LIVE_KV.get(PRIVATE_TELEGRAM_CHAT_KEY));
    assert.equal(stored.chatId,'222');
  }finally{globalThis.fetch=previous;}
});

test('stored private chat is injected only when no explicit private chat env exists',async()=>{
  const LIVE_KV=kv();await LIVE_KV.put(PRIVATE_TELEGRAM_CHAT_KEY,JSON.stringify({chatId:'333'}));
  const hydrated=await withPrivateReviewTelegramEnv({TELEGRAM_BOT_TOKEN:BOT,LIVE_KV});
  assert.equal(hydrated.TELEGRAM_CHAT_ID,'333');
  const explicit=await withPrivateReviewTelegramEnv({TELEGRAM_BOT_TOKEN:BOT,TELEGRAM_CHAT_ID:'444',LIVE_KV});
  assert.equal(explicit.TELEGRAM_CHAT_ID,'444');
});
