import assert from 'node:assert/strict';
import test from 'node:test';
import {buildEducationalDraft,buildTransparencyDraft,buildVerifiedPickDraft,buildDailyContentQueue} from '../../src/marketing/verified-content-factory.js';

test('creates educational and transparency drafts without external effects',()=>{
  const education=buildEducationalDraft({reference:'docs/method.md'});
  const transparency=buildTransparencyDraft({coverage:{verifiedEntities:12,unverifiedEntities:4},reference:'coverage-1'});
  assert.equal(education.ready,true);
  assert.equal(transparency.ready,true);
  assert.equal(education.externalEffectsExecuted,false);
  assert.match(transparency.body,/12 entidades verificadas/);
});

test('blocks a pick draft until the record, Bet365 and committee are approved',()=>{
  const draft=buildVerifiedPickDraft({recordId:'r1',state:'SHADOW_PENDING_HUMAN_REVIEW',publication:{homeTeam:'A',awayTeam:'B',market:'winner',selection:'home',odds:2,bet365Verified:false,committeeApproved:false}});
  assert.equal(draft.ready,false);
  assert.equal(draft.blockers.includes('APPROVED_SHADOW_RECORD_REQUIRED'),true);
  assert.equal(draft.blockers.includes('BET365_VERIFICATION_REQUIRED'),true);
  assert.equal(draft.blockers.includes('COMMITTEE_APPROVAL_REQUIRED'),true);
});

test('creates a traceable draft from an approved verified shadow record',()=>{
  const draft=buildVerifiedPickDraft({recordId:'r2',state:'SHADOW_APPROVED',publication:{homeTeam:'Betis',awayTeam:'Villarreal',market:'match_winner',selection:'home',odds:2.2,bookmaker:'Bet365',bet365Verified:true,committeeApproved:true,sportsThesis:'Mayor estabilidad y ventaja contextual.',riskLevel:'MEDIO'}});
  assert.equal(draft.ready,true);
  assert.match(draft.body,/Registro: r2/);
  assert.match(draft.body,/Bet365/);
});

test('daily queue keeps publishing disabled and separates blocked drafts',()=>{
  const queue=buildDailyContentQueue({coverage:{verifiedEntities:1},approvedRecords:[{recordId:'r3',state:'SHADOW_PENDING_HUMAN_REVIEW',publication:{}}]});
  assert.equal(queue.automaticPublishingEnabled,false);
  assert.equal(queue.externalEffectsExecuted,false);
  assert.equal(queue.ready.length,2);
  assert.equal(queue.blocked.length,1);
});
