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
const baseRecord={
  recordId:'fixture-1:match_winner:home:2026-07-18t00:00:00-000z',state:'SHADOW_PENDING_HUMAN_REVIEW',fixtureId:'fixture-1',market:'match_winner',selection:'home',odds:3,
  createdAt:'2026-07-18T00:00:00.000Z',observedAt:'2026-07-17T23:44:45.272Z',humanReviewRequired:true,humanReviewApproved:false,externalEffectsExecuted:false,
  publication:{homeTeam:'Londrina',awayTeam:'Botafogo',competition:'Brazil Serie B',country:'Brasil',division:'Segunda división',round:'Jornada 17',date:'18/07/2026',kickoff:'21:00',stadium:'Estadio do Café',status:'Prepartido',bet365UpdatedAt:'2026-07-17T23:43:00.000Z',market:'match_winner',selection:'home',odds:3,bookmaker:'Bet365',bestAvailableOdds:3.25,bestAvailableBookmaker:'Matchbook',confidence:78,riskLevel:'MEDIO',expectedValue:0.12,edge:0.08,sportsThesis:'Londrina presenta mejor contexto competitivo, una estructura defensiva más estable y una cuota que compensa el riesgo asumido frente a un rival irregular.',verdict:'APPROVED',bet365Verified:true,committeeApproved:true,committee:{approved:true,summary:'Aprobación unánime sin veto.',votes:['estadístico: sí','mercado: sí'],vetoes:[]},evidence:{historical:{recentForm:'superior',recentSample:{homeMatches:5,awayMatches:5}},sporting:{homeAdvantage:true},market:{bookmakers:17,impliedProbability:0.333,modelProbability:0.413,edge:0.08}},discardedMarkets:[{market:'totals',reason:'El valor esperado fue inferior al mercado seleccionado.'},{market:'btts',reason:'La evidencia ofensiva no alcanzó el mínimo exigido.'}],strengths:['valor','localía'],risks:['La cuota refleja una probabilidad de acierto moderada y una elevada varianza.'],newsItems:[{verified:true,summary:'No se registran bajas confirmadas de última hora que alteren el once previsto.'}],dataSources:['API-Football','Odds-API.io']},telegram:{sent:false}
};
function request(path,body,method='POST'){ return new Request(`https://example.test${path}`,{method,headers:{'x-admin-token':ADMIN_VALUE,'content-type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body)}); }
function fullEnv(LIVE_KV){return {BETPRO_ADMIN_TOKEN:ADMIN_VALUE,BETPRO_ALERT_BOT_TOKEN:BOT_VALUE,BETPRO_ALERT_CHAT_ID:CHAT_VALUE,BETPRO_TELEGRAM_FREE_CHAT_ID:FREE_VALUE,BETPRO_TELEGRAM_PREMIUM_CHAT_ID:PREMIUM_VALUE,LIVE_KV};}

test('requires explicit human approval',async()=>{
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:false}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,LIVE_KV:kvWith(baseRecord)});
  assert.equal(response.status,409); assert.ok((await response.json()).blockers.includes('EXPLICIT_HUMAN_APPROVAL_REQUIRED'));
});

test('previews a differentiated professional report and requires all Telegram destinations',async()=>{
  const LIVE_KV=kvWith(baseRecord),response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),fullEnv(LIVE_KV));
  assert.equal(response.status,200); const payload=await response.json();
  for(const section of ['LECTURA DIFERENCIAL','TESIS PROFESIONAL','DÓNDE ESTÁ EL VALOR','EVIDENCIA DEPORTIVA Y ESTADÍSTICA','EVIDENCIA HISTÓRICA','EVIDENCIA DE MERCADO','CONTEXTO VERIFICADO','RIESGO SIN MAQUILLAJE','ALTERNATIVAS Y DESCARTES','COMITÉ','CONCLUSIÓN BETPRO AI'])assert.match(payload.telegramHtml,new RegExp(section));
  assert.match(payload.telegramHtml,/17 operadores/); assert.match(payload.telegramHtml,/Total de goles/); assert.match(payload.telegramHtml,/Ambos equipos marcan/); assert.match(payload.telegramHtml,/Cuota verificada en Bet365/);
  assert.doesNotMatch(payload.telegramHtml,/API-Football|Odds-API|Historical sample available|Selection-specific|\bsupported\b|\bavailable\b/); assert.doesNotMatch(payload.telegramHtml,/\{"department"/); assert.equal(payload.telegramReadiness.ready,true);
  assert.equal(payload.telegramReadiness.freeChatId,true);assert.equal(payload.telegramReadiness.premiumChatId,true);assert.equal(payload.telegramReadiness.tokenSource,'BETPRO_ALERT_BOT_TOKEN'); assert.equal(payload.telegramReadiness.chatIdSource,'BETPRO_ALERT_CHAT_ID'); assert.equal(payload.safety.externalEffectsExecuted,false);
});

// 2026-07-30 incident: a message showed only "Confianza estimada: 90.01%" next to the
// market/selection, which reads as a 90% chance of winning -- the real win probability was
// far lower (27.97%). Probability of the selection and the analysis's data-completeness
// quality must always be two separate, separately labeled lines.
test('shows the selection probability and the expediente quality as two distinct, separately labeled lines',async()=>{
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),fullEnv(kvWith(baseRecord)));
  const payload=await response.json();
  assert.match(payload.telegramHtml,/Probabilidad estimada de acierto:<\/b> 41\.3%/);
  assert.match(payload.telegramHtml,/Calidad técnica del expediente:<\/b> 78(\.0)?% <i>\(no es la probabilidad de acierto\)/);
});

