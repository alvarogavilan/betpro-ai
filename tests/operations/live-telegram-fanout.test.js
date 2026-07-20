import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAutomaticLiveTelegramMessage,publishApprovedLiveToPublicTelegram } from '../../src/operations/live-telegram-fanout.js';

function kv(){const values=new Map();return{values,async get(key){return values.get(key)??null;},async put(key,value){values.set(key,value);}};}
const publication={live:true,status:'LIVE',homeTeam:'Betis',awayTeam:'Sevilla',competition:'Test League',minute:63,score:'1-1',market:'corners_live',selection:'over',line:8.5,odds:1.9,entryCondition:'La presión continúa',invalidationCondition:'Expulsión o cambio de ritmo',sportsThesis:'La producción ofensiva y territorial sostiene una oportunidad de córners mientras se mantenga el ritmo actual.',bet365Verified:true,committeeApproved:true};
const record={recordId:'live-record',state:'SHADOW_APPROVED',odds:1.9,humanReviewApproved:true,humanReviewDecision:{decision:'APPROVE'}};
const env=LIVE_KV=>({LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_ALERT_CHAT_ID:'private',BETPRO_TELEGRAM_FREE_CHAT_ID:'free',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'});

function response(messageId){return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:messageId}})};}

test('builds an immediate responsible LIVE message',()=>{
  const message=buildAutomaticLiveTelegramMessage(record,publication);
  assert.match(message,/PICK LIVE VERIFICADO/);
  assert.match(message,/Cuota Bet365/);
  assert.match(message,/Juego responsable/);
  assert.doesNotMatch(message,/Aprobar|Rechazar|revisión necesaria/i);
});

test('sends one explicitly approved verified LIVE pick to private, free and premium',async()=>{
  const LIVE_KV=kv(),calls=[];
  const result=await publishApprovedLiveToPublicTelegram(env(LIVE_KV),record,publication,'',{fetchImpl:async(url,options)=>{calls.push({url:String(url),body:JSON.parse(options.body)});return response(calls.length);}});
  assert.equal(result.ok,true);
  assert.equal(result.attempted,true);
  assert.equal(result.automaticLive,false);
  assert.equal(result.privateAlreadyDelivered,false);
  assert.equal(result.externalEffectsExecuted,true);
  assert.deepEqual(result.results.map(item=>item.channel),['private','free','premium']);
  assert.deepEqual(calls.map(call=>call.body.chat_id),['private','free','premium']);
  assert.equal([...LIVE_KV.values.keys()].filter(key=>key.startsWith('betpro:telegram:live-published:')).length,3);
});

test('does not duplicate private delivery when the approved message was already sent there',async()=>{
  const LIVE_KV=kv(),calls=[];
  const result=await publishApprovedLiveToPublicTelegram(env(LIVE_KV),record,publication,'approved private message',{fetchImpl:async(url,options)=>{calls.push({url:String(url),body:JSON.parse(options.body)});return response(calls.length);}});
  assert.equal(result.ok,true);
  assert.equal(result.privateAlreadyDelivered,true);
  assert.deepEqual(result.results.map(item=>item.channel),['free','premium']);
  assert.deepEqual(calls.map(call=>call.body.chat_id),['free','premium']);
  assert.equal([...LIVE_KV.values.keys()].filter(key=>key.startsWith('betpro:telegram:live-published:')).length,2);
});

test('deduplicates every channel on repeated delivery',async()=>{
  const LIVE_KV=kv();let calls=0;
  const options={fetchImpl:async()=>{calls+=1;return response(calls);}};
  const first=await publishApprovedLiveToPublicTelegram(env(LIVE_KV),record,publication,'',options);
  const second=await publishApprovedLiveToPublicTelegram(env(LIVE_KV),record,publication,'',options);
  assert.equal(first.ok,true);
  assert.equal(second.ok,true);
  assert.equal(calls,3);
  assert.equal(second.results.every(item=>item.duplicate===true),true);
  assert.equal(second.externalEffectsExecuted,false);
});

test('fails closed before immutable human approval',async()=>{
  const LIVE_KV=kv();
  const scenarios=[
    {...record,state:'SHADOW_PENDING_HUMAN_REVIEW'},
    {...record,humanReviewApproved:false},
    {...record,humanReviewDecision:{decision:'REJECT'}}
  ];
  for(const unapproved of scenarios){
    const result=await publishApprovedLiveToPublicTelegram(env(LIVE_KV),unapproved,publication,'',{fetchImpl:async()=>{throw new Error('network must not be used');}});
    assert.equal(result.ok,false);
    assert.equal(result.blocked,true);
    assert.equal(result.attempted,false);
    assert.equal(result.externalEffectsExecuted,false);
  }
});

test('fails closed for prematch, missing verification or incomplete channel configuration',async()=>{
  const LIVE_KV=kv();
  const scenarios=[
    [env(LIVE_KV),record,{...publication,live:false,status:'PREMATCH'}],
    [env(LIVE_KV),record,{...publication,bet365Verified:false}],
    [env(LIVE_KV),record,{...publication,committeeApproved:false}],
    [{LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_ALERT_CHAT_ID:'private',BETPRO_TELEGRAM_FREE_CHAT_ID:'free'},record,publication]
  ];
  for(const args of scenarios){
    const result=await publishApprovedLiveToPublicTelegram(...args,'',{fetchImpl:async()=>{throw new Error('network must not be used');}});
    assert.equal(result.ok,false);
    assert.equal(result.blocked,true);
    assert.equal(result.attempted,false);
    assert.equal(result.externalEffectsExecuted,false);
  }
});
