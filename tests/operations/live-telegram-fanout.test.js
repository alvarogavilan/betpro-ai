import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApprovedTelegramMessage,publishApprovedPickToPublicTelegram,publishApprovedLiveToPublicTelegram } from '../../src/operations/live-telegram-fanout.js';

function kv(){const values=new Map();return{values,async get(key){return values.get(key)??null;},async put(key,value){values.set(key,value);}};}
const livePublication={live:true,status:'LIVE',homeTeam:'Betis',awayTeam:'Sevilla',competition:'Test League',minute:63,score:'1-1',market:'corners_live',selection:'over',line:8.5,odds:1.9,entryCondition:'La presión continúa',invalidationCondition:'Expulsión o cambio de ritmo',sportsThesis:'La producción ofensiva y territorial sostiene una oportunidad de córners mientras se mantenga el ritmo actual.',bet365Verified:true,committeeApproved:true};
const prematchPublication={...livePublication,live:false,status:'PREMATCH',minute:null,score:'',market:'double_chance',selection:'home_or_draw',line:'',kickoff:'2026-07-21T18:00:00Z'};
const record={recordId:'approved-record',state:'SHADOW_APPROVED',humanReviewApproved:true,humanReviewDecision:{decision:'APPROVE',reviewer:'Alvaro'},odds:1.9};
const env=LIVE_KV=>({LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'});
function response(messageId){return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:messageId}})};}

test('builds responsible approved messages for LIVE and prematch',()=>{
  const liveMessage=buildApprovedTelegramMessage(record,livePublication);
  const prematchMessage=buildApprovedTelegramMessage(record,prematchPublication);
  assert.match(liveMessage,/PICK LIVE APROBADO/);
  assert.match(prematchMessage,/PICK PREPARTIDO APROBADO/);
  for(const message of [liveMessage,prematchMessage]){
    assert.match(message,/Cuota Bet365/);
    assert.match(message,/Aprobación humana registrada/);
    assert.match(message,/Juego responsable/);
  }
});

test('sends an approved LIVE pick only to Free and Premium',async()=>{
  const LIVE_KV=kv(),calls=[];
  const result=await publishApprovedLiveToPublicTelegram(env(LIVE_KV),record,livePublication,'',{fetchImpl:async(url,options)=>{calls.push({url:String(url),body:JSON.parse(options.body)});return response(calls.length);}});
  assert.equal(result.ok,true);
  assert.equal(result.pickType,'live');
  assert.equal(result.automaticLive,false);
  assert.deepEqual(result.results.map(item=>item.channel),['free','premium']);
  assert.deepEqual(calls.map(call=>call.body.chat_id),['free','premium']);
});

test('sends an approved prematch pick to the same Free and Premium destinations',async()=>{
  const LIVE_KV=kv(),calls=[];
  const result=await publishApprovedPickToPublicTelegram(env(LIVE_KV),record,prematchPublication,'',{fetchImpl:async(url,options)=>{calls.push({url:String(url),body:JSON.parse(options.body)});return response(calls.length);}});
  assert.equal(result.ok,true);
  assert.equal(result.pickType,'prematch');
  assert.deepEqual(result.results.map(item=>item.channel),['free','premium']);
  assert.deepEqual(calls.map(call=>call.body.chat_id),['free','premium']);
});

test('deduplicates every public channel on repeated delivery',async()=>{
  const LIVE_KV=kv();let calls=0;
  const options={fetchImpl:async()=>{calls+=1;return response(calls);}};
  const first=await publishApprovedPickToPublicTelegram(env(LIVE_KV),record,prematchPublication,'',options);
  const second=await publishApprovedPickToPublicTelegram(env(LIVE_KV),record,prematchPublication,'',options);
  assert.equal(first.ok,true);
  assert.equal(second.ok,true);
  assert.equal(calls,2);
  assert.equal(second.results.every(item=>item.duplicate===true),true);
  assert.equal(second.externalEffectsExecuted,false);
  assert.equal([...LIVE_KV.values.keys()].filter(key=>key.startsWith('betpro:telegram:approved-published:')).length,2);
});

test('blocks any pending, rejected or incomplete approval before network use',async()=>{
  const LIVE_KV=kv(),scenarios=[
    {...record,state:'SHADOW_PENDING_HUMAN_REVIEW'},
    {...record,humanReviewApproved:false},
    {...record,humanReviewDecision:{decision:'REJECT'}},
    {...record,state:'SHADOW_APPROVED',humanReviewDecision:null}
  ];
  for(const candidate of scenarios){
    const result=await publishApprovedPickToPublicTelegram(env(LIVE_KV),candidate,livePublication,'',{fetchImpl:async()=>{throw new Error('network must not be used');}});
    assert.equal(result.ok,false);
    assert.equal(result.blocked,true);
    assert.equal(result.blockers.includes('IMMUTABLE_HUMAN_APPROVAL_REQUIRED'),true);
    assert.equal(result.externalEffectsExecuted,false);
  }
});

test('fails closed for missing verification, committee approval or public destination',async()=>{
  const LIVE_KV=kv(),scenarios=[
    [env(LIVE_KV),record,{...livePublication,bet365Verified:false}],
    [env(LIVE_KV),record,{...livePublication,committeeApproved:false}],
    [{LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free'},record,livePublication]
  ];
  for(const args of scenarios){
    const result=await publishApprovedPickToPublicTelegram(...args,'',{fetchImpl:async()=>{throw new Error('network must not be used');}});
    assert.equal(result.ok,false);
    assert.equal(result.blocked,true);
    assert.equal(result.attempted,false);
  }
});
