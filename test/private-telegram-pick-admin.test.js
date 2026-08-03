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
  publication:{homeTeam:'Londrina',awayTeam:'Botafogo',competition:'Brazil Serie B',market:'match_winner',selection:'home',odds:3,bookmaker:'Bet365',bestAvailableOdds:3.25,bestAvailableBookmaker:'Matchbook',confidence:78,riskLevel:'MEDIUM',sportsThesis:'Londrina presenta un contexto competitivo más favorable y una cuota que supera la probabilidad estimada tras ponderar forma reciente, localía y comportamiento del mercado.',verdict:'APPROVED',bet365Verified:true,committeeApproved:true,committee:{approved:true,summary:'Aprobación unánime sin veto.',votes:[{department:'sporting',approved:true,reason:'El contexto deportivo respalda la selección.'},{department:'market',approved:true,reason:'La cuota conserva valor esperado positivo.'},{department:'devils_advocate',approved:true,reason:'Los riesgos no invalidan la tesis.'}],vetoes:[]},evidence:{historical:{sampleSize:20,recentSample:{homeMatches:5,awayMatches:5},headToHead:{matches:4,homeTeamWins:2,draws:1,awayTeamWins:1}},sporting:{homeAdvantage:true,recentForm:'favorable'},market:{bookmakers:17}},strengths:['valor','localía'],risks:['La varianza del resultado final sigue siendo relevante.'],dataSources:['API-Football','Odds-API.io']},telegram:{sent:false}
};
function request(path,body,method='POST'){ return new Request(`https://example.test${path}`,{method,headers:{'x-admin-token':'secret','content-type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body)}); }

test('requires explicit human approval',async()=>{
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:false}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:kvWith(baseRecord)});
  assert.equal(response.status,409); assert.ok((await response.json()).blockers.includes('EXPLICIT_HUMAN_APPROVAL_REQUIRED'));
});

test('previews a professional Spanish review request without provider or internal labels',async()=>{
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),{BETPRO_ADMIN_TOKEN:'secret',BETPRO_ALERT_BOT_TOKEN:'token',BETPRO_ALERT_CHAT_ID:'private-chat',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium-chat',LIVE_KV:kvWith(baseRecord)});
  assert.equal(response.status,200); const payload=await response.json();
  assert.match(payload.telegramHtml,/REVISIÓN PROFESIONAL NECESARIA/); assert.match(payload.telegramHtml,/Resultado final \(1X2\)/); assert.match(payload.telegramHtml,/TESIS PROFESIONAL/); assert.match(payload.telegramHtml,/EVIDENCIA HISTÓRICA/); assert.match(payload.telegramHtml,/CONTEXTO VERIFICADO/); assert.match(payload.telegramHtml,/COMITÉ/);
  assert.match(payload.telegramHtml,/Análisis deportivo/); assert.match(payload.telegramHtml,/Revisión crítica/); assert.doesNotMatch(payload.telegramHtml,/API-Football|Odds-API|match_winner|devils_advocate/); assert.equal(payload.telegramReadiness.ready,true);
  assert.equal(payload.telegramReadiness.tokenSource,'BETPRO_ALERT_BOT_TOKEN'); assert.equal(payload.telegramReadiness.chatIdSource,'BETPRO_ALERT_CHAT_ID'); assert.equal(payload.safety.externalEffectsExecuted,false);
});

test('blocks high odds when reinforced historical sporting and market evidence is incomplete',async()=>{
  const highOdds={...baseRecord,odds:4,publication:{...baseRecord.publication,odds:4,evidence:{sporting:{homeAdvantage:true},market:{bookmakers:8}}}};
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:highOdds.recordId}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:kvWith(highOdds)});
  assert.equal(response.status,409); assert.ok((await response.json()).blockers.includes('HIGH_ODDS_REINFORCED_EVIDENCE_REQUIRED'));
});

test('rejects pending pick with mandatory reason and audit trail',async()=>{
  const LIVE_KV=kvWith(baseRecord); const missing=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV}); assert.equal(missing.status,400);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{recordId:baseRecord.recordId,reason:'Cuota ya deteriorada'}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV}); assert.equal(response.status,200);
  const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${baseRecord.recordId}`)); assert.equal(stored.state,'HUMAN_REJECTED'); assert.equal(stored.auditTrail.at(-1).event,'HUMAN_REJECTED'); assert.equal(stored.odds,3);
});

test('sends professional approved verdict once and persists audit state',async()=>{
  const LIVE_KV=kvWith(baseRecord),originalFetch=globalThis.fetch; const sends=[];
  globalThis.fetch=async(url,init)=>{ const body=JSON.parse(init.body); sends.push(body); assert.match(String(url),/botbot-token/); assert.ok(['private-chat','premium-chat'].includes(body.chat_id)); assert.match(body.text,/PICK APROBADO/); assert.match(body.text,/Resultado final \(1X2\)/); assert.match(body.text,/EVIDENCIA DE MERCADO/); assert.match(body.text,/Cuota verificada en Bet365/); assert.doesNotMatch(body.text,/API-Football|Odds-API|match_winner|devils_advocate/); const messageId=body.chat_id==='private-chat'?77:78; return new Response(JSON.stringify({ok:true,result:{message_id:messageId,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}}); };
  try{
    const env={BETPRO_ADMIN_TOKEN:'secret',BETPRO_ALERT_BOT_TOKEN:'bot-token',BETPRO_ALERT_CHAT_ID:'private-chat',BETPRO_TELEGRAM_PREMIUM_CHAT_ID:'premium-chat',LIVE_KV};
    const body={approved:true,recordId:baseRecord.recordId,destination:'premium'};
    const first=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',body),env); assert.equal(first.status,200); const firstPayload=await first.json(); assert.equal(firstPayload.telegram.messageId,77);
    const second=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',body),env); assert.equal((await second.json()).idempotent,true); assert.equal(sends.length,2); assert.deepEqual(sends.map(item=>item.chat_id),['private-chat','premium-chat']);
  } finally { globalThis.fetch=originalFetch; }
});

test('settles only approved pick, computes CLV, and preserves original observation',async()=>{
  const blocked=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/settle',{outcome:'WON',closingOdds:2.5}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:kvWith(baseRecord)}); assert.equal(blocked.status,409);
  const approved={...baseRecord,state:'HUMAN_APPROVED_TELEGRAM_SENT',humanReviewApproved:true,externalEffectsExecuted:true,telegram:{sent:true,messageId:77,chatId:'private-chat'}}; const LIVE_KV=kvWith(approved);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/settle',{recordId:approved.recordId,outcome:'WON',closingOdds:2.5}),{BETPRO_ADMIN_TOKEN:'secret',LIVE_KV}); assert.equal(response.status,200);
  const payload=await response.json(); assert.equal(payload.settlement.clv,0.2); const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${approved.recordId}`)); assert.equal(stored.observedAt,baseRecord.observedAt); assert.equal(stored.outcome,'WON');
});
