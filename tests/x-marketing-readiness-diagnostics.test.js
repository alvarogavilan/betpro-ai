import test from 'node:test';
import assert from 'node:assert/strict';
import { buildXReadinessDiagnostics } from '../src/marketing/x-readiness-diagnostics.js';
import { xMarketingReadiness } from '../src/operations/x-marketing-admin.js';

class MemoryKV{constructor(entries={}){this.map=new Map(Object.entries(entries));}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}
const QUEUE_KEY='betpro:marketing:x:queue:v1';
const ERROR_KEY='betpro:marketing:x:errors:v1';
const NOW=Date.parse('2026-07-20T21:30:00.000Z');

test('summarizes controlled X queue states, due posts and recent errors',()=>{
  const queue=[
    {id:'review-1',state:'PENDING_HUMAN_REVIEW',evidenceReference:'e-1',createdAt:'2026-07-20T20:30:00.000Z'},
    {id:'due-1',state:'APPROVED_QUEUED',humanReviewApproved:true,approvedBy:'Alvaro',approvalReference:'a-1',evidenceReference:'e-2',scheduledFor:'2026-07-20T21:00:00.000Z',createdAt:'2026-07-20T20:40:00.000Z'},
    {id:'future-1',state:'APPROVED_QUEUED',humanReviewApproved:true,approvedBy:'Alvaro',approvalReference:'a-2',evidenceReference:'e-3',scheduledFor:'2026-07-20T22:00:00.000Z',createdAt:'2026-07-20T21:00:00.000Z'},
    {id:'failed-1',state:'FAILED',evidenceReference:'e-4',createdAt:'2026-07-20T20:00:00.000Z'}
  ];
  const errors=[{postId:'failed-1',attempt:3,occurredAt:'2026-07-20T21:20:00.000Z',result:{blockers:['X_API_ERROR'],error:'provider rejected request'}}];
  const result=buildXReadinessDiagnostics(queue,errors,NOW);
  assert.equal(result.queueDepth,4);assert.equal(result.states.PENDING_HUMAN_REVIEW,1);assert.equal(result.states.APPROVED_QUEUED,2);assert.equal(result.states.FAILED,1);assert.equal(result.dueApproved,1);assert.equal(result.scheduledFuture,1);assert.equal(result.pendingHumanReview,1);assert.equal(result.oldestPendingAgeMinutes,60);assert.equal(result.lastError.postId,'failed-1');assert.equal(result.lastError.ageMinutes,10);assert.equal(result.controlledPublishingReady,true);assert.deepEqual(result.blockers,[]);assert.equal(result.safety.externalEffectsExecuted,false);
});

test('accepts complete automatic-policy audit without inventing a human approver',()=>{
  const queue=[{id:'auto-1',state:'APPROVED_QUEUED',approvalMode:'AUTOMATIC_POLICY',automaticPolicyApproved:true,automaticPolicyReference:'betpro-x-automatic-policy:v1:2026-07-20',humanReviewApproved:false,evidenceReference:'betpro-bible:market-value-discipline:v1',scheduledFor:'2026-07-20T21:00:00.000Z',createdAt:'2026-07-20T20:55:00.000Z'}];
  const result=buildXReadinessDiagnostics(queue,[],NOW);
  assert.deepEqual(result.approvalGaps,[]);
  assert.equal(result.controlledPublishingReady,true);
  assert.equal(result.safety.pickHumanApprovalRequired,true);
});

test('blocks readiness when approved posts lack approval audit, evidence or publication attribution',async()=>{
  const queue=[
    {id:'approval-gap',state:'APPROVED_QUEUED',humanReviewApproved:true,approvedBy:'',approvalReference:'',evidenceReference:'e-1',scheduledFor:'2026-07-20T21:00:00.000Z'},
    {id:'evidence-gap',state:'PENDING_HUMAN_REVIEW',evidenceReference:''},
    {id:'attribution-gap',state:'PUBLISHED',humanReviewApproved:true,approvedBy:'Alvaro',approvalReference:'a-3',evidenceReference:'e-3',result:{}}
  ];
  const kv=new MemoryKV({[QUEUE_KEY]:JSON.stringify(queue),[ERROR_KEY]:'[]'});
  const result=await xMarketingReadiness({BETPRO_X_CONSUMER_KEY:'x',BETPRO_X_CONSUMER_SECRET:'x',BETPRO_X_ACCESS_TOKEN:'x',BETPRO_X_ACCESS_TOKEN_SECRET:'x',BETPRO_X_MARKETING_QUEUE_ENABLED:'true',BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true',MARKETING_KV:kv});
  assert.equal(result.ready,false);assert.equal(result.diagnostics.controlledPublishingReady,false);assert.deepEqual(result.diagnostics.approvalGaps,['approval-gap']);assert.deepEqual(result.diagnostics.evidenceGaps,['evidence-gap']);assert.deepEqual(result.diagnostics.attributionGaps,['attribution-gap']);for(const blocker of ['X_APPROVAL_AUDIT_GAPS','X_EVIDENCE_REFERENCE_GAPS','X_PUBLISHED_ATTRIBUTION_GAPS'])assert.ok(result.blockers.includes(blocker));assert.equal(result.safety.publishes,false);assert.equal(result.safety.testsCredentials,false);
});

test('returns ready only when infrastructure, automatic policy and queue governance are complete',async()=>{
  const queue=[{id:'ready-1',state:'APPROVED_QUEUED',humanReviewApproved:true,approvedBy:'Alvaro',approvalReference:'approval-1',evidenceReference:'evidence-1',scheduledFor:'2026-07-20T22:00:00.000Z',createdAt:'2026-07-20T21:00:00.000Z'}];
  const kv=new MemoryKV({[QUEUE_KEY]:JSON.stringify(queue),[ERROR_KEY]:'[]'});
  const result=await xMarketingReadiness({BETPRO_X_CONSUMER_KEY:'x',BETPRO_X_CONSUMER_SECRET:'x',BETPRO_X_ACCESS_TOKEN:'x',BETPRO_X_ACCESS_TOKEN_SECRET:'x',BETPRO_X_MARKETING_QUEUE_ENABLED:'true',BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true',LIVE_KV:kv});
  assert.equal(result.ready,true);assert.deepEqual(result.blockers,[]);assert.equal(result.diagnostics.scheduledFuture,1);assert.equal(result.diagnostics.controlledPublishingReady,true);assert.equal(result.policy.pickAutomaticPublishing,false);
});