import test from 'node:test';
import assert from 'node:assert/strict';
import { validateXPublication } from '../../src/marketing/x-controlled-publisher.js';
import { automaticTemplateFor, enqueueMarketingPost, hashtagsForContent, listMarketingQueue, processMarketingQueue, scheduleAutomaticGrowthPost } from '../../src/marketing/x-marketing-os.js';
import { xMarketingReadiness } from '../../src/operations/x-marketing-admin.js';

function memoryKv(){const values=new Map();return{async get(key){return values.get(key)??null;},async put(key,value){values.set(key,value);}};}
const oauth={BETPRO_X_CONSUMER_KEY:'cred-a',BETPRO_X_CONSUMER_SECRET:'cred-b',BETPRO_X_ACCESS_TOKEN:'cred-c',BETPRO_X_ACCESS_TOKEN_SECRET:'cred-d'};
function env(extra={}){return{LIVE_KV:memoryKv(),...oauth,BETPRO_X_MARKETING_QUEUE_ENABLED:'true',BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'true',...extra};}

test('automatic policy validates evidence-backed insight without fake human approval',()=>{
  const result=validateXPublication({state:'PENDING_AUTOMATIC_POLICY',content:'El Value compara precio y probabilidad.',automaticPolicyApproved:true,automaticPolicyReference:'betpro-x-automatic-policy:v1:2026-07-20',evidenceReference:'betpro-bible:value:v1',externalEffectsExecuted:false},env());
  assert.equal(result.ok,true);
  assert.equal(result.approvalMode,'AUTOMATIC_POLICY');
});

test('automatic policy excludes picks and deceptive guaranteed claims',async()=>{
  const environment=env();
  const pick=await enqueueMarketingPost(environment,{kind:'PICK',content:'Pick automático.',evidenceReference:'evidence:pick',automaticPolicyRequested:true},{now:'2026-07-20T07:00:00.000Z'});
  assert.ok(pick.blockers.includes('X_AUTOMATIC_KIND_NOT_ALLOWED'));
  const deceptive=await enqueueMarketingPost(environment,{kind:'INSIGHT',content:'Ganancia garantizada y sin riesgo.',evidenceReference:'evidence:claim',automaticPolicyRequested:true},{now:'2026-07-20T07:00:00.000Z'});
  assert.ok(deceptive.blockers.includes('X_PROHIBITED_MARKETING_CLAIM'));
});

test('automatic scheduler is Madrid-day idempotent and publishes through the real queue contract',async()=>{
  const environment=env({BETPRO_X_AUTOMATIC_DAILY_LIMIT:'2',BETPRO_X_AUTOMATIC_MIN_SPACING_MINUTES:'90'});
  const first=await scheduleAutomaticGrowthPost(environment,{now:'2026-07-20T07:05:00.000Z'});
  assert.equal(first.scheduled,true);
  assert.equal(first.slot,9);
  const duplicate=await scheduleAutomaticGrowthPost(environment,{now:'2026-07-20T07:10:00.000Z'});
  assert.equal(duplicate.idempotent,true);
  const queued=await listMarketingQueue(environment);
  assert.equal(queued.queue.length,1);
  assert.equal(queued.queue[0].approvalMode,'AUTOMATIC_POLICY');
  assert.equal(queued.queue[0].humanReviewApproved,false);
  const published=await processMarketingQueue(environment,{now:'2026-07-20T07:11:00.000Z',nonce:'nonce',timestamp:'1784531460',fetchImpl:async(_url,options)=>{assert.match(JSON.parse(options.body).text,/cuota baja/i);return{ok:true,status:201,json:async()=>({data:{id:'x-post-1'}})};}});
  assert.equal(published.ok,true);
  assert.equal(published.result.approvalMode,'AUTOMATIC_POLICY');
  assert.equal(published.result.postId,'x-post-1');
});

test('readiness reports automatic blockers separately from the existing human queue',async()=>{
  const environment={LIVE_KV:memoryKv(),...oauth,BETPRO_X_MARKETING_QUEUE_ENABLED:'true',BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED:'false'};
  const readiness=await xMarketingReadiness(environment,{nowMs:Date.parse('2026-07-20T21:30:00.000Z')});
  assert.equal(readiness.ready,true);
  assert.equal(readiness.automaticReadiness.ready,false);
  assert.deepEqual(readiness.automaticReadiness.blockers,['X_AUTOMATIC_POLICY_DISABLED']);
  assert.equal(readiness.policy.pickAutomaticPublishing,false);
});

test('automatic content uses two relevant hashtags and contains no multibook language',()=>{
  assert.deepEqual(hashtagsForContent('Análisis LIVE minuto 32'),['#FutbolEnDirecto','#BetProAI']);
  assert.deepEqual(hashtagsForContent('Cuota Bet365 y Value'),['#ApuestasDeportivas','#BetProAI']);
  const template=automaticTemplateFor('2026-07-20T16:05:00.000Z',18,{});
  assert.match(template.content,/#FutbolEnDirecto/);
  assert.match(template.content,/#BetProAI/);
  assert.equal((template.content.match(/#[A-Za-z0-9_]+/g)||[]).length,2);
  assert.doesNotMatch(template.content,/comparar operadores|consenso de (?:bookmakers|casas)/i);
});

test('blocks multibook marketing language globally',async()=>{
  const environment=env();
  const result=await enqueueMarketingPost(environment,{kind:'INSIGHT',content:'Vamos a comparar operadores antes de publicar.',evidenceReference:'test:forbidden',automaticPolicyRequested:true},{now:'2026-07-20T07:00:00.000Z'});
  assert.equal(result.ok,false);
  assert.ok(result.blockers.includes('X_MULTIBOOK_LANGUAGE_PROHIBITED'));
  const consensus=await enqueueMarketingPost(environment,{kind:'INSIGHT',content:'La señal depende del consenso de mercado.',evidenceReference:'test:forbidden',automaticPolicyRequested:true},{now:'2026-07-20T07:01:00.000Z'});
  assert.equal(consensus.ok,false);
  assert.ok(consensus.blockers.includes('X_MULTIBOOK_LANGUAGE_PROHIBITED'));
});

test('publishes a human-approved reply to an external post and never auto-approves replies',async()=>{
  const environment=env();
  const pending=await enqueueMarketingPost(environment,{kind:'REPLY',content:'El dato clave es el ritmo de tiros a puerta, siempre con muestra y contexto.',replyToPostId:'tweet-123',sourcePostUrl:'https://x.com/example/status/tweet-123',sourceAuthor:'example',interactionReason:'APORTA_DATO_REAL',evidenceReference:'betpro:warehouse:team-context'});
  assert.equal(pending.ok,true);
  assert.equal(pending.queued.state,'PENDING_HUMAN_REVIEW');
  assert.equal((await processMarketingQueue(environment,{fetchImpl:async()=>{throw new Error('must not publish');}})).processed,false);

  const approved=await enqueueMarketingPost(environment,{kind:'REPLY',content:'Bet365 aporta el precio; la estimación nace del análisis deportivo.',replyToPostId:'tweet-456',sourcePostUrl:'https://x.com/example/status/tweet-456',sourceAuthor:'example',interactionReason:'ACLARA_METODO',evidenceReference:'betpro:bible:bet365-only',humanReviewApproved:true,approvedBy:'CEO',approvalReference:'approval-reply-1'},{now:'2026-07-20T12:00:00.000Z'});
  assert.equal(approved.ok,true);
  let body=null;
  const published=await processMarketingQueue(environment,{now:'2026-07-20T12:01:00.000Z',nonce:'nonce',timestamp:'1784548860',fetchImpl:async(_url,options)=>{body=JSON.parse(options.body);return{ok:true,status:201,json:async()=>({data:{id:'reply-1'}})};}});
  assert.equal(published.ok,true);
  assert.deepEqual(body,{text:'Bet365 aporta el precio; la estimación nace del análisis deportivo.',reply:{in_reply_to_tweet_id:'tweet-456'}});
  assert.equal(published.result.replyToPostId,'tweet-456');
});
