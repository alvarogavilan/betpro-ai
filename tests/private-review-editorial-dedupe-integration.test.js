import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPendingReviewMessage,sendPendingReviewTelegram} from '../src/operations/private-telegram-pick-admin.js';

function kv(){const store=new Map();return{store,async get(k){return store.get(k)??null;},async put(k,v){store.set(k,v);},async delete(k){store.delete(k);}};}
const record={recordId:'record-a',fixtureId:'fixture-77',market:'match_winner',selection:'away',odds:2.25,state:'SHADOW_PENDING_HUMAN_REVIEW',humanReviewRequired:true,publication:{homeTeam:'Incheon United',awayTeam:'Jeonbuk Hyundai Motors',competition:'K League',kickoff:'2026-07-18T12:00:00Z',market:'match_winner',selection:'away',odds:2.25,bookmaker:'Bet365',confidence:64,riskLevel:'MEDIO',sportsThesis:'Jeonbuk llega con una estructura competitiva más estable, mayor capacidad para sostener posesiones útiles y una cuota que compensa la incertidumbre propia de jugar como visitante.',evidence:{historical:{recentSample:{homeMatches:5,awayMatches:5},headToHead:{matches:0}},sporting:{recentForm:'más estable'},market:{bookmakers:8,impliedProbability:1/2.25,modelProbability:0.52,edge:0.075}},risks:['La ausencia de una muestra directa suficiente eleva la incertidumbre.'],discardedMarkets:[],committeeApproved:true,bet365Verified:true,committee:{votes:[{department:'historical',approved:true,reason:'Historical sample available.'},{department:'sporting',approved:true,reason:'Selection-specific análisis deportivo thesis by non-empty form evidence.'},{department:'market',approved:true,reason:'Selection-specific market context and Bet365 price evidence.'}],vetoes:[]}}};
const TEST_ENV_VALUES={BETPRO_ALERT_BOT_TOKEN:'TEST_ONLY_BOT_VALUE',BETPRO_ALERT_CHAT_ID:'TEST_ONLY_CHAT_VALUE',BETPRO_ADMIN_TOKEN:'TEST_ONLY_ADMIN_VALUE',BETPRO_PUBLIC_BASE_URL:'https://example.test'};

test('private review uses professional Spanish without duplicated filler or English fragments',()=>{
 const message=buildPendingReviewMessage(record,record.publication);
 for(const section of ['LECTURA DIFERENCIAL','TESIS PROFESIONAL','DÓNDE ESTÁ EL VALOR','RIESGO SIN MAQUILLAJE','CONCLUSIÓN BETPRO AI'])assert.match(message,new RegExp(section));
 assert.doesNotMatch(message,/Selection-specific|Historical sample available|supported|available/i);
 assert.match(message,/No se afirma que otros mercados fueran comparados/);
 assert.notEqual(message.indexOf('EVIDENCIA DEPORTIVA Y ESTADÍSTICA'),message.indexOf('EVIDENCIA HISTÓRICA'));
 assert.doesNotMatch(message,/Nivel de riesgo:\s*No determinado/i);
});

test('real private review delivery remains emergency-disabled with zero external effects',async()=>{
 const LIVE_KV=kv(),originalFetch=globalThis.fetch;let attempts=0;
 globalThis.fetch=async()=>{attempts+=1;throw new Error('network must remain unused');};
 try{
  const env={LIVE_KV,...TEST_ENV_VALUES};
  const result=await sendPendingReviewTelegram(env,record,'betpro:shadow:picks:a');
  assert.equal(result.ok,false);
  assert.equal(result.error,'REVIEW_NOTIFICATIONS_EMERGENCY_DISABLED');
  assert.deepEqual(result.blockers,['EMERGENCY_REVIEW_NOTIFICATIONS_DISABLED']);
  assert.equal(attempts,0);
  assert.equal(LIVE_KV.store.size,0);
 }finally{globalThis.fetch=originalFetch;}
});

test('repeated private review requests stay blocked without reserving or retrying externally',async()=>{
 const LIVE_KV=kv(),originalFetch=globalThis.fetch;let attempts=0;
 globalThis.fetch=async()=>{attempts+=1;throw new Error('network must remain unused');};
 try{
  const env={LIVE_KV,...TEST_ENV_VALUES};
  const first=await sendPendingReviewTelegram(env,record,'key-a');
  const retry=await sendPendingReviewTelegram(env,record,'key-a');
  assert.equal(first.ok,false);
  assert.equal(first.error,'REVIEW_NOTIFICATIONS_EMERGENCY_DISABLED');
  assert.equal(retry.ok,false);
  assert.equal(retry.error,'REVIEW_NOTIFICATIONS_EMERGENCY_DISABLED');
  assert.equal(attempts,0);
  assert.equal(LIVE_KV.store.size,0);
 }finally{globalThis.fetch=originalFetch;}
});
