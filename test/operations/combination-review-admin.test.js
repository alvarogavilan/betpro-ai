import assert from 'node:assert/strict';
import test from 'node:test';
import { handleCombinationReviewAdmin } from '../../src/operations/combination-review-admin.js';

class MemoryKV{constructor(entries=[]){this.values=new Map(entries);}async get(key){return this.values.get(key)??null;}async put(key,value){this.values.set(key,value);}}
function combination(){return {combinationId:'combo-1',type:'COMBINATION',state:'COMBINATION_PENDING_HUMAN_REVIEW',createdAt:'2026-07-20T11:00:00Z',legs:[{recordId:'pick-1',homeTeam:'A',awayTeam:'B',market:'match_winner',selection:'home',odds:1.8,sportsThesis:'Tesis deportiva válida uno.'},{recordId:'pick-2',homeTeam:'C',awayTeam:'D',market:'totals',selection:'over_2_5',odds:1.9,sportsThesis:'Tesis deportiva válida dos.'}],legCount:2,combinedOdds:3.42,theoreticalCombinedOdds:3.42,combinedOddsSource:'MATHEMATICAL_PRODUCT_OF_INDIVIDUAL_BET365_LEGS',legsBet365Verified:true,bet365Verified:false,combinedBet365PriceVerified:false,committeeApproved:true,humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,auditTrail:[]};}
function setup(){const item=combination(),key='betpro:shadow:combinations:combo-1';return {item,key,LIVE_KV:new MemoryKV([[key,JSON.stringify(item)],['betpro:shadow:combinations:latest',JSON.stringify({key,combinationId:'combo-1',createdAt:item.createdAt,state:item.state})]])};}
function request(action,extra={}){return new Request('https://example.test/api/admin/picks/combinations/review',{method:'POST',headers:{'content-type':'application/json','x-admin-token':'secret'},body:JSON.stringify({action,...extra})});}
function telegram(calls,messageId=1){return async(_url,options={})=>{const payload=options.body?JSON.parse(options.body):{};calls.push(payload);return {ok:true,status:200,json:async()=>({ok:true,result:{message_id:messageId,chat:{id:payload.chat_id}}})};};}

test('requests private review with honest theoretical price and destination controls',async()=>{
  const {LIVE_KV}=setup(),calls=[];
  const response=await handleCombinationReviewAdmin(request('request'),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_ALERT_CHAT_ID:'private'},{fetchImpl:telegram(calls,10)});
  assert.equal(response.status,200);
  const body=await response.json(),send=calls.find(call=>call.reply_markup);
  assert.equal(body.combination.state,'COMBINATION_PENDING_HUMAN_REVIEW');
  assert.equal(body.combination.review.requested,true);
  assert.equal(body.combination.humanReviewApproved,false);
  assert.match(send.text,/Cuota teórica/);
  assert.match(send.text,/Precio final no verificado/);
  assert.match(send.text,/patas individuales verificadas en Bet365/);
  assert.deepEqual(send.reply_markup.inline_keyboard.flat().map(button=>button.text),['📣 Verificada → Gratis','⭐ Verificada → Premium','✅ Verificada → ambos','❌ Rechazar']);
});

test('applies immutable human approval and records combined-price confirmation',async()=>{
  const {LIVE_KV}=setup();
  const response=await handleCombinationReviewAdmin(request('approve',{reviewer:'Alvaro',reason:'Precio Bet365 comprobado',destination:'premium'}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV});
  const body=await response.json();
  assert.equal(body.ok,true);
  assert.equal(body.combination.state,'COMBINATION_APPROVED');
  assert.deepEqual(body.combination.humanReviewDecision.destinations,['premium']);
  assert.equal(body.combination.humanReviewDecision.combinedPriceConfirmedByHuman,true);
  assert.equal(body.combination.externalEffectsExecuted,false);
  assert.ok(await LIVE_KV.get('betpro:shadow:combination-decisions:combo-1'));
});

test('rejects without publication',async()=>{
  const {LIVE_KV}=setup();
  const response=await handleCombinationReviewAdmin(request('reject',{reviewer:'Alvaro',reason:'Riesgo excesivo'}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV});
  const body=await response.json();
  assert.equal(body.combination.state,'COMBINATION_REJECTED');
  assert.equal(body.combination.humanReviewApproved,false);
  assert.equal(body.combination.externalEffectsExecuted,false);
});

function approvedCombination(destinations){return {...combination(),state:'COMBINATION_APPROVED',humanReviewRequired:false,humanReviewApproved:true,humanReviewDecision:{decision:'APPROVE',reviewer:'Alvaro',destinations,decidedAt:'2026-07-20T11:01:00Z',combinedPriceConfirmedByHuman:true}};}

test('delivers an approved price-confirmed combination only to Premium and deduplicates',async()=>{
  const {LIVE_KV,key}=setup();
  await LIVE_KV.put(key,JSON.stringify(approvedCombination(['premium'])));
  const calls=[],fetchImpl=telegram(calls),env={BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'};
  const first=await handleCombinationReviewAdmin(request('deliver'),env,{fetchImpl});
  const second=await handleCombinationReviewAdmin(request('deliver'),env,{fetchImpl});
  const a=await first.json(),b=await second.json();
  assert.equal(a.combination.state,'COMBINATION_APPROVED_TELEGRAM_SENT');
  assert.deepEqual(a.combination.delivery.destinations,['premium']);
  assert.deepEqual(calls.map(call=>call.chat_id),['premium']);
  assert.match(calls[0].text,/Cuota teórica/);
  assert.equal(b.idempotent,true);
});

test('delivers to both destinations when both were chosen',async()=>{
  const {LIVE_KV,key}=setup();
  await LIVE_KV.put(key,JSON.stringify(approvedCombination(['free','premium'])));
  const calls=[],env={BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'};
  const response=await handleCombinationReviewAdmin(request('deliver'),env,{fetchImpl:telegram(calls)});
  assert.equal((await response.json()).ok,true);
  assert.deepEqual(calls.map(call=>call.chat_id),['free','premium']);
});

test('blocks delivery without immutable human price confirmation',async()=>{
  const {LIVE_KV,key}=setup();
  const approved={...approvedCombination(['premium']),humanReviewDecision:{decision:'APPROVE',destinations:['premium'],combinedPriceConfirmedByHuman:false}};
  await LIVE_KV.put(key,JSON.stringify(approved));
  const response=await handleCombinationReviewAdmin(request('deliver'),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'},{fetchImpl:async()=>{throw new Error('network must not be used');}});
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,'IMMUTABLE_HUMAN_APPROVAL_REQUIRED');
});

test('requires only the destination stored in the approval',async()=>{
  const {LIVE_KV,key}=setup();
  await LIVE_KV.put(key,JSON.stringify(approvedCombination(['free'])));
  const calls=[],response=await handleCombinationReviewAdmin(request('deliver'),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free'},{fetchImpl:telegram(calls)});
  assert.equal(response.status,200);
  assert.deepEqual(calls.map(call=>call.chat_id),['free']);
});
