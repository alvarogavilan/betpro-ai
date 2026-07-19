import assert from 'node:assert/strict';
import test from 'node:test';
import { publishApprovedLiveToPublicTelegram } from '../../src/operations/live-telegram-fanout.js';

const publication={live:true,status:'LIVE',bet365Verified:true,committeeApproved:true};
const record={humanReviewApproved:true};

test('fans an approved live pick out to free and premium Telegram',async()=>{
  const calls=[];
  const result=await publishApprovedLiveToPublicTelegram({
    TELEGRAM_BOT_TOKEN:'token',
    BETPRO_TELEGRAM_FREE_CHAT_ID:'free',
    BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'
  },record,publication,'LIVE pick',{fetchImpl:async(url,options)=>{
    calls.push({url,body:JSON.parse(options.body)});
    return {ok:true,status:200,json:async()=>({ok:true,result:{message_id:calls.length,chat:{id:calls.at(-1).body.chat_id}}})};
  }});
  assert.equal(result.ok,true);
  assert.equal(calls.length,2);
  assert.deepEqual(calls.map(call=>call.body.chat_id),['free','premium']);
  assert.equal(result.results.every(item=>item.externalEffectsExecuted),true);
});

test('blocks prematch and unapproved records without network effects',async()=>{
  let calls=0;
  const fetchImpl=async()=>{calls+=1; throw new Error('unexpected network call');};
  const prematch=await publishApprovedLiveToPublicTelegram({},record,{...publication,live:false,status:'PREMATCH'},'pick',{fetchImpl});
  const unapproved=await publishApprovedLiveToPublicTelegram({}, {humanReviewApproved:false},publication,'pick',{fetchImpl});
  assert.equal(prematch.blockers.includes('LIVE_PICK_REQUIRED'),true);
  assert.equal(unapproved.blockers.includes('HUMAN_APPROVAL_REQUIRED'),true);
  assert.equal(calls,0);
});

test('fails closed when either destination is missing',async()=>{
  const result=await publishApprovedLiveToPublicTelegram({
    TELEGRAM_BOT_TOKEN:'token',
    BETPRO_TELEGRAM_FREE_CHAT_ID:'free'
  },record,publication,'LIVE pick',{fetchImpl:async()=>({ok:true,status:200,json:async()=>({ok:true,result:{message_id:1,chat:{id:'free'}}})})});
  assert.equal(result.ok,false);
  assert.equal(result.results.find(item=>item.channel==='TELEGRAM_PREMIUM').error,'TELEGRAM_CHAT_ID_REQUIRED');
});

test('retries a transient Telegram failure up to success',async()=>{
  const attemptsByChat=new Map();
  const result=await publishApprovedLiveToPublicTelegram({
    TELEGRAM_BOT_TOKEN:'token',
    BETPRO_TELEGRAM_FREE_CHAT_ID:'free',
    BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'
  },record,publication,'LIVE pick',{fetchImpl:async(_url,options)=>{
    const chatId=JSON.parse(options.body).chat_id;
    const attempts=(attemptsByChat.get(chatId)||0)+1;
    attemptsByChat.set(chatId,attempts);
    if(chatId==='free'&&attempts===1)return {ok:false,status:502,json:async()=>({ok:false,description:'temporary'})};
    return {ok:true,status:200,json:async()=>({ok:true,result:{message_id:attempts,chat:{id:chatId}}})};
  }});
  assert.equal(result.ok,true);
  assert.equal(result.results.find(item=>item.channel==='TELEGRAM_FREE').attempts,2);
  assert.equal(result.results.find(item=>item.channel==='TELEGRAM_PREMIUM').attempts,1);
});
