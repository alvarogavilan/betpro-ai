import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePrivateTelegramPickAdmin } from '../src/operations/private-telegram-pick-admin.js';

const ADMIN_VALUE='TEST_ONLY_ADMIN_VALUE';
const BOT_VALUE='TEST_ONLY_BOT_VALUE';
const CHAT_VALUE='TEST_ONLY_CHAT_VALUE';
const FREE_VALUE='TEST_ONLY_FREE_VALUE';
const PREMIUM_VALUE='TEST_ONLY_PREMIUM_VALUE';
function kvWith(record){
  const key=`betpro:shadow:picks:${record.recordId}`;
  const store=new Map([[key,JSON.stringify(record)],['betpro:shadow:picks:latest',JSON.stringify({key,recordId:record.recordId,createdAt:record.createdAt})]]);
  return {store,async get(k){return store.get(k)??null;},async put(k,v){store.set(k,String(v));},async delete(k){store.delete(k);}};
}
const FRESH_OBSERVED_AT=new Date().toISOString();
const baseRecord={
  recordId:'fixture-1:match_winner:home:2026-07-18t00:00:00-000z',state:'SHADOW_PENDING_HUMAN_REVIEW',fixtureId:'fixture-1',market:'match_winner',selection:'home',odds:3,
  createdAt:'2026-07-18T00:00:00.000Z',observedAt:FRESH_OBSERVED_AT,humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,
  publication:{homeTeam:'Londrina',awayTeam:'Botafogo',competition:'Brazil Serie B',country:'Brasil',division:'Segunda división',round:'Jornada 17',date:'18/07/2026',kickoff:new Date(Date.now()+60*60*1000).toISOString(),stadium:'Estadio do Café',status:'Prepartido',bet365UpdatedAt:FRESH_OBSERVED_AT,market:'match_winner',selection:'home',odds:3,bookmaker:'Bet365',bestAvailableOdds:3.25,bestAvailableBookmaker:'Matchbook',confidence:78,riskLevel:'MEDIO',expectedValue:23.9,edge:0.08,sportsThesis:'Londrina presenta mejor contexto competitivo, una estructura defensiva más estable y una cuota que compensa el riesgo asumido frente a un rival irregular.',verdict:'APPROVED',bet365Verified:true,committeeApproved:true,committee:{approved:true,summary:'Aprobación unánime sin veto.',votes:['estadístico: sí','mercado: sí'],vetoes:[]},evidence:{historical:{recentForm:'superior',recentSample:{homeMatches:5,awayMatches:5}},sporting:{homeAdvantage:true},market:{bookmakers:17,impliedProbability:0.333,modelProbability:0.413,edge:0.08}},discardedMarkets:[{market:'totals',reason:'El valor esperado fue inferior al mercado seleccionado.'},{market:'btts',reason:'La evidencia ofensiva no alcanzó el mínimo exigido.'}],strengths:['valor','localía'],risks:['La cuota refleja una probabilidad de acierto moderada y una elevada varianza.'],newsItems:[{verified:true,summary:'No se registran bajas confirmadas de última hora que alteren el once previsto.'}],dataSources:['API-Football','Odds-API.io']},telegram:{sent:false}
};
function request(path,body,method='POST'){ return new Request(`https://example.test${path}`,{method,headers:{'x-admin-token':ADMIN_VALUE,'content-type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body)}); }
function fullEnv(LIVE_KV){return {BETPRO_ADMIN_TOKEN:ADMIN_VALUE,BETPRO_ALERT_BOT_TOKEN:BOT_VALUE,BETPRO_ALERT_CHAT_ID:CHAT_VALUE,BETPRO_TELEGRAM_FREE_CHAT_ID:FREE_VALUE,BETPRO_TELEGRAM_PREMIUM_CHAT_ID:PREMIUM_VALUE,LIVE_KV};}

test('requires explicit human approval',async()=>{
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:false}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,LIVE_KV:kvWith(baseRecord)});
  assert.equal(response.status,409); assert.ok((await response.json()).blockers.includes('EXPLICIT_HUMAN_APPROVAL_REQUIRED'));
});

test('blocks high odds when reinforced historical sporting and market evidence is incomplete',async()=>{
  const highOdds={...baseRecord,odds:4,publication:{...baseRecord.publication,odds:4,evidence:{sporting:{homeAdvantage:true},market:{bookmakers:8}}}};
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:highOdds.recordId}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,LIVE_KV:kvWith(highOdds)});
  assert.equal(response.status,409); assert.ok((await response.json()).blockers.includes('HIGH_ODDS_REINFORCED_EVIDENCE_REQUIRED'));
});

