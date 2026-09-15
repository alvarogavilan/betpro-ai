import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApprovedTelegramMessage,normalizeTelegramDestinations,publishApprovedPickToPublicTelegram,publishApprovedLiveToPublicTelegram } from '../../src/operations/live-telegram-fanout.js';

function kv(){const values=new Map();return{values,async get(key){return values.get(key)??null;},async put(key,value){values.set(key,value);}};}
const livePublication={live:true,status:'LIVE',homeTeam:'Betis',awayTeam:'Sevilla',competition:'Test League',minute:63,score:'1-1',market:'corners_live',selection:'over',line:8.5,odds:1.9,entryCondition:'La presión continúa',invalidationCondition:'Expulsión o cambio de ritmo',sportsThesis:'La producción ofensiva y territorial sostiene una oportunidad de córners mientras se mantenga el ritmo actual.',bet365Verified:true,committeeApproved:true};
const prematchPublication={...livePublication,live:false,status:'PREMATCH',minute:null,score:'',market:'double_chance',selection:'home_or_draw',line:'',kickoff:'2026-07-21T18:00:00Z'};
const record={recordId:'approved-record',state:'SHADOW_APPROVED',humanReviewApproved:true,humanReviewDecision:{decision:'APPROVE',reviewer:'Alvaro'},odds:1.9};
const env=LIVE_KV=>({LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'});
function response(messageId){return{ok:true,status:200,json:async()=>({ok:true,result:{message_id:messageId}})};}

function sender(calls){return async(url,options)=>{calls.push({url:String(url),body:JSON.parse(options.body)});return response(calls.length);};}

test('normalizes CEO destination aliases',()=>{
  assert.deepEqual(normalizeTelegramDestinations('gratis'),['free']);
  assert.deepEqual(normalizeTelegramDestinations('privado'),['premium']);
  assert.deepEqual(normalizeTelegramDestinations('ambos'),['free','premium']);
});

test('builds responsible approved messages for LIVE and prematch',()=>{
  const liveMessage=buildApprovedTelegramMessage(record,livePublication);
  const prematchMessage=buildApprovedTelegramMessage(record,prematchPublication);
  // 2026-09-15 (real CEO report: "en Telegram veo distintos tipos de publicaciones de picks...
  // quiero sean lo más profesional posible"): both headers now match the exact wording the
  // automatic-publication paths use for the same kind of pick (qualified-prematch-auto-publication.js's
  // "PICK PREMATCH", live-direct-publication-policy.js's "PICK LIVE") -- a subscriber must never see
  // two different names for the same kind of pick depending on who/what approved it.
  assert.match(liveMessage,/PICK LIVE</);
  assert.match(prematchMessage,/PICK PREMATCH</);
  for(const message of [liveMessage,prematchMessage]){
    assert.match(message,/Cuota Bet365/);
    assert.match(message,/Aprobación humana registrada/);
    assert.match(message,/Juego responsable/);
  }
});

test('translates the raw internal market/selection code instead of leaking it verbatim',()=>{
  // 2026-09-15 (real CEO report): these two builders used to show `publication.market` and
  // `publication.selection` completely untranslated -- a public subscriber would see the raw
  // internal code "corners_live"/"over" instead of a real Spanish label.
  const liveMessage=buildApprovedTelegramMessage(record,livePublication);
  assert.doesNotMatch(liveMessage,/corners_live/);
  assert.match(liveMessage,/Córners/);
  assert.match(liveMessage,/Más de 8\.5/);
  assert.match(liveMessage,/⚽/);
  const prematchMessage=buildApprovedTelegramMessage(record,prematchPublication);
  assert.doesNotMatch(prematchMessage,/double_chance|home_or_draw/);
  assert.match(prematchMessage,/Doble oportunidad/);
  assert.match(prematchMessage,/Local o empate/);
  assert.match(prematchMessage,/hora España/);
});

test('sends an approved LIVE pick to Premium and to Free while daily capacity remains',async()=>{
  const LIVE_KV=kv(),calls=[];
  const result=await publishApprovedLiveToPublicTelegram(env(LIVE_KV),record,livePublication,'',{fetchImpl:sender(calls),at:'2026-07-20T18:00:00Z'});
  assert.equal(result.ok,true);
  assert.equal(result.pickType,'live');
  assert.equal(result.dailyFreeLiveLimit,2);
  assert.deepEqual(result.results.map(item=>item.channel),['free','premium']);
  assert.deepEqual(calls.map(call=>call.body.chat_id),['free','premium']);
});

test('caps the Free channel at two LIVE picks per Madrid day while Premium continues',async()=>{
  const LIVE_KV=kv(),calls=[],options={fetchImpl:sender(calls),at:'2026-07-20T18:00:00Z'};
  for(let index=1;index<=2;index+=1){
    const candidate={...record,recordId:`live-${index}`};
    const result=await publishApprovedPickToPublicTelegram(env(LIVE_KV),candidate,livePublication,'',options);
    assert.equal(result.results.find(item=>item.channel==='free').skipped,undefined);
  }
  const third=await publishApprovedPickToPublicTelegram(env(LIVE_KV),{...record,recordId:'live-3'},livePublication,'',options);
  const free=third.results.find(item=>item.channel==='free'),premium=third.results.find(item=>item.channel==='premium');
  assert.equal(third.ok,true);
  assert.equal(free.skipped,true);
  assert.equal(free.reason,'DAILY_FREE_LIVE_LIMIT_REACHED');
  assert.equal(free.count,2);
  assert.equal(premium.ok,true);
  assert.deepEqual(calls.map(call=>call.body.chat_id),['free','premium','free','premium','premium']);
});

test('sends prematch picks only to the destination chosen by the CEO',async()=>{
  for(const [choice,expected] of [['gratis',['free']],['privado',['premium']],['ambos',['free','premium']]]){
    const LIVE_KV=kv(),calls=[];
    const result=await publishApprovedPickToPublicTelegram(env(LIVE_KV),record,prematchPublication,'',{destinations:choice,fetchImpl:sender(calls)});
    assert.equal(result.ok,true);
    assert.deepEqual(result.results.map(item=>item.channel),expected);
    assert.deepEqual(calls.map(call=>call.body.chat_id),expected);
  }
});

test('deduplicates every selected public channel on repeated delivery',async()=>{
  const LIVE_KV=kv();let calls=0;
  const options={destinations:'ambos',fetchImpl:async()=>{calls+=1;return response(calls);}};
  const first=await publishApprovedPickToPublicTelegram(env(LIVE_KV),record,prematchPublication,'',options);
  const second=await publishApprovedPickToPublicTelegram(env(LIVE_KV),record,prematchPublication,'',options);
  assert.equal(first.ok,true);
  assert.equal(second.ok,true);
  assert.equal(calls,2);
  assert.equal(second.results.every(item=>item.duplicate===true),true);
  assert.equal(second.externalEffectsExecuted,false);
});

test('blocks pending or incomplete approval before network use',async()=>{
  const LIVE_KV=kv(),scenarios=[
    {...record,state:'SHADOW_PENDING_HUMAN_REVIEW'},
    {...record,humanReviewApproved:false},
    {...record,humanReviewDecision:{decision:'REJECT'}},
    {...record,state:'SHADOW_APPROVED',humanReviewDecision:null}
  ];
  for(const candidate of scenarios){
    const result=await publishApprovedPickToPublicTelegram(env(LIVE_KV),candidate,livePublication,'',{fetchImpl:async()=>{throw new Error('network must not be used');}});
    assert.equal(result.ok,false);
    assert.equal(result.blockers.includes('IMMUTABLE_HUMAN_APPROVAL_REQUIRED'),true);
  }
});

test('requires only the public destination selected by the CEO',async()=>{
  const LIVE_KV=kv(),freeOnly={LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free'};
  const calls=[];
  const result=await publishApprovedPickToPublicTelegram(freeOnly,record,prematchPublication,'',{destinations:'free',fetchImpl:sender(calls)});
  assert.equal(result.ok,true);
  assert.deepEqual(calls.map(call=>call.body.chat_id),['free']);
});