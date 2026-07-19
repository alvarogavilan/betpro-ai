import assert from 'node:assert/strict';
import test from 'node:test';
import { publishApprovedLiveToPublicTelegram } from '../../src/operations/live-telegram-fanout.js';

const publication={live:true,status:'LIVE',bet365Verified:true,committeeApproved:true};
const record={humanReviewApproved:true};

test('blocks approved live Telegram fan-out with zero external effects',async()=>{
  let calls=0;
  const result=await publishApprovedLiveToPublicTelegram({
    TELEGRAM_BOT_TOKEN:'token',
    BETPRO_TELEGRAM_FREE_CHAT_ID:'free',
    BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'
  },record,publication,'LIVE pick',{fetchImpl:async()=>{
    calls+=1;
    throw new Error('unexpected network call');
  }});

  assert.equal(result.ok,false);
  assert.equal(result.blocked,true);
  assert.deepEqual(result.blockers,['AUTOMATIC_TELEGRAM_PUBLICATION_DISABLED']);
  assert.equal(result.externalEffectsExecuted,false);
  assert.deepEqual(result.results,[]);
  assert.equal(calls,0);
});

test('remains fail closed regardless of approval, match state or credentials',async()=>{
  const scenarios=[
    [{},record,{...publication,live:false,status:'PREMATCH'},'pick'],
    [{},{humanReviewApproved:false},publication,'pick'],
    [{ TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free' },record,publication,'LIVE pick'],
    [{ TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium' },record,publication,'LIVE pick']
  ];

  for(const args of scenarios){
    const result=await publishApprovedLiveToPublicTelegram(...args);
    assert.equal(result.ok,false);
    assert.equal(result.blocked,true);
    assert.deepEqual(result.blockers,['AUTOMATIC_TELEGRAM_PUBLICATION_DISABLED']);
    assert.equal(result.externalEffectsExecuted,false);
    assert.deepEqual(result.results,[]);
  }
});