test('previews the current concise professional report and requires Telegram destinations',async()=>{
  const LIVE_KV=kvWith(baseRecord),response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),fullEnv(LIVE_KV));
  assert.equal(response.status,200); const payload=await response.json();
  for(const section of ['BETPRO AI · REVISIÓN FINAL','APUESTA EXACTA','QUÉ DICE BETPRO','LO QUE PUEDE SALIR MAL'])assert.match(payload.telegramHtml,new RegExp(section));
  assert.match(payload.telegramHtml,/Bet365 @3\.00/);
  assert.match(payload.telegramHtml,/Probabilidad estimada/);
  assert.doesNotMatch(payload.telegramHtml,/API-Football|Odds-API|Historical sample available|Selection-specific|\bsupported\b|\bavailable\b/);
  assert.equal(payload.telegramReadiness.ready,true);
  assert.equal(payload.telegramReadiness.freeChatId,true);assert.equal(payload.telegramReadiness.premiumChatId,true);assert.equal(payload.telegramReadiness.tokenSource,'BETPRO_ALERT_BOT_TOKEN'); assert.equal(payload.telegramReadiness.chatIdSource,'BETPRO_ALERT_CHAT_ID'); assert.equal(payload.safety.externalEffectsExecuted,false);
});

test('never lets literal internal home/away terms leak into the final message',async()=>{
  const withLeak={...baseRecord,publication:{...baseRecord.publication,risks:['home advantage may not be enough if away form keeps improving'],committee:{...baseRecord.publication.committee,votes:['home context: sí']}}};
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),fullEnv(kvWith(withLeak)));
  const payload=await response.json();
  assert.doesNotMatch(payload.telegramHtml,/\bhome\b/i);
  assert.doesNotMatch(payload.telegramHtml,/\baway\b/i);
  assert.match(payload.telegramHtml,/Londrina/);
  assert.match(payload.telegramHtml,/Botafogo/);
});

test('renders kickoff localized for Spain instead of exposing raw ISO',async()=>{
  const kickoff=new Date(Date.now()+2*60*60*1000).toISOString();
  const withKickoff={...baseRecord,recordId:'fixture-kickoff:match_winner:home',publication:{...baseRecord.publication,kickoff}};
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),fullEnv(kvWith(withKickoff)));
  const payload=await response.json();
  assert.doesNotMatch(payload.telegramHtml,new RegExp(kickoff.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.match(payload.telegramHtml,/hora España/i);
});

test('rejects pending pick with mandatory reason and audit trail',async()=>{
  const LIVE_KV=kvWith(baseRecord); const missing=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,LIVE_KV}); assert.equal(missing.status,400);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{recordId:baseRecord.recordId,reason:'Cuota ya deteriorada'}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,LIVE_KV}); assert.equal(response.status,200);
  const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${baseRecord.recordId}`)); assert.equal(stored.state,'HUMAN_REJECTED'); assert.equal(stored.humanReviewDecision.decision,'REJECT'); assert.equal(stored.auditTrail.at(-1).event,'HUMAN_REJECTED'); assert.equal(stored.odds,3);
});

test('sends approved professional verdict to private, Free and Premium once and persists decision',async()=>{
  // 2026-09-15 (real CEO report: "en Telegram veo distintos tipos de publicaciones de picks... quiero
  // sean lo más profesional posible, claros y concisos"): the elaborate internal review verdict
  // (evidence bullets, risk analysis, "DECISIÓN RÁPIDA") is for Álvaro's own private approval chat
  // only -- the public Free/Premium copy must use the exact same clean, standardized subscriber
  // template every other pick-alert path uses, never the internal analysis language.
  const LIVE_KV=kvWith(baseRecord),originalFetch=globalThis.fetch,calls=[];
  globalThis.fetch=async(url,init)=>{
    assert.match(String(url),new RegExp(`bot${BOT_VALUE}`));
    const body=JSON.parse(init.body);calls.push(body);
    if(body.chat_id===CHAT_VALUE){
      assert.match(body.text,/PICK APROBADO/);assert.match(body.text,/APUESTA EXACTA/);assert.match(body.text,/QUÉ DICE BETPRO/);assert.match(body.text,/LO QUE PUEDE SALIR MAL/);
    }else{
      assert.match(body.text,/BETPRO AI — PICK PREMATCH/);
      assert.match(body.text,/Resultado final \(1X2\)/);
      assert.doesNotMatch(body.text,/APUESTA EXACTA|QUÉ DICE BETPRO|LO QUE PUEDE SALIR MAL|DECISIÓN RÁPIDA|Aprobado por Álvaro/);
    }
    assert.doesNotMatch(body.text,/API-Football|Odds-API|Historical sample available|Selection-specific/);
    return new Response(JSON.stringify({ok:true,result:{message_id:70+calls.length,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const env=fullEnv(LIVE_KV);
    const first=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env); assert.equal(first.status,200); const firstPayload=await first.json(); assert.equal(firstPayload.telegram.messageId,71);assert.deepEqual(calls.map(call=>call.chat_id),[CHAT_VALUE,FREE_VALUE,PREMIUM_VALUE]);assert.deepEqual(firstPayload.fanout.results.map(item=>item.channel),['free','premium']);
    const second=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env); assert.equal((await second.json()).idempotent,true); assert.equal(calls.length,3);
    const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${baseRecord.recordId}`));assert.equal(stored.humanReviewDecision.decision,'APPROVE');assert.equal(stored.humanReviewDecision.source,'admin');
  } finally { globalThis.fetch=originalFetch; }
});

test('treats Telegram ok:true without message_id as delivery failure',async()=>{
  const LIVE_KV=kvWith(baseRecord),originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>new Response(JSON.stringify({ok:true,result:{chat:{id:JSON.parse(init.body).chat_id}}}),{status:200,headers:{'content-type':'application/json'}});
  try{
    const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),fullEnv(LIVE_KV));
    assert.equal(response.status,424);
    const payload=await response.json();
    assert.equal(payload.ok,false);
    assert.equal(payload.error,'TELEGRAM_MESSAGE_ID_MISSING');
    const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${baseRecord.recordId}`));
    assert.equal(stored.state,'SHADOW_PENDING_HUMAN_REVIEW');
    assert.equal(stored.telegram?.sent,false);
  } finally { globalThis.fetch=originalFetch; }
});

test('settles only approved pick, computes CLV, and preserves original observation',async()=>{
  const blocked=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/settle',{outcome:'WON',closingOdds:2.5}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,LIVE_KV:kvWith(baseRecord)}); assert.equal(blocked.status,409);
  const approved={...baseRecord,state:'HUMAN_APPROVED_TELEGRAM_SENT',humanReviewApproved:true,externalEffectsExecuted:true,telegram:{sent:true,messageId:77,chatId:CHAT_VALUE}}; const LIVE_KV=kvWith(approved);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/settle',{recordId:approved.recordId,outcome:'WON',closingOdds:2.5}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,LIVE_KV}); assert.equal(response.status,200);
  const payload=await response.json(); assert.equal(payload.settlement.clv,0.2); const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${approved.recordId}`)); assert.equal(stored.observedAt,baseRecord.observedAt); assert.equal(stored.outcome,'WON');
});
