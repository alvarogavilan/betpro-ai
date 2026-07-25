import test from 'node:test';
import assert from 'node:assert/strict';
import { ceoHouseServerResponse, BUILD } from '../../src/runtime/ceo-house-server.js';
import { LIVE_CRON, PREMATCH_CRON, liveRuntimeEnv, prematchRuntimeEnv } from '../../src/runtime/live-prematch-schedule-v50.js';

test('CEO house GET is usable without JavaScript',async()=>{
  const response=await ceoHouseServerResponse(new Request('https://example.test/live/ceo-centre'),{});
  const html=await response.text();
  assert.equal(response.status,200);
  assert.match(html,/method="post"/);
  assert.match(html,/Esta versión funciona incluso con JavaScript desactivado/);
  assert.match(html,new RegExp(BUILD));
  assert.doesNotMatch(html,/<script/i);
});

test('CEO house rejects a wrong token on the server',async()=>{
  const body=new URLSearchParams({token:'wrong'});
  const response=await ceoHouseServerResponse(new Request('https://example.test/live/ceo-centre',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body}),{BETPRO_ADMIN_TOKEN:'correct'});
  assert.equal(response.status,401);
});

test('LIVE and PREMATCH runtime lanes preserve governed routing',()=>{
  assert.equal(LIVE_CRON,'*/15 * * * *');
  assert.equal(PREMATCH_CRON,'0 6,12,19 * * *');
  const live=liveRuntimeEnv({});
  const prematch=prematchRuntimeEnv({});
  assert.equal(live.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED,'true');
  assert.equal(prematch.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED,'false');
  assert.equal(prematch.BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED,'false');
  assert.equal(prematch.BETPRO_CRON_DAY_INTERVAL_MINUTES,'240');
});
