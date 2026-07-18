import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMultichannelCampaign, enqueueMultichannelCampaign, listMultichannelCampaigns, processNextMultichannelJob } from '../../src/marketing/multichannel-marketing-os.js';

function memoryKv() {
  const values = new Map();
  return {
    async get(key) { return values.get(key) ?? null; },
    async put(key, value) { values.set(key, value); }
  };
}

const governed = (overrides = {}) => ({
  channels:['TELEGRAM_FREE','TELEGRAM_PREMIUM'],
  content:{
    TELEGRAM_FREE:'Contenido profesional para Telegram Gratis.',
    TELEGRAM_PREMIUM:'Contenido profesional ampliado para Telegram Premium.'
  },
  evidenceReference:'shadow-record-1',
  approvalReference:'committee-decision-1',
  governanceApproved:true,
  bet365Verified:true,
  committeeApproved:true,
  evidenceComplete:true,
  professionalDescriptionApproved:true,
  humanReviewApproved:false,
  ...overrides
});

test('builds governed Telegram jobs without requiring a manual click',()=>{
  const built=buildMultichannelCampaign(governed(),{now:'2026-07-18T14:00:00.000Z'});
  assert.equal(built.ok,true);
  assert.equal(built.campaign.humanReviewApproved,false);
  assert.equal(built.campaign.approvedBy,'BETPRO_GOVERNED_PIPELINE');
  assert.deepEqual(built.campaign.jobs.map(job=>job.channel),['TELEGRAM_FREE','TELEGRAM_PREMIUM']);
  assert.ok(built.campaign.jobs.every(job=>job.state==='GOVERNED_QUEUED'));
});

test('fails closed when any professional governance gate is absent',()=>{
  for(const [field,blocker] of [
    ['governanceApproved','GOVERNANCE_APPROVAL_REQUIRED'],
    ['bet365Verified','BET365_VERIFICATION_REQUIRED'],
    ['committeeApproved','COMMITTEE_APPROVAL_REQUIRED'],
    ['evidenceComplete','COMPLETE_EVIDENCE_REQUIRED'],
    ['professionalDescriptionApproved','PROFESSIONAL_DESCRIPTION_REQUIRED']
  ]){
    const built=buildMultichannelCampaign(governed({[field]:false}));
    assert.equal(built.ok,false,field);
    assert.ok(built.blockers.includes(blocker),field);
  }
});

test('publishes Telegram Free and persists a channel-specific audit result',async()=>{
  const env={LIVE_KV:memoryKv(),TELEGRAM_BOT_TOKEN:'test',BETPRO_TELEGRAM_FREE_CHAT_ID:'free-chat'};
  await enqueueMultichannelCampaign(env,governed({channels:['TELEGRAM_FREE'],content:{TELEGRAM_FREE:'Mensaje gratis profesional.'}}),{now:'2026-07-18T14:00:00.000Z'});
  const result=await processNextMultichannelJob(env,{
    now:'2026-07-18T14:01:00.000Z',
    fetchImpl:async(_url,options)=>{
      assert.deepEqual(JSON.parse(options.body),{chat_id:'free-chat',text:'Mensaje gratis profesional.',disable_web_page_preview:true});
      return {ok:true,status:200,json:async()=>({ok:true,result:{message_id:7,chat:{id:'free-chat'}}})};
    }
  });
  assert.equal(result.ok,true);
  assert.equal(result.job.channel,'TELEGRAM_FREE');
  assert.equal(result.job.state,'PUBLISHED');
  const queue=await listMultichannelCampaigns(env);
  assert.equal(queue.campaigns[0].jobs[0].result.messageId,7);
});

test('keeps X behind explicit human approval',()=>{
  const blocked=buildMultichannelCampaign(governed({channels:['X'],content:{X:'Mensaje X'},humanReviewApproved:false}));
  assert.equal(blocked.ok,false);
  assert.ok(blocked.blockers.includes('X_HUMAN_REVIEW_REQUIRED'));
});

test('rejects unsupported channels and missing channel content',()=>{
  const unsupported=buildMultichannelCampaign(governed({channels:['INSTAGRAM'],content:{INSTAGRAM:'x'}}));
  assert.equal(unsupported.ok,false);
  assert.ok(unsupported.blockers.includes('UNSUPPORTED_CHANNEL_INSTAGRAM'));
  const missing=buildMultichannelCampaign(governed({channels:['TELEGRAM_FREE'],content:{}}));
  assert.equal(missing.ok,false);
  assert.ok(missing.blockers.includes('CONTENT_REQUIRED_TELEGRAM_FREE'));
});
