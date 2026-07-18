import test from 'node:test';
import assert from 'node:assert/strict';
import {createPersistedPick,settlePersistedPick,PICK_RESULT} from '../src/settlement/pick-lifecycle-contract.js';

const base={pickId:'pick-001',eventId:'event-77',competition:'LaLiga',country:'España',homeTeam:'Betis',awayTeam:'Valencia',kickoff:'2026-07-18T18:00:00Z',market:'totals',selection:'over',line:'2.5',odds:1.92,modelProbability:0.59,confidence:79,bet365Verified:true,telegramChatId:'123456',telegramMessageId:987,features:{recentHomeGoals:1.8,recentAwayGoals:1.4}};

test('persists every delivered pick with Telegram reply linkage',()=>{
  const result=createPersistedPick(base);
  assert.equal(result.ok,true);
  assert.equal(result.record.status,'OPEN');
  assert.equal(result.record.result,PICK_RESULT.PENDING);
  assert.deepEqual(result.record.telegram,{chatId:'123456',messageId:987});
  assert.equal(result.record.learning.eligible,false);
});

test('blocks storage when original private message cannot be linked',()=>{
  const result=createPersistedPick({...base,telegramMessageId:null});
  assert.equal(result.ok,false);
  assert.ok(result.errors.includes('TELEGRAM_MESSAGE_ID_REQUIRED'));
});

test('settles a winning pick and replies to the original Telegram message',()=>{
  const created=createPersistedPick(base).record;
  const settled=settlePersistedPick(created,{id:'event-77',status:'FINISHED',finalScore:'2-1',source:'api-football'},{settledAt:'2026-07-18T20:05:00Z'});
  assert.equal(settled.ok,true);
  assert.equal(settled.record.result,PICK_RESULT.WON);
  assert.equal(settled.record.finalScore,'2-1');
  assert.equal(settled.record.learning.eligible,true);
  assert.equal(settled.telegramReply.chat_id,'123456');
  assert.equal(settled.telegramReply.reply_to_message_id,987);
  assert.match(settled.telegramReply.text,/ACERTADO/);
  assert.match(settled.telegramReply.text,/Registro guardado para aprendizaje/);
  assert.equal(settled.learningSample.result,PICK_RESULT.WON);
});

test('settles a losing pick honestly',()=>{
  const created=createPersistedPick(base).record;
  const settled=settlePersistedPick(created,{status:'FINISHED',finalScore:'1-0'});
  assert.equal(settled.record.result,PICK_RESULT.LOST);
  assert.match(settled.telegramReply.text,/FALLADO/);
});

test('requires manual review for unsupported markets rather than inventing a result',()=>{
  const created=createPersistedPick({...base,market:'corners',selection:'over',line:'9.5'}).record;
  const settled=settlePersistedPick(created,{status:'FINISHED',finalScore:'2-1'});
  assert.equal(settled.record.result,PICK_RESULT.MANUAL_REVIEW);
  assert.equal(settled.record.learning.eligible,false);
  assert.match(settled.telegramReply.text,/REVISIÓN MANUAL/);
});