test('never lets the literal internal terms "home"/"away" leak into the final message, even from free-text evidence fields',async()=>{
  const withLeak={...baseRecord,publication:{...baseRecord.publication,risks:['home advantage may not be enough if away form keeps improving'],committee:{...baseRecord.publication.committee,votes:['home context: sí']}}};
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),fullEnv(kvWith(withLeak)));
  const payload=await response.json();
  assert.doesNotMatch(payload.telegramHtml,/\bhome\b/i);
  assert.doesNotMatch(payload.telegramHtml,/\baway\b/i);
  assert.match(payload.telegramHtml,/Londrina/);
  assert.match(payload.telegramHtml,/Botafogo/);
});

test('surfaces verified competition round/leg and real historical depth, never fabricated',async()=>{
  const withDepth={...baseRecord,publication:{...baseRecord.publication,evidence:{...baseRecord.publication.evidence,historical:{...baseRecord.publication.evidence.historical,sampleSize:32,knockoutStage:{round:'Copa Sudamericana - Round of 16 - 2nd Leg',isFirstLeg:false,isSecondLeg:true,isTwoLeggedTie:true},recentSample:{homeMatches:5,awayMatches:5,homeMatchesAvailable:18,awayMatchesAvailable:14}}}}};
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),fullEnv(kvWith(withDepth)));
  const payload=await response.json();
  assert.match(payload.telegramHtml,/partido de vuelta/);
  assert.match(payload.telegramHtml,/profundidad histórica real disponible es de 18 partidos del local y 14 del visitante/);
});

test('renders kickoff as localized Spain time, never as the raw internal ISO/UTC value',async()=>{
  const withKickoff={...baseRecord,recordId:'fixture-kickoff:match_winner:home:2026-07-30t00:00:00-000z',publication:{...baseRecord.publication,kickoff:'2026-07-31T00:30:00.000Z'}};
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/preview',null,'GET'),fullEnv(kvWith(withKickoff)));
  const payload=await response.json();
  assert.doesNotMatch(payload.telegramHtml,/2026-07-31T00:30/);
  assert.match(payload.telegramHtml,/Hora España/);
  assert.match(payload.telegramHtml,/Viernes 31 de julio/);
});

test('rejects pending pick with mandatory reason and audit trail',async()=>{
  const LIVE_KV=kvWith(baseRecord); const missing=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,LIVE_KV}); assert.equal(missing.status,400);
  const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review/reject',{recordId:baseRecord.recordId,reason:'Cuota ya deteriorada'}),{BETPRO_ADMIN_TOKEN:ADMIN_VALUE,LIVE_KV}); assert.equal(response.status,200);
  const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${baseRecord.recordId}`)); assert.equal(stored.state,'HUMAN_REJECTED'); assert.equal(stored.humanReviewDecision.decision,'REJECT'); assert.equal(stored.auditTrail.at(-1).event,'HUMAN_REJECTED'); assert.equal(stored.odds,3);
});

test('sends approved professional verdict to private, Free and Premium once and persists decision',async()=>{
  const LIVE_KV=kvWith(baseRecord),originalFetch=globalThis.fetch,calls=[];
  globalThis.fetch=async(url,init)=>{ assert.match(String(url),new RegExp(`bot${BOT_VALUE}`)); const body=JSON.parse(init.body); calls.push(body); assert.match(body.text,/PICK APROBADO/); assert.match(body.text,/LECTURA DIFERENCIAL/); assert.match(body.text,/ALTERNATIVAS Y DESCARTES/); assert.match(body.text,/CONCLUSIÓN BETPRO AI/); assert.match(body.text,/Cuota verificada en Bet365/); assert.doesNotMatch(body.text,/API-Football|Odds-API|Historical sample available|Selection-specific/); assert.doesNotMatch(body.text,/\{"department"/); return new Response(JSON.stringify({ok:true,result:{message_id:70+calls.length,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}}); };
  try{
    const env=fullEnv(LIVE_KV);
    const first=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env); assert.equal(first.status,200); const firstPayload=await first.json(); assert.equal(firstPayload.telegram.messageId,71);assert.deepEqual(calls.map(call=>call.chat_id),[CHAT_VALUE,FREE_VALUE,PREMIUM_VALUE]);assert.deepEqual(firstPayload.fanout.results.map(item=>item.channel),['free','premium']);
    const second=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:baseRecord.recordId}),env); assert.equal((await second.json()).idempotent,true); assert.equal(calls.length,3);
    const stored=JSON.parse(LIVE_KV.store.get(`betpro:shadow:picks:${baseRecord.recordId}`));assert.equal(stored.humanReviewDecision.decision,'APPROVE');assert.equal(stored.humanReviewDecision.source,'admin');
  } finally { globalThis.fetch=originalFetch; }
});

// Diagnosis: Telegram's sendMessage can return HTTP 200 with body.ok:true but a missing or
// malformed result.message_id. The pre-fix code treated that as a successful delivery
// (messageId:null), persisting HUMAN_APPROVED_TELEGRAM_SENT with no real, verifiable receipt and
// no path to retry. sendPrivateTelegram() must now treat a missing/invalid message_id as a
// delivery failure so the caller doesn't record a pick as delivered without one.
test('treats a Telegram ok:true response with a missing message_id as a delivery failure, not a silent success',async()=>{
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
