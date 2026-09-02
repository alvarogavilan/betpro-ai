import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePrivateTelegramPickAdmin, sendPendingReviewTelegram, splitTelegramMessage, TELEGRAM_TEXT_LIMIT } from '../../src/operations/private-telegram-pick-admin.js';

// 2026-08-13 real production incident (issue #616): a real, fully-qualified candidate
// (Bet365 verified, committee approved, all upstream gates passed) reached SHADOW_PENDING_HUMAN_REVIEW
// multiple times but Telegram delivery failed every time with HTTP 400 "Bad Request: message is
// too long" -- the rich dossier baseLines() builds (form bands, historical/market evidence,
// discarded alternatives, committee rows) can legitimately exceed Telegram's hard 4096-character
// sendMessage limit. The fix splits into multiple sequential messages instead of dropping content.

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
  publication:{homeTeam:'Londrina',awayTeam:'Botafogo',competition:'Brazil Serie B',country:'Brasil',division:'Segunda división',round:'Jornada 17',date:'18/07/2026',kickoff:'21:00',stadium:'Estadio do Café',status:'Prepartido',bet365UpdatedAt:'2026-07-17T23:43:00.000Z',market:'match_winner',selection:'home',odds:3,bookmaker:'Bet365',bestAvailableOdds:3.25,bestAvailableBookmaker:'Matchbook',confidence:78,riskLevel:'MEDIO',expectedValue:12,edge:0.08,sportsThesis:'Londrina presenta mejor contexto competitivo, una estructura defensiva más estable y una cuota que compensa el riesgo asumido frente a un rival irregular.',verdict:'APPROVED',bet365Verified:true,committeeApproved:true,committee:{approved:true,summary:'Aprobación unánime sin veto.',votes:['estadístico: sí','mercado: sí'],vetoes:[]},evidence:{historical:{recentForm:'superior',recentSample:{homeMatches:5,awayMatches:5}},sporting:{homeAdvantage:true},market:{bookmakers:17,impliedProbability:0.333,modelProbability:0.413,edge:0.08}},discardedMarkets:[{market:'totals',reason:'El valor esperado fue inferior al mercado seleccionado.'},{market:'btts',reason:'La evidencia ofensiva no alcanzó el mínimo exigido.'}],strengths:['valor','localía'],risks:['La cuota refleja una probabilidad de acierto moderada y una elevada varianza.'],newsItems:[{verified:true,summary:'No se registran bajas confirmadas de última hora que alteren el once previsto.'}],dataSources:['API-Football','Odds-API.io']},telegram:{sent:false}
};
function request(path,body,method='POST'){ return new Request(`https://example.test${path}`,{method,headers:{'x-admin-token':ADMIN_VALUE,'content-type':'application/json'},body:method==='GET'?undefined:JSON.stringify(body)}); }
function fullEnv(LIVE_KV){return {BETPRO_ADMIN_TOKEN:ADMIN_VALUE,BETPRO_ALERT_BOT_TOKEN:BOT_VALUE,BETPRO_ALERT_CHAT_ID:CHAT_VALUE,BETPRO_TELEGRAM_FREE_CHAT_ID:FREE_VALUE,BETPRO_TELEGRAM_PREMIUM_CHAT_ID:PREMIUM_VALUE,LIVE_KV};}

test('splitTelegramMessage never splits a short message',()=>{
  const chunks=splitTelegramMessage('línea 1\nlínea 2\nlínea 3');
  assert.deepEqual(chunks,['línea 1\nlínea 2\nlínea 3']);
});

test('splitTelegramMessage splits only on line boundaries, keeps every chunk within the Telegram limit, and preserves all content',()=>{
  const lines=[];
  for(let i=0;i<200;i+=1)lines.push(`<b>Línea ${i}</b>: contenido de evidencia real número ${i} con detalle suficiente para acumular longitud.`);
  const message=lines.join('\n');
  assert.ok(message.length>TELEGRAM_TEXT_LIMIT,'test fixture must actually exceed the limit');
  const chunks=splitTelegramMessage(message);
  assert.ok(chunks.length>1,'must split into more than one chunk');
  for(const chunk of chunks)assert.ok(chunk.length<=TELEGRAM_TEXT_LIMIT,`chunk exceeds limit: ${chunk.length}`);
  assert.equal(chunks.join('\n'),message,'no content lost or reordered by splitting');
  for(const chunk of chunks){
    const opens=(chunk.match(/<b>/g)||[]).length,closes=(chunk.match(/<\/b>/g)||[]).length;
    assert.equal(opens,closes,'every chunk must have balanced HTML tags');
  }
});

test('splitTelegramMessage hard-splits a single pathologically long line rather than looping forever',()=>{
  const message='x'.repeat(TELEGRAM_TEXT_LIMIT*2+500);
  const chunks=splitTelegramMessage(message);
  assert.ok(chunks.length>=2);
  for(const chunk of chunks)assert.ok(chunk.length<=TELEGRAM_TEXT_LIMIT);
  assert.equal(chunks.join(''),message);
});

function hugeRecord(){
  const hugeThesis='Contexto competitivo detallado. '.repeat(400);
  const manyDiscarded=Array.from({length:8},(_,i)=>({market:`market_${i}`,reason:`Motivo detallado del descarte número ${i} con contexto suficiente para el analista humano.`}));
  const manyVotes=Array.from({length:6},(_,i)=>`Departamento ${i}: aprobación con justificación extensa número ${i}.`);
  // The approval endpoint deliberately revalidates evidence freshness at click time. Keep this
  // transport-only fixture fresh so the test exercises Telegram splitting instead of correctly
  // being rejected by the 900-second market-evidence gate.
  const observedAt=new Date().toISOString();
  const futureKickoff=new Date(Date.now()+6*60*60*1000).toISOString();
  return {...baseRecord,observedAt,publication:{...baseRecord.publication,kickoff:futureKickoff,bet365UpdatedAt:observedAt,sportsThesis:hugeThesis,discardedMarkets:manyDiscarded,committee:{...baseRecord.publication.committee,votes:manyVotes}}};
}

test('a real oversized SHADOW_PENDING_HUMAN_REVIEW dossier is delivered as multiple sequential Telegram messages instead of failing with message-is-too-long, and the approve/reject keyboard lands on the last chunk',async()=>{
  const huge=hugeRecord();
  const LIVE_KV=kvWith(huge),originalFetch=globalThis.fetch,sendMessageCalls=[];
  globalThis.fetch=async(url,init)=>{
    const body=JSON.parse(init.body);
    if(String(url).includes('/sendMessage')){
      sendMessageCalls.push(body);
      return new Response(JSON.stringify({ok:true,result:{message_id:200+sendMessageCalls.length,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});
    }
    return new Response(JSON.stringify({ok:true,result:true}),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const env={BETPRO_ADMIN_TOKEN:ADMIN_VALUE,TELEGRAM_BOT_TOKEN:BOT_VALUE,TELEGRAM_CHAT_ID:CHAT_VALUE,LIVE_KV};
    const result=await sendPendingReviewTelegram(env,huge,`betpro:shadow:picks:${huge.recordId}`);
    assert.equal(result.ok,true);
    assert.ok(result.messageId,'must return a real receipt message id');
    assert.ok(sendMessageCalls.length>1,'the oversized dossier must be split into more than one real sendMessage call');
    for(const call of sendMessageCalls)assert.ok(call.text.length<=TELEGRAM_TEXT_LIMIT);
    const reconstructed=sendMessageCalls.map(c=>c.text).join('\n');
    // 2026-08-31 (commit 5fb4c834, "replace legacy empty review dossier with decision-first
    // format"): section headers/titles were renamed by that redesign; the splitting behavior
    // this test protects is unaffected.
    assert.match(reconstructed,/REVISIÓN FINAL/);
    assert.match(reconstructed,/ALTERNATIVAS DESCARTADAS/);
    assert.match(reconstructed,/VEREDICTO/);
    const withKeyboard=sendMessageCalls.filter(c=>c.reply_markup);
    assert.equal(withKeyboard.length,1,'the interactive keyboard must be attached to exactly one chunk (the last)');
    assert.equal(sendMessageCalls.indexOf(withKeyboard[0]),sendMessageCalls.length-1,'the keyboard must be on the last chunk');
  } finally { globalThis.fetch=originalFetch; }
});

test('a real oversized approved dossier is fanned out to public/premium as multiple sequential messages, never failing with message-is-too-long',async()=>{
  const huge=hugeRecord();
  const LIVE_KV=kvWith(huge),originalFetch=globalThis.fetch,sendMessageCalls=[];
  globalThis.fetch=async(url,init)=>{
    const body=JSON.parse(init.body);
    if(String(url).includes('/sendMessage')){
      sendMessageCalls.push(body);
      return new Response(JSON.stringify({ok:true,result:{message_id:300+sendMessageCalls.length,chat:{id:body.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});
    }
    return new Response(JSON.stringify({ok:true,result:true}),{status:200,headers:{'content-type':'application/json'}});
  };
  try{
    const response=await handlePrivateTelegramPickAdmin(request('/api/admin/picks/review-and-send',{approved:true,recordId:huge.recordId}),fullEnv(LIVE_KV));
    assert.equal(response.status,200);
    for(const call of sendMessageCalls)assert.ok(call.text.length<=TELEGRAM_TEXT_LIMIT);
    const freeCalls=sendMessageCalls.filter(c=>c.chat_id===FREE_VALUE);
    assert.ok(freeCalls.length>1,'the oversized approved dossier must be split into more than one public/free sendMessage call');
  } finally { globalThis.fetch=originalFetch; }
});
