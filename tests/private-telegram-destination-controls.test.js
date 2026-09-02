import assert from 'node:assert/strict';
import test from 'node:test';
import { sendPendingReviewTelegram } from '../src/operations/private-telegram-pick-admin.js';

function kv(){const values=new Map();return{values,async get(key){return values.get(key)??null;},async put(key,value){values.set(key,String(value));},async delete(key){values.delete(key);}};}
function record(live=false){return {recordId:live?'live-review':'prematch-review',fixtureId:live?'fixture-live':'fixture-prematch',state:'SHADOW_PENDING_HUMAN_REVIEW',market:live?'corners_live':'double_chance',selection:live?'over':'home_or_draw',odds:1.9,humanReviewRequired:true,publication:{homeTeam:'Betis',awayTeam:'Sevilla',competition:'Test',kickoff:new Date(Date.now()+60*60*1000).toISOString(),status:live?'LIVE':'PREMATCH',live,minute:live?62:null,score:live?'1-1':'',market:live?'corners_live':'double_chance',selection:live?'over':'home_or_draw',line:live?8.5:'',odds:1.9,bet365Verified:true,committeeApproved:true,sportsThesis:'Tesis deportiva suficientemente detallada para presentar una oportunidad gobernada y sujeta a revisión humana.'}};}
function env(LIVE_KV){return {BETPRO_ADMIN_TOKEN:'admin',BETPRO_ALERT_BOT_TOKEN:'bot',BETPRO_ALERT_CHAT_ID:'private',BETPRO_PUBLIC_BASE_URL:'https://example.test',LIVE_KV};}
function successfulFetch(calls){return async(_url,options={})=>{const payload=JSON.parse(options.body);calls.push(payload);return new Response(JSON.stringify({ok:true,result:{message_id:calls.length,chat:{id:payload.chat_id}}}),{status:200,headers:{'content-type':'application/json'}});};}

// 2026-08-31 (commit 5fb4c834, "replace legacy empty review dossier with decision-first
// format"): reviewKeyboard() now applies one unified Free/Premium/Both/Reject destination
// keyboard to every record regardless of live/prematch, with the standardized "APROBAR → X"
// labels used consistently elsewhere (src/runtime/live-candidate-manual-publish.js,
// src/operations/shadow-live-review-telegram.js) -- LIVE no longer gets a separate simplified
// 2-button keyboard. Explicit human approval and an explicit reject control are still mandatory
// either way.
test('prematch private review offers Gratis, Premium, both and reject',async()=>{
  const LIVE_KV=kv(),calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=successfulFetch(calls);
  try{
    const result=await sendPendingReviewTelegram(env(LIVE_KV),record(false),'betpro:shadow:picks:prematch-review');
    assert.equal(result.ok,true);
    const sent=calls.find(call=>call.reply_markup);
    assert.deepEqual(sent.reply_markup.inline_keyboard.flat().map(button=>button.text),['🆓 APROBAR → GRATIS','⭐ APROBAR → PREMIUM','🚀 APROBAR → AMBOS','❌ DESCARTAR']);
    assert.equal(sent.chat_id,'private');
  } finally { globalThis.fetch=originalFetch; }
});

test('LIVE candidate reaches private automatically with the same unified destination keyboard',async()=>{
  const LIVE_KV=kv(),calls=[],originalFetch=globalThis.fetch;
  globalThis.fetch=successfulFetch(calls);
  try{
    const result=await sendPendingReviewTelegram(env(LIVE_KV),record(true),'betpro:shadow:picks:live-review');
    assert.equal(result.ok,true);
    const sent=calls.find(call=>call.reply_markup);
    assert.deepEqual(sent.reply_markup.inline_keyboard.flat().map(button=>button.text),['🆓 APROBAR → GRATIS','⭐ APROBAR → PREMIUM','🚀 APROBAR → AMBOS','❌ DESCARTAR']);
    assert.equal(sent.chat_id,'private');
  } finally { globalThis.fetch=originalFetch; }
});