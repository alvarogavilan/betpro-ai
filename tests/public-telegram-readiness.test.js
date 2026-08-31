const test=require('node:test');
const assert=require('node:assert/strict');

async function moduleUnderTest(){return import('../src/operations/public-telegram-readiness.js');}

function telegramMock(sequence=[]){
  const calls=[];
  const queue=[...sequence];
  const fetchImpl=async(url,options={})=>{
    const method=url.split('/').pop(),payload=JSON.parse(options.body||'{}'),next=queue.shift();calls.push({method,payload,url});
    if(typeof next==='function')return next({method,payload,url,calls});
    const body=next||{ok:true,result:{}};
    return{ok:body.ok!==false,status:body.ok===false?(body.error_code||400):200,async json(){return body;}};
  };
  return{fetchImpl,calls};
}

test('channel administrator with post permission is publish-ready',async()=>{
  const{probePublicTelegramChannel}=await moduleUnderTest();
  const mock=telegramMock([
    {ok:true,result:{id:42,username:'betpro_bot'}},
    {ok:true,result:{id:-100111,type:'channel',title:'BetPro Gratis'}},
    {ok:true,result:{status:'administrator',can_post_messages:true}}
  ]);
  const result=await probePublicTelegramChannel({BETPRO_TELEGRAM_FREE_CHAT_ID:'-100111',TELEGRAM_BOT_TOKEN:'token'},'free',{fetchImpl:mock.fetchImpl});
  assert.equal(result.ready,true);
  assert.equal(result.chatType,'channel');
  assert.equal(result.status,'administrator');
  assert.equal(result.tokenSource,'TELEGRAM_BOT_TOKEN');
  assert.deepEqual(mock.calls.map(call=>call.method),['getMe','getChat','getChatMember']);
});

test('tries next configured bot when first bot lacks channel permission',async()=>{
  const{probePublicTelegramChannel}=await moduleUnderTest();
  const mock=telegramMock([
    {ok:true,result:{id:1}},
    {ok:true,result:{id:-100111,type:'channel'}},
    {ok:true,result:{status:'member'}},
    {ok:true,result:{id:2}},
    {ok:true,result:{id:-100111,type:'channel'}},
    {ok:true,result:{status:'administrator',can_post_messages:true}}
  ]);
  const env={BETPRO_TELEGRAM_FREE_CHAT_ID:'-100111',BETPRO_TELEGRAM_FREE_BOT_TOKEN:'channel-token',TELEGRAM_BOT_TOKEN:'shared-token'};
  const result=await probePublicTelegramChannel(env,'free',{fetchImpl:mock.fetchImpl});
  assert.equal(result.ready,true);
  assert.equal(result.tokenSource,'TELEGRAM_BOT_TOKEN');
  assert.equal(result.attempts.length,2);
  assert.equal(result.attempts[0].reason,'TELEGRAM_BOT_CANNOT_PUBLISH');
});

test('reports Telegram permission failure without publishing any message',async()=>{
  const{probePublicTelegramChannel}=await moduleUnderTest();
  const mock=telegramMock([
    {ok:true,result:{id:42}},
    {ok:true,result:{id:-100222,type:'channel'}},
    {ok:true,result:{status:'administrator',can_post_messages:false}}
  ]);
  const result=await probePublicTelegramChannel({BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'-100222',TELEGRAM_BOT_TOKEN:'token'},'premium',{fetchImpl:mock.fetchImpl});
  assert.equal(result.ready,false);
  assert.equal(result.reason,'TELEGRAM_BOT_CANNOT_PUBLISH');
  assert.equal(mock.calls.some(call=>call.method==='sendMessage'),false);
});
