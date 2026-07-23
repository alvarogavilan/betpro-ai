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

test('forced production scan retries transient failures and closes only on a verified Telegram receipt',async()=>{
  const {readBoundedForceState,recordBoundedForceAttempt}=await loadModule();
  const LIVE_KV=new MemoryKV();
  const env={LIVE_KV,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'scan-v1',BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS:'3'};
  const first=await readBoundedForceState(env);
  assert.equal(first.pending,true);
  const failed=await recordBoundedForceAttempt(env,first,{ok:false,skipped:false,runId:'run-1',metrics:{providerError:'Too many requests'}});
  assert.equal(failed.consumed,false);
  assert.equal(failed.pending,true);
  assert.equal(failed.status,'retry_pending');
  assert.equal(failed.attempts,1);
  const second=await readBoundedForceState(env);
  assert.equal(second.pending,true);
  assert.equal(second.attempts,1);
  const delivered=await recordBoundedForceAttempt(env,second,{ok:true,skipped:false,runId:'run-2',privateReviewHandoff:{reviewRequested:true,messageId:321,chatId:'private-chat'},privateReviewSummary:{verifiedReceipts:1}});
  assert.equal(delivered.consumed,true);
  assert.equal(delivered.status,'verified_receipt');
  const third=await readBoundedForceState(env);
  assert.equal(third.pending,false);
});

test('forced scan retries are bounded and exhaust without enabling an infinite quota loop',async()=>{
  const {readBoundedForceState,recordBoundedForceAttempt}=await loadModule();
  const LIVE_KV=new MemoryKV();
  const env={LIVE_KV,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'scan-v2',BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS:'3'};
  for(let attempt=1;attempt<=3;attempt+=1){
    const state=await readBoundedForceState(env);
    assert.equal(state.pending,true);
    const recorded=await recordBoundedForceAttempt(env,state,{ok:true,skipped:false,runId:`run-${attempt}`,privateReviewSummary:{verifiedReceipts:0,candidatesReceived:0,liveCandidatesReceived:0,failed:0}});
    assert.equal(recorded.attempts,attempt);
    assert.equal(recorded.status,attempt===3?'exhausted':'retry_pending');
  }
  const final=await readBoundedForceState(env);
  assert.equal(final.pending,false);
  assert.equal(final.attempts,3);
});

test('explicit administrative account recovery remains available but is not a governed scan prerequisite',async()=>{
  const {ensureBoundedAccountConsensus}=await loadModule();
  const calls=[];
  const result=await ensureBoundedAccountConsensus(
    {BETPRO_ODDS_API_IO_KEY:'configured'},
    {pending:true},
    async env=>{
      calls.push(env);
      return{ok:true,mutated:true,idempotent:false,target:'Unibet',mode:'ACCOUNT_SELECTED_THREE_BOOKMAKER',before:{bet365Selected:true,targetSelected:false,accountConsensusReady:false},after:{bet365Selected:true,targetSelected:true,accountConsensusReady:true}};
    }
  );
  assert.equal(calls.length,1);
  assert.equal(result.attempted,true);
  assert.equal(result.ok,true);
  assert.equal(result.mutated,true);
  assert.equal(result.accountConsensusReady,true);
  assert.equal(JSON.stringify(result).includes('BETPRO_ODDS_API_IO_KEY'),false);
});

test('administrative account recovery is skipped outside a pending bounded campaign',async()=>{
  const {ensureBoundedAccountConsensus}=await loadModule();
  let calls=0;
  const result=await ensureBoundedAccountConsensus({}, {pending:false}, async()=>{calls+=1;return{ok:true};});
  assert.equal(calls,0);
  assert.equal(result.attempted,false);
  assert.equal(result.ok,true);
  assert.equal(result.skipped,'FORCE_SCAN_NOT_PENDING');
});

test('administrative account recovery fails closed without leaking provider details',async()=>{
  const {ensureBoundedAccountConsensus}=await loadModule();
  const result=await ensureBoundedAccountConsensus({}, {pending:true}, async()=>{throw new Error('secret-provider-token');});
  assert.equal(result.attempted,true);
  assert.equal(result.ok,false);
  assert.equal(result.error,'BOOKMAKER_SELECTION_RECOVERY_FAILED');
  assert.equal(JSON.stringify(result).includes('secret-provider-token'),false);
});

test('governed forced scan executes active-peer acquisition without account mutation',async()=>{
  const {runBoundedGovernedFeed}=await loadModule();
  const LIVE_KV=new MemoryKV();
  const env={LIVE_KV,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'active-peer-v1',BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS:'3'};
  let providerCalls=0;
  const result=await runBoundedGovernedFeed({
    env,
    controller:{cron:'*/15 * * * *'},
    scheduledFeedOrchestrator:async input=>{providerCalls+=1;return{ok:true,skipped:false,source:input.source,metrics:{providerError:null}};}
  });
  assert.equal(providerCalls,1);
  assert.equal(result.bookmakerSelection.ok,true);
  assert.equal(result.bookmakerSelection.attempted,false);
  assert.equal(result.bookmakerSelection.mutated,false);
  assert.equal(result.bookmakerSelection.accountMutationRequired,false);
  assert.equal(result.bookmakerSelection.mode,'THE_ODDS_API_PEERS_PLUS_BET365_REFERENCE');
  assert.equal(result.forceOnce.attempts,1);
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

test('production config runs three bounded attempts for API-Football peer fallback v42',()=>{
  const config=fs.readFileSync('wrangler.toml','utf8');
  assert.match(config,/^BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION\s*=\s*"2026-07-24-api-football-peer-fallback-v42"$/m);
  assert.match(config,/^BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS\s*=\s*"3"$/m);
  assert.match(config,/^BETPRO_CRON_DRY_RUN\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_LIVE_SCAN_LIMIT\s*=\s*"20"$/m);
  assert.match(config,/^BETPRO_LIVE_BET365_QUERY_LIMIT\s*=\s*"8"$/m);
  assert.match(config,/^BETPRO_LIVE_PRIVATE_REVIEW_LIMIT\s*=\s*"8"$/m);
  assert.match(config,/^BETPRO_FEED_PROVIDER\s*=\s*"the-odds-api"$/m);
  assert.match(config,/^BETPRO_PROVIDER_API_FOOTBALL_DISABLED\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_MANUAL_PREMATCH_API_FOOTBALL_FALLBACK_ENABLED\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_THE_ODDS_API_REGIONS\s*=\s*"eu,uk"$/m);
  assert.match(config,/^BETPRO_THE_ODDS_API_BOOKMAKERS\s*=\s*""$/m);
  assert.match(config,/^BETPRO_THE_ODDS_API_MARKETS\s*=\s*"h2h"$/m);
  assert.match(config,/^BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS\s*=\s*"Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway"$/m);
  assert.match(config,/^BETPRO_ODDS_API_IO_LIVE_CONSENSUS_BOOKMAKERS\s*=\s*"Bet365,Winamax FR,Unibet,SingBet,William Hill,Betway"$/m);
  assert.match(config,/^crons\s*=\s*\["\*\/15 \* \* \* \*", "\* \* \* \* \*"\]$/m);
  assert.doesNotMatch(config,/BETPRO_(AUTOMATIC_BETTING|PAYMENTS)_ENABLED\s*=\s*"true"/);
});
