const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/worker-router.js?manual-governed-scan=${sequence}`);}
class MemoryKV{
  constructor(){this.map=new Map();}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

test('one-time production force bypasses cadence once and then is consumed',async()=>{
  const {feedOrchestratorInvocation,consumeOneTimeForcedScan}=await loadModule();
  const LIVE_KV=new MemoryKV();
  const env={LIVE_KV,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'scan-v1'};
  const first=await feedOrchestratorInvocation(env,{cron:'*/15 * * * *'});
  assert.equal(first.forceOnce.pending,true);
  assert.equal(first.args.source,'remote');
  assert.equal(first.args.force,true);
  assert.equal(first.args.dryRun,true);
  assert.equal(await consumeOneTimeForcedScan(env,first.forceOnce,{ok:true,skipped:false,runId:'run-1'}),true);
  const second=await feedOrchestratorInvocation(env,{cron:'*/15 * * * *'});
  assert.equal(second.forceOnce.pending,false);
  assert.equal(second.args.force,undefined);
  assert.equal(second.args.source,undefined);
});

test('manual governed scan forces remote acquisition and returns only receipt presence',async()=>{
  const {handleManualGovernedPickScan,MANUAL_GOVERNED_SCAN_VERSION}=await loadModule();
  const captured=[];
  const scheduler=async input=>{captured.push(input);return{ok:true,skipped:false,runId:'manual-1',source:'remote',metrics:{eventsReceived:14,picksReadyForReview:2,providerError:null}};};
  const cycleRunner=async(orchestrator,env,controller)=>{
    const result=await orchestrator({env,controller});
    return{...result,privateReviewHandoff:{ok:true,attempted:true,persisted:true,reviewRequested:true,messageId:321,chatId:'private-chat'},privateReviewSummary:{candidatesReceived:2,liveCandidatesReceived:0,attempted:2,reviewRequested:2,verifiedReceipts:1,failed:0,limit:12},pickLaneOperational:{version:'betpro-pick-lanes-status-v4',prematch:{candidates:2,verifiedReceipts:1},live:{attempted:true},combination:{attempted:true}}};
  };
  const request=new Request('https://example.test/api/admin/picks/scan-now',{method:'POST',headers:{'content-type':'application/json','x-admin-token':'admin-secret'},body:JSON.stringify({confirmRemote:true})});
  const response=await handleManualGovernedPickScan(request,{BETPRO_ADMIN_TOKEN:'admin-secret'},scheduler,cycleRunner);
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.version,MANUAL_GOVERNED_SCAN_VERSION);
  assert.equal(body.forced,true);
  assert.equal(captured.length,1);
  assert.equal(captured[0].source,'remote');
  assert.equal(captured[0].force,true);
  assert.equal(captured[0].dryRun,true);
  assert.equal(body.privateReview.reviewRequested,true);
  assert.equal(body.privateReview.messageReceiptPresent,true);
  assert.equal(body.privateReview.chatReceiptPresent,true);
  assert.equal(Object.hasOwn(body.privateReview,'messageId'),false);
  assert.equal(Object.hasOwn(body.privateReview,'chatId'),false);
  assert.equal(JSON.stringify(body).includes('private-chat'),false);
});

test('manual governed scan is authenticated and requires explicit remote confirmation',async()=>{
  const {handleManualGovernedPickScan}=await loadModule();
  const scheduler=async()=>({ok:true});
  const unauthorized=await handleManualGovernedPickScan(new Request('https://example.test/api/admin/picks/scan-now',{method:'POST',body:'{}'}),{BETPRO_ADMIN_TOKEN:'admin-secret'},scheduler);
  assert.equal(unauthorized.status,401);
  const unconfirmed=await handleManualGovernedPickScan(new Request('https://example.test/api/admin/picks/scan-now',{method:'POST',headers:{'x-admin-token':'admin-secret','content-type':'application/json'},body:'{}'}),{BETPRO_ADMIN_TOKEN:'admin-secret'},scheduler);
  assert.equal(unconfirmed.status,409);
});

test('production config removes the emergency annual cron and requests one fresh governed scan',()=>{
  const config=fs.readFileSync('wrangler.toml','utf8');
  assert.match(config,/^BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION\s*=\s*"2026-07-22-post-emergency-cleanup-v4"$/m);
  assert.match(config,/^BETPRO_CRON_DRY_RUN\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_FEED_PROVIDER\s*=\s*"the-odds-api"$/m);
  assert.match(config,/^BETPRO_PROVIDER_API_FOOTBALL_DISABLED\s*=\s*"true"$/m);
  assert.match(config,/^crons\s*=\s*\["\*\/15 \* \* \* \*"\]$/m);
  assert.doesNotMatch(config,/40 9 22 7 \*/);
  assert.doesNotMatch(config,/BETPRO_(AUTOMATIC_BETTING|PAYMENTS)_ENABLED\s*=\s*"true"/);
});
