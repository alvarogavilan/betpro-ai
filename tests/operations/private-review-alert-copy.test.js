import test from 'node:test';
import assert from 'node:assert/strict';
import {sendValidatedPickAlertCopy} from '../../src/operations/private-review-telegram-sender.js';

const record={recordId:'pick-123',market:'match_winner',selection:'home',odds:2.15,publication:{homeTeam:'Real Betis',awayTeam:'Villarreal',market:'Resultado final',selection:'Betis',odds:2.15}};

test('validated private-review pick does not emit a second technical Telegram copy',async()=>{
  let calls=0;
  const fetchImpl=async()=>{calls+=1;throw new Error('duplicate alert must never be sent');};
  const result=await sendValidatedPickAlertCopy(
    {BETPRO_ALERT_BOT_TOKEN:'alert-token',BETPRO_ALERT_CHAT_ID:'-123'},
    record,
    'shadow-key',
    {token:'private-token',chatId:'456'},
    {fetchImpl}
  );
  assert.equal(result.ok,true);
  assert.equal(result.skipped,true);
  assert.equal(result.reason,'DUPLICATE_PREAPPROVAL_ALERT_DISABLED');
  assert.equal(calls,0);
});

test('duplicate alert copy remains disabled even when alert and private destinations are identical',async()=>{
  let calls=0;
  const result=await sendValidatedPickAlertCopy(
    {BETPRO_ALERT_BOT_TOKEN:'same-token',BETPRO_ALERT_CHAT_ID:'same-chat'},
    record,
    'shadow-key',
    {token:'same-token',chatId:'same-chat'},
    {fetchImpl:async()=>{calls+=1;throw new Error('must not send');}}
  );
  assert.equal(result.ok,true);
  assert.equal(result.skipped,true);
  assert.equal(result.reason,'DUPLICATE_PREAPPROVAL_ALERT_DISABLED');
  assert.equal(calls,0);
});

test('duplicate alert copy remains disabled when alert credentials are absent',async()=>{
  let calls=0;
  const result=await sendValidatedPickAlertCopy({},record,'shadow-key',{token:'private',chatId:'456'},{fetchImpl:async()=>{calls+=1;throw new Error('must not send');}});
  assert.equal(result.ok,true);
  assert.equal(result.skipped,true);
  assert.equal(result.reason,'DUPLICATE_PREAPPROVAL_ALERT_DISABLED');
  assert.equal(calls,0);
});
