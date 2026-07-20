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

test('honours a human-selected public destination',async()=>{
  const LIVE_KV=kv(),calls=[];
  const result=await publishApprovedPickToPublicTelegram(env(LIVE_KV),record,prematchPublication,'',{destinations:['premium'],fetchImpl:async(_url,options)=>{calls.push(JSON.parse(options.body));return response(1);}});
  assert.equal(result.ok,true);
  assert.deepEqual(result.destinations,['premium']);
  assert.deepEqual(result.results.map(item=>item.channel),['premium']);
  assert.deepEqual(calls.map(call=>call.chat_id),['premium']);
});

test('limits LIVE publication to two daily picks in Gratis while Premium continues',async()=>{
  const LIVE_KV=kv(),calls=[],at='2026-07-20T18:30:00.000Z';
  const fetchImpl=async(_url,options)=>{calls.push(JSON.parse(options.body));return response(calls.length);};
  const first=await publishApprovedPickToPublicTelegram(env(LIVE_KV),{...record,recordId:'live-1'},livePublication,'',{fetchImpl,at});
  const second=await publishApprovedPickToPublicTelegram(env(LIVE_KV),{...record,recordId:'live-2'},livePublication,'',{fetchImpl,at});
  const third=await publishApprovedPickToPublicTelegram(env(LIVE_KV),{...record,recordId:'live-3'},livePublication,'',{fetchImpl,at});
  assert.equal(first.ok,true);assert.equal(second.ok,true);assert.equal(third.ok,true);
  assert.deepEqual(calls.map(call=>call.chat_id),['free','premium','free','premium','premium']);
  const skipped=third.results.find(item=>item.channel==='free');
  assert.equal(skipped.skipped,true);assert.equal(skipped.reason,'LIVE_FREE_DAILY_LIMIT_REACHED');assert.equal(skipped.limit,2);
  const counter=JSON.parse(await LIVE_KV.get('betpro:telegram:live-free-count:2026-07-20'));
  assert.equal(counter.count,2);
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

test('fails closed for missing verification, committee approval or requested public destination',async()=>{
  const LIVE_KV=kv(),scenarios=[
    [env(LIVE_KV),record,{...livePublication,bet365Verified:false},{}],
    [env(LIVE_KV),record,{...livePublication,committeeApproved:false},{}],
    [{LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free'},record,livePublication,{}],
    [{LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free'},record,prematchPublication,{destinations:['premium']}]
  ];
  for(const [scenarioEnv,scenarioRecord,publication,options] of scenarios){
    const result=await publishApprovedPickToPublicTelegram(scenarioEnv,scenarioRecord,publication,'',{...options,fetchImpl:async()=>{throw new Error('network must not be used');}});
    assert.equal(result.ok,false);
    assert.equal(result.blocked,true);
    assert.equal(result.attempted,false);
  }
});