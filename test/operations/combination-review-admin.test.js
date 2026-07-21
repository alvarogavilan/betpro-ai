import assert from 'node:assert/strict';
import test from 'node:test';
import { handleCombinationReviewAdmin, messageFor } from '../../src/operations/combination-review-admin.js';

class MemoryKV{constructor(entries=[]){this.values=new Map(entries);}async get(key){return this.values.get(key)??null;}async put(key,value){this.values.set(key,value);}}
function combination(){return {combinationId:'combo-1',type:'COMBINATION',state:'COMBINATION_PENDING_HUMAN_REVIEW',createdAt:'2026-07-20T11:00:00Z',legs:[{recordId:'pick-1',homeTeam:'A',awayTeam:'B',market:'match_winner',selection:'home',odds:1.8,sportsThesis:'Tesis deportiva válida uno.'},{recordId:'pick-2',homeTeam:'C',awayTeam:'D',market:'totals',selection:'over_2_5',odds:1.9,sportsThesis:'Tesis deportiva válida dos.'}],legCount:2,combinedOdds:3.42,combinedOddsEstimate:3.42,combinedOddsSource:'PRODUCT_OF_INDIVIDUALLY_VERIFIED_LEG_ODDS',combinedBet365QuoteVerified:false,legsBet365Verified:true,committeeApproved:true,humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,auditTrail:[]};}
function setup(){const item=combination(),key='betpro:shadow:combinations:combo-1';return {item,key,LIVE_KV:new MemoryKV([[key,JSON.stringify(item)],['betpro:shadow:combinations:latest',JSON.stringify({key,combinationId:'combo-1',createdAt:item.createdAt,state:item.state})]])};}
function request(action,extra={}){return new Request('https://example.test/api/admin/picks/combinations/review',{method:'POST',headers:{'content-type':'application/json','x-admin-token':'secret'},body:JSON.stringify({action,...extra})});}
function telegram(calls,messageId=1){return async(_url,options={})=>{const payload=options.body?JSON.parse(options.body):{};calls.push(payload);return {ok:true,status:200,json:async()=>({ok:true,result:{message_id:messageId,chat:{id:payload.chat_id}}})};};}

test('combination report never presents the calculated product as a verified Bet365 combination quote',()=>{const message=messageFor(combination(),'🔔 <b>BETPRO AI — COMBINADA PARA REVISIÓN</b>');assert.match(message,/Cuota teórica calculada/);assert.match(message,/Producto de cuotas individuales verificadas/);assert.match(message,/cuota final de la combinada debe comprobarse en Bet365/);assert.doesNotMatch(message,/Cuota combinada Bet365/);assert.match(message,/patas verificadas individualmente en Bet365/);});

test('requests private review with destination controls without approving',async()=>{
  const {LIVE_KV}=setup(),calls=[];
  const response=await handleCombinationReviewAdmin(request('request'),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_ALERT_CHAT_ID:'private'},{fetchImpl:telegram(calls,10)});
  assert.equal(response.status,200);
  const body=await response.json(),send=calls.find(call=>call.reply_markup);
  assert.equal(body.combination.state,'COMBINATION_PENDING_HUMAN_REVIEW');
  assert.equal(body.combination.review.requested,true);
  assert.equal(body.combination.humanReviewApproved,false);
  assert.match(send.text,/Cuota teórica calculada/);
  assert.deepEqual(send.reply_markup.inline_keyboard.flat().map(button=>button.text),['📣 Enviar a Gratis','⭐ Enviar a Premium','✅ Enviar a ambos','❌ Rechazar']);
});

test('applies immutable human approval with chosen destination and zero external effects',async()=>{
  const {LIVE_KV}=setup();
  const response=await handleCombinationReviewAdmin(request('approve',{reviewer:'Alvaro',reason:'Revisada',destination:'premium'}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV});
  const body=await response.json();
  assert.equal(body.ok,true);
  assert.equal(body.combination.state,'COMBINATION_APPROVED');
  assert.deepEqual(body.combination.humanReviewDecision.destinations,['premium']);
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

test('delivers an approved combination only to Premium when chosen and deduplicates',async()=>{
  const {LIVE_KV,key}=setup();
  const approved={...combination(),state:'COMBINATION_APPROVED',humanReviewRequired:false,humanReviewApproved:true,humanReviewDecision:{decision:'APPROVE',reviewer:'Alvaro',destinations:['premium'],decidedAt:'2026-07-20T11:01:00Z'}};
  await LIVE_KV.put(key,JSON.stringify(approved));
  const calls=[],fetchImpl=telegram(calls),env={BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'};
  const first=await handleCombinationReviewAdmin(request('deliver'),env,{fetchImpl});
  const second=await handleCombinationReviewAdmin(request('deliver'),env,{fetchImpl});
  const a=await first.json(),b=await second.json();
  assert.equal(a.combination.state,'COMBINATION_APPROVED_TELEGRAM_SENT');
  assert.deepEqual(a.combination.delivery.destinations,['premium']);
  assert.deepEqual(a.combination.delivery.results.map(item=>item.channel),['premium']);
  assert.deepEqual(calls.map(call=>call.chat_id),['premium']);
  assert.equal(b.idempotent,true);
});

test('delivers to both destinations when both were chosen',async()=>{
  const {LIVE_KV,key}=setup();
  const approved={...combination(),state:'COMBINATION_APPROVED',humanReviewRequired:false,humanReviewApproved:true,humanReviewDecision:{decision:'APPROVE',destinations:['free','premium']}};
  await LIVE_KV.put(key,JSON.stringify(approved));
  const calls=[],env={BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'};
  const response=await handleCombinationReviewAdmin(request('deliver'),env,{fetchImpl:telegram(calls)});
  const body=await response.json();
  assert.equal(body.ok,true);
  assert.deepEqual(calls.map(call=>call.chat_id),['free','premium']);
});

test('blocks delivery without immutable human approval',async()=>{
  const {LIVE_KV}=setup();
  const response=await handleCombinationReviewAdmin(request('deliver'),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium'},{fetchImpl:async()=>{throw new Error('network must not be used');}});
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,'IMMUTABLE_HUMAN_APPROVAL_REQUIRED');
});

test('requires only the destination stored in the approval',async()=>{
  const {LIVE_KV,key}=setup();
  const approved={...combination(),state:'COMBINATION_APPROVED',humanReviewRequired:false,humanReviewApproved:true,humanReviewDecision:{decision:'APPROVE',destinations:['free']}};
  await LIVE_KV.put(key,JSON.stringify(approved));
  const calls=[],response=await handleCombinationReviewAdmin(request('deliver'),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV,TELEGRAM_BOT_TOKEN:'token',BETPRO_TELEGRAM_FREE_CHAT_ID:'free'},{fetchImpl:telegram(calls)});
  assert.equal(response.status,200);
  assert.deepEqual(calls.map(call=>call.chat_id),['free']);
});
