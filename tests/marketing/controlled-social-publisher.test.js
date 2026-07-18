import test from 'node:test';
import assert from 'node:assert/strict';
import { publishApprovedToTelegram, validateApprovedPublication } from '../../src/marketing/controlled-social-publisher.js';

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

test('publishes once through existing alert Telegram secrets', async () => {
  let calls=0;
  const result = await publishApprovedToTelegram(approved(), { BETPRO_ALERT_BOT_TOKEN:'token', BETPRO_ALERT_CHAT_ID:'chat' }, {
    fetchImpl: async (url,init) => { calls+=1; assert.match(String(url),/bottoken/); assert.equal(JSON.parse(init.body).chat_id,'chat'); return new Response(JSON.stringify({ok:true,result:{message_id:9}}),{status:200,headers:{'content-type':'application/json'}}); }
  });
  assert.equal(result.ok,true); assert.equal(result.messageId,9); assert.equal(calls,1);
});