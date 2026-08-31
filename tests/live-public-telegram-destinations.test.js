const test = require('node:test');
const assert = require('node:assert/strict');

async function loadModule(){
  return import('../src/operations/live-telegram-fanout.js');
}

function memoryKv(){
  const values=new Map();
  return {
    async get(key){return values.get(key)??null;},
    async put(key,value){values.set(key,value);},
    values
  };
}

function approvedRecord(){
  return {
    recordId:'live-telegram-regression',
    state:'SHADOW_APPROVED',
    humanReviewApproved:true,
    humanReviewDecision:{decision:'APPROVE'}
  };
}

function livePublication(){
  return {
    live:true,
    status:'LIVE',
    homeTeam:'Alpha FC',
    awayTeam:'Beta FC',
    market:'asian_handicap_live',
    selection:'home',
    line:-0.5,
    odds:1.72,
    bet365Verified:true,
    committeeApproved:true
  };
}

test('resolves legacy/alias Gratis and Premium destinations without canonical env names', async()=>{
  const {resolvePublicTelegramDestination}=await loadModule();
  const env={
    BETPRO_GRATIS_CHAT_ID:'-100111',
    BETPRO_VIP_CHAT_ID:'-100222',
    PRIVATE_BOT_TOKEN:'shared-token'
  };
  const free=resolvePublicTelegramDestination(env,'free');
  const premium=resolvePublicTelegramDestination(env,'premium');
  assert.equal(free.ok,true);
  assert.equal(free.chatId,'-100111');
  assert.equal(free.chatIdSource,'BETPRO_GRATIS_CHAT_ID');
  assert.equal(free.credentials[0].source,'PRIVATE_BOT_TOKEN');
  assert.equal(premium.ok,true);
  assert.equal(premium.chatId,'-100222');
  assert.equal(premium.chatIdSource,'BETPRO_VIP_CHAT_ID');
});

test('publishes one approved LIVE pick independently to Gratis and Premium', async()=>{
  const {publishApprovedPickToPublicTelegram}=await loadModule();
  const kv=memoryKv(),calls=[];
  const env={
    BETPRO_GRATIS_CHAT_ID:'-100111',
    BETPRO_VIP_CHAT_ID:'-100222',
    PRIVATE_BOT_TOKEN:'shared-token',
    LIVE_KV:kv
  };
  const fetchImpl=async(url,options={})=>{
    const body=JSON.parse(options.body||'{}');
    calls.push({url,chatId:String(body.chat_id),text:String(body.text||'')});
    return {
      ok:true,
      status:200,
      async json(){return {ok:true,result:{message_id:calls.length,chat:{id:body.chat_id}}};}
    };
  };
  const result=await publishApprovedPickToPublicTelegram(env,approvedRecord(),livePublication(),'🎯 <b>TEST PICK</b>',{destinations:['free','premium'],fetchImpl,at:Date.parse('2026-08-31T18:30:00Z')});
  assert.equal(result.ok,true);
  assert.equal(result.results.length,2);
  assert.deepEqual(calls.map(call=>call.chatId),['-100111','-100222']);
  assert.ok(calls.every(call=>call.url.includes('/botshared-token/sendMessage')));
  assert.ok(result.results.every(row=>row.ok===true));
});

test('channel-specific bot token is tried before shared fallback and Telegram error remains diagnostic', async()=>{
  const {publishApprovedPickToPublicTelegram}=await loadModule();
  const kv=memoryKv(),calls=[];
  const env={
    BETPRO_TELEGRAM_FREE_CHAT_ID:'-100111',
    BETPRO_TELEGRAM_FREE_BOT_TOKEN:'free-token',
    TELEGRAM_BOT_TOKEN:'shared-token',
    LIVE_KV:kv
  };
  const fetchImpl=async(url)=>{
    calls.push(url);
    if(url.includes('/botfree-token/'))return {ok:false,status:403,async json(){return {ok:false,error_code:403,description:'Forbidden: bot is not a member of the channel chat'};}};
    return {ok:true,status:200,async json(){return {ok:true,result:{message_id:77,chat:{id:-100111}}};}};
  };
  const result=await publishApprovedPickToPublicTelegram(env,approvedRecord(),livePublication(),'🎯 TEST',{destinations:['free'],fetchImpl,at:Date.parse('2026-08-31T18:31:00Z')});
  assert.equal(result.ok,true);
  assert.equal(calls.length,2);
  assert.ok(calls[0].includes('/botfree-token/'));
  assert.ok(calls[1].includes('/botshared-token/'));
  assert.equal(result.results[0].credentialAttempts[0].errorCode,403);
  assert.match(result.results[0].credentialAttempts[0].error,/not a member/i);
  assert.equal(result.results[0].tokenSource,'TELEGRAM_BOT_TOKEN');
});
