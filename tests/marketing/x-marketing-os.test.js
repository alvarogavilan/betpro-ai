import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarketingPost, enqueueMarketingPost, listMarketingErrors, listMarketingQueue, processMarketingQueue, scheduleAutomaticGrowthPost } from '../../src/marketing/x-marketing-os.js';

function memoryKv(){const values=new Map();return{async get(key){return values.get(key)??null;},async put(key,value){values.set(key,value);}};}
const credentials={BETPRO_X_CONSUMER_KEY:'x-consumer',BETPRO_X_CONSUMER_SECRET:'x-secret',BETPRO_X_ACCESS_TOKEN:'x-access',BETPRO_X_ACCESS_TOKEN_SECRET:'x-access-secret'};
const approved=(overrides={})=>({kind:'PICK',content:'Pick revisado: ejemplo trazable.',evidenceReference:'shadow-record-1',approvalReference:'approval-1',approvedBy:'CEO',humanReviewApproved:true,...overrides});
const automaticEnv=(overrides={})=>({LIVE_KV:memoryKv(),...credentials,BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true',BETPRO_X_MARKETING_QUEUE_ENABLED:'true',...overrides});

test('builds supported match, goal, odds, pick, thread, image and insight queue records',()=>{
  for(const kind of ['MATCH','GOAL','ODDS','PICK','IMAGE','INSIGHT']){const result=buildMarketingPost(approved({kind}));assert.equal(result.ok,true);assert.equal(result.post.kind,kind);assert.equal(result.post.state,'APPROVED_QUEUED');}
  const thread=buildMarketingPost(approved({kind:'THREAD',content:'',parts:['Parte 1','Parte 2']}));assert.equal(thread.ok,true);assert.equal(thread.post.parts.length,2);
});

test('keeps unapproved content pending human review instead of publishing automatically',async()=>{
  const env={LIVE_KV:memoryKv(),...credentials};
  const queued=await enqueueMarketingPost(env,approved({humanReviewApproved:false,approvalReference:'',approvedBy:''}),{now:'2026-07-18T12:00:00.000Z'});
  assert.equal(queued.ok,true);assert.equal(queued.queued.state,'PENDING_HUMAN_REVIEW');
  const processed=await processMarketingQueue(env,{now:'2026-07-18T12:01:00.000Z',fetchImpl:async()=>{throw new Error('must not publish');}});assert.equal(processed.processed,false);
});

test('publishes one approved queued post and persists the audit result',async()=>{
  const env={LIVE_KV:memoryKv(),...credentials};await enqueueMarketingPost(env,approved(),{now:'2026-07-18T12:00:00.000Z'});
  const result=await processMarketingQueue(env,{now:'2026-07-18T12:01:00.000Z',nonce:'nonce',timestamp:'1784376000',fetchImpl:async(_url,options)=>{assert.deepEqual(JSON.parse(options.body),{text:'Pick revisado: ejemplo trazable.'});return{ok:true,status:201,json:async()=>({data:{id:'post-1'}})};}});
  assert.equal(result.ok,true);assert.equal(result.post.state,'PUBLISHED');assert.equal(result.post.externalEffectsExecuted,true);const queue=await listMarketingQueue(env);assert.equal(queue.queue[0].result.postId,'post-1');
});

test('publishes automatic threads as ordered replies',async()=>{
  const env={LIVE_KV:memoryKv(),...credentials};await enqueueMarketingPost(env,approved({kind:'THREAD',content:'',parts:['Inicio','Continuación']}),{now:'2026-07-18T12:00:00.000Z'});
  const bodies=[];let call=0;const result=await processMarketingQueue(env,{now:'2026-07-18T12:01:00.000Z',nonce:'nonce',timestamp:'1784376000',fetchImpl:async(_url,options)=>{bodies.push(JSON.parse(options.body));call+=1;return{ok:true,status:201,json:async()=>({data:{id:`thread-${call}`}})};}});
  assert.equal(result.ok,true);assert.deepEqual(bodies,[{text:'Inicio'},{text:'Continuación',reply:{in_reply_to_tweet_id:'thread-1'}}]);
});

test('requeues transient failures, stops at max attempts and records errors',async()=>{
  const env={LIVE_KV:memoryKv(),...credentials};await enqueueMarketingPost(env,approved({maxAttempts:2}),{now:'2026-07-18T12:00:00.000Z'});const failingFetch=async()=>({ok:false,status:429,json:async()=>({title:'rate limited'})});
  const first=await processMarketingQueue(env,{now:'2026-07-18T12:01:00.000Z',fetchImpl:failingFetch});assert.equal(first.post.state,'APPROVED_QUEUED');const second=await processMarketingQueue(env,{now:'2026-07-18T12:02:00.000Z',fetchImpl:failingFetch});assert.equal(second.post.state,'FAILED');const errors=await listMarketingErrors(env);assert.equal(errors.errors.length,2);assert.equal(errors.errors[1].attempt,2);
});

test('automatic policy publishes evidence-backed insight without inventing human approval',async()=>{
  const env=automaticEnv();
  const queued=await enqueueMarketingPost(env,{kind:'INSIGHT',content:'El Value exige comparar precio y probabilidad.',evidenceReference:'betpro-bible:value:v1',automaticPolicyRequested:true},{now:'2026-07-20T07:00:00.000Z'});
  assert.equal(queued.ok,true);assert.equal(queued.queued.approvalMode,'AUTOMATIC_POLICY');assert.equal(queued.queued.humanReviewApproved,false);assert.equal(queued.queued.approvedBy,null);
  const result=await processMarketingQueue(env,{now:'2026-07-20T07:01:00.000Z',nonce:'n',timestamp:'1784530800',fetchImpl:async()=>({ok:true,status:201,json:async()=>({data:{id:'auto-1'}})})});
  assert.equal(result.ok,true);assert.equal(result.result.approvalMode,'AUTOMATIC_POLICY');assert.equal(result.post.result.postId,'auto-1');
});

test('automatic policy rejects picks, deceptive claims and disabled operation',async()=>{
  const env=automaticEnv();
  const pick=await enqueueMarketingPost(env,{kind:'PICK',content:'Pick automático.',evidenceReference:'e-1',automaticPolicyRequested:true},{now:'2026-07-20T07:00:00.000Z'});assert.ok(pick.blockers.includes('X_AUTOMATIC_KIND_NOT_ALLOWED'));
  const claim=await enqueueMarketingPost(env,{kind:'INSIGHT',content:'Ganancia garantizada y sin riesgo.',evidenceReference:'e-2',automaticPolicyRequested:true},{now:'2026-07-20T07:00:00.000Z'});assert.ok(claim.blockers.includes('X_PROHIBITED_MARKETING_CLAIM'));
  const disabled=await enqueueMarketingPost({...env,BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'false'},{kind:'INSIGHT',content:'Método trazable.',evidenceReference:'e-3',automaticPolicyRequested:true},{now:'2026-07-20T07:00:00.000Z'});assert.ok(disabled.blockers.includes('X_AUTOMATIC_POLICY_DISABLED'));
});

test('automatic growth scheduler is idempotent, spaced and capped by Madrid day',async()=>{
  const env=automaticEnv({BETPRO_X_AUTOMATIC_DAILY_LIMIT:'2',BETPRO_X_AUTOMATIC_MIN_SPACING_MINUTES:'90'});
  const first=await scheduleAutomaticGrowthPost(env,{now:'2026-07-20T07:05:00.000Z'});assert.equal(first.scheduled,true);assert.equal(first.slot,9);
  const duplicate=await scheduleAutomaticGrowthPost(env,{now:'2026-07-20T07:10:00.000Z'});assert.equal(duplicate.idempotent,true);
  const second=await scheduleAutomaticGrowthPost(env,{now:'2026-07-20T11:05:00.000Z'});assert.equal(second.scheduled,true);assert.equal(second.slot,13);
  const capped=await scheduleAutomaticGrowthPost(env,{now:'2026-07-20T16:05:00.000Z'});assert.equal(capped.ok,false);assert.ok(capped.blockers.includes('X_AUTOMATIC_DAILY_LIMIT_REACHED'));
});