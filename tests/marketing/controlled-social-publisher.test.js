import test from 'node:test';
import assert from 'node:assert/strict';
import { publishApprovedToPrivateTelegram, publishApprovedToTelegram, validateApprovedPublication } from '../../src/marketing/controlled-social-publisher.js';

const approved = (overrides = {}) => ({
  channels: ['TELEGRAM'], state: 'PENDING_HUMAN_REVIEW', content: 'Contenido aprobado.', humanReviewApproved: true,
  approvedBy: 'CEO_ALVARO', approvalReference: 'approval-1', evidenceReference: 'shadow-1', externalEffectsExecuted: false, ...overrides
});

test('blocks unapproved publication', () => {
  const result = validateApprovedPublication(approved({ humanReviewApproved:false }), {});
  assert.equal(result.ok,false); assert.ok(result.blockers.includes('HUMAN_APPROVAL_REQUIRED'));
});

test('accepts existing alert Telegram secrets', () => {
  const result = validateApprovedPublication(approved(), { BETPRO_ALERT_BOT_TOKEN:'token', BETPRO_ALERT_CHAT_ID:'chat' });
  assert.equal(result.ok,true);
});

test('requires a dedicated private Telegram destination', () => {
  const result = validateApprovedPublication(approved({ channels:['TELEGRAM_PRIVATE'] }), { BETPRO_ALERT_BOT_TOKEN:'token', BETPRO_ALERT_CHAT_ID:'free-chat' });
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('TELEGRAM_PRIVATE_GROUP_ID_REQUIRED'));
});

test('publishes once through existing alert Telegram secrets', async () => {
  let calls=0;
  const result = await publishApprovedToTelegram(approved(), { BETPRO_ALERT_BOT_TOKEN:'token', BETPRO_ALERT_CHAT_ID:'chat' }, {
    fetchImpl: async (url,init) => { calls+=1; assert.match(String(url),/bottoken/); assert.equal(JSON.parse(init.body).chat_id,'chat'); return new Response(JSON.stringify({ok:true,result:{message_id:9}}),{status:200,headers:{'content-type':'application/json'}}); }
  });
  assert.equal(result.ok,true); assert.equal(result.messageId,9); assert.equal(calls,1);
});

test('publishes an approved pick only to the configured private Telegram group', async () => {
  let calls=0;
  const result = await publishApprovedToPrivateTelegram(approved({ channels:['TELEGRAM_PRIVATE'] }), {
    BETPRO_TELEGRAM_BOT_TOKEN:'token', BETPRO_TELEGRAM_PRIVATE_GROUP_ID:'private-chat'
  }, {
    fetchImpl: async (url,init) => {
      calls+=1;
      assert.match(String(url),/bottoken/);
      assert.equal(JSON.parse(init.body).chat_id,'private-chat');
      return new Response(JSON.stringify({ok:true,result:{message_id:10}}),{status:200,headers:{'content-type':'application/json'}});
    }
  });
  assert.equal(result.ok,true);
  assert.equal(result.channel,'TELEGRAM_PRIVATE');
  assert.equal(result.destination,'PRIVATE');
  assert.equal(result.messageId,10);
  assert.equal(calls,1);
});
