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

test('previews a complete private verdict using existing alert secrets',async()=>{
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),{BETPRO_ADMIN_TOKEN:'secret',BETPRO_ALERT_BOT_TOKEN:'token',BETPRO_ALERT_CHAT_ID:'private-chat',LIVE_KV:kvWith(baseRecord)});
  assert.equal(response.status,200); const payload=await response.json();
  assert.match(payload.telegramHtml,/VEREDICTO PROFESIONAL APROBADO/); assert.match(payload.telegramHtml,/TESIS DEPORTIVA/); assert.match(payload.telegramHtml,/EVIDENCIA/);
  assert.equal(payload.telegramReadiness.tokenSource,'BETPRO_ALERT_BOT_TOKEN'); assert.equal(payload.telegramReadiness.chatIdSource,'BETPRO_ALERT_CHAT_ID');
});

test('prefers the proven alert token and chat pair when both sets exist',async()=>{
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),{BETPRO_ADMIN_TOKEN:'secret',TELEGRAM_BOT_TOKEN:'stale-token',TELEGRAM_CHAT_ID:'stale-chat',BETPRO_ALERT_BOT_TOKEN:'working-token',BETPRO_ALERT_CHAT_ID:'working-chat',LIVE_KV:kvWith(baseRecord)});
  const payload=await response.json(); assert.equal(payload.telegramReadiness.tokenSource,'BETPRO_ALERT_BOT_TOKEN'); assert.equal(payload.telegramReadiness.chatIdSource,'BETPRO_ALERT_CHAT_ID');
});

test('sends full verdict once through existing alert secrets and persists audit state',async()=>{
  const LIVE_KV=kvWith(baseRecord),originalFetch=globalThis.fetch; let sends=0;
  globalThis.fetch=async(url,init)=>{ sends+=1; assert.match(String(url),/botbot-token/); const body=JSON.parse(init.body); assert.equal(body.chat_id,'private-chat'); return new Response(JSON.stringify({ok:true,result:{message_id:77,chat:{id:'private-chat'}}}),{status:200,headers:{'content-type':'application/json'}}); };
  try{
    const env={BETPRO_ADMIN_TOKEN:'secret',BETPRO_ALERT_BOT_TOKEN:'bot-token',BETPRO_ALERT_CHAT_ID:'private-chat',LIVE_KV};
    const first=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env); assert.equal(first.status,200); const firstPayload=await first.json(); assert.equal(firstPayload.telegram.messageId,77);
    const second=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env); assert.equal((await second.json()).idempotent,true); assert.equal(sends,1);
  } finally { globalThis.fetch=originalFetch; }
});
