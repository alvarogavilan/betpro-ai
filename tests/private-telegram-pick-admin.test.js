import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePrivateTelegramPickAdmin } from '../src/operations/private-telegram-pick-admin.js';

function kvWith(record){
  const key=`betpro:shadow:picks:${record.recordId}`;
  const store=new Map([[key,JSON.stringify(record)],['betpro:shadow:picks:latest',JSON.stringify({key,recordId:record.recordId,createdAt:record.createdAt})]]);
  return {store,async get(k){return store.get(k)??null;},async put(k,v){store.set(k,String(v));}};
}
const baseRecord={
  recordId:'fixture-1:match_winner:home:2026-07-18t00:00:00-000z',state:'SHADOW_PENDING_HUMAN_REVIEW',fixtureId:'fixture-1',market:'match_winner',selection:'home',odds:3,
  createdAt:'2026-07-18T00:00:00.000Z',observedAt:'2026-07-17T23:44:45.272Z',humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,
  publication:{homeTeam:'Londrina',awayTeam:'Botafogo',competition:'Brazil Serie B',market:'match_winner',selection:'home',odds:3,bookmaker:'Bet365',bestAvailableOdds:3.25,bestAvailableBookmaker:'Matchbook',confidence:78,riskLevel:'MEDIUM',sportsThesis:'Londrina presenta mejor contexto competitivo y valor de mercado.',verdict:'APPROVED',bet365Verified:true,committeeApproved:true,committee:{approved:true,summary:'Aprobación unánime sin veto.',votes:['estadístico: sí','mercado: sí'],vetoes:[]},evidence:{historical:{recentForm:'superior'},sporting:{homeAdvantage:true},market:{bookmakers:17}},strengths:['valor','localía'],risks:['varianza'],dataSources:['API-Football','Odds-API.io']},telegram:{sent:false}
};
function request(path,body,method='POST'){ return new Request(`https://example.test${path}`,{method,headers:{'x-admin-token':'secret','content-type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body)}); }

test('requires explicit human approval',async()=>{
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:false}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:kvWith(baseRecord)});
  assert.equal(response.status,409); assert.ok((await response.json()).blockers.includes('EXPLICIT_HUMAN_APPROVAL_REQUIRED'));
});

test('previews a clean professional review request using existing alert secrets',async()=>{
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),{BETPRO_ADMIN_TOKEN:'secret',BETPRO_ALERT_BOT_TOKEN:'token',BETPRO_ALERT_CHAT_ID:'private-chat',LIVE_KV:kvWith(baseRecord)});
  assert.equal(response.status,200); const payload=await response.json();
  assert.match(payload.telegramHtml,/REVISIÓN PROFESIONAL NECESARIA/); assert.match(payload.telegramHtml,/PRONÓSTICO/); assert.match(payload.telegramHtml,/ANÁLISIS PROFESIONAL/);
  assert.match(payload.telegramHtml,/EVIDENCIA HISTÓRICA/); assert.match(payload.telegramHtml,/EVIDENCIA DEPORTIVA/); assert.match(payload.telegramHtml,/EVIDENCIA DE MERCADO/);
  assert.match(payload.telegramHtml,/17 operadores/); assert.match(payload.telegramHtml,/Cuota verificada en Bet365/); assert.doesNotMatch(payload.telegramHtml,/API-Football|Odds-API/); assert.doesNotMatch(payload.telegramHtml,/\{"department"/); assert.equal(payload.telegramReadiness.ready,true);
  assert.equal(payload.telegramReadiness.tokenSource,'BETPRO_ALERT_BOT_TOKEN'); assert.equal(payload.telegramReadiness.chatIdSource,'BETPRO_ALERT_CHAT_ID'); assert.equal(payload.safety.externalEffectsExecuted,false);
});

test('rejects pending pick with mandatory reason and audit trail',async()=>{
  const LIVE_KV=kvWith(baseRecord); const missing=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV}); assert.equal(missing.status,400);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{recordId:baseRecord.recordId,reason:'Cuota ya deteriorada'}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV}); assert.equal(response.status,200);
  const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${baseRecord.recordId}`)); assert.equal(stored.state,'HUMAN_REJECTED'); assert.equal(stored.auditTrail.at(-1).event,'HUMAN_REJECTED'); assert.equal(stored.odds,3);
});

test('sends clean approved professional verdict once and persists audit state',async()=>{
  const LIVE_KV=kvWith(baseRecord),originalFetch=globalThis.fetch; let sends=0;
  globalThis.fetch=async(url,init)=>{ sends+=1; assert.match(String(url),/botbot-token/); const body=JSON.parse(init.body); assert.equal(body.chat_id,'private-chat'); assert.match(body.text,/PICK APROBADO/); assert.match(body.text,/PRONÓSTICO/); assert.match(body.text,/ANÁLISIS PROFESIONAL/); assert.match(body.text,/EVIDENCIA HISTÓRICA/); assert.match(body.text,/EVIDENCIA DEPORTIVA/); assert.match(body.text,/EVIDENCIA DE MERCADO/); assert.match(body.text,/Cuota verificada en Bet365/); assert.doesNotMatch(body.text,/API-Football|Odds-API/); assert.doesNotMatch(body.text,/\{"department"/); return new Response(JSON.stringify({ok:true,result:{message_id:77,chat:{id:'private-chat'}}}),{status:200,headers:{'content-type':'application/json'}}); };
  try{
    const env={BETPRO_ADMIN_TOKEN:'secret',BETPRO_ALERT_BOT_TOKEN:'bot-token',BETPRO_ALERT_CHAT_ID:'private-chat',LIVE_KV};
    const first=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env); assert.equal(first.status,200); const firstPayload=await first.json(); assert.equal(firstPayload.telegram.messageId,77);
    const second=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env); assert.equal((await second.json()).idempotent,true); assert.equal(sends,1);
  } finally { globalThis.fetch=originalFetch; }
});

test('settles only approved pick, computes CLV, and preserves original observation',async()=>{
  const blocked=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/settle',{outcome:'WON',closingOdds:2.5}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:kvWith(baseRecord)}); assert.equal(blocked.status,409);
  const approved={...baseRecord,state:'HUMAN_APPROVED_TELEGRAM_SENT',humanReviewApproved:true,externalEffectsExecuted:true,telegram:{sent:true,messageId:77,chatId:'private-chat'}}; const LIVE_KV=kvWith(approved);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/settle',{recordId:approved.recordId,outcome:'WON',closingOdds:2.5}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV}); assert.equal(response.status,200);
  const payload=await response.json(); assert.equal(payload.settlement.clv,0.2); const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${approved.recordId}`)); assert.equal(stored.observedAt,baseRecord.observedAt); assert.equal(stored.outcome,'WON');
});