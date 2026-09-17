const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/worker-router.js?manual-governed-scan=${sequence}`);}
class MemoryKV{constructor(){this.map=new Map();}async get(key){return this.map.get(key)??null;}async put(key,value){this.map.set(key,value);}}

test('forced production scan retries transient failures and closes only on a verified Telegram receipt',async()=>{
  const {readBoundedForceState,recordBoundedForceAttempt}=await loadModule(),LIVE_KV=new MemoryKV(),env={LIVE_KV,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'scan-v1',BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS:'3'},first=await readBoundedForceState(env);
  const failed=await recordBoundedForceAttempt(env,first,{ok:false,skipped:false,runId:'run-1',metrics:{providerError:'Too many requests'}});assert.equal(failed.pending,true);assert.equal(failed.attempts,1);
  const delivered=await recordBoundedForceAttempt(env,await readBoundedForceState(env),{ok:true,skipped:false,runId:'run-2',privateReviewHandoff:{reviewRequested:true,messageId:321,chatId:'private-chat'},privateReviewSummary:{verifiedReceipts:1}});assert.equal(delivered.status,'verified_receipt');assert.equal((await readBoundedForceState(env)).pending,false);
});

test('forced scan retries remain bounded',async()=>{
  const {readBoundedForceState,recordBoundedForceAttempt}=await loadModule(),LIVE_KV=new MemoryKV(),env={LIVE_KV,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'scan-v2',BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS:'3'};
  for(let attempt=1;attempt<=3;attempt+=1){const state=await readBoundedForceState(env),recorded=await recordBoundedForceAttempt(env,state,{ok:true,skipped:false,runId:`run-${attempt}`,privateReviewSummary:{verifiedReceipts:0,candidatesReceived:0,liveCandidatesReceived:0,failed:0}});assert.equal(recorded.attempts,attempt);assert.equal(recorded.status,attempt===3?'exhausted':'retry_pending');}
  assert.equal((await readBoundedForceState(env)).pending,false);
});

test('administrative account recovery remains optional and redacted',async()=>{
  const {ensureBoundedAccountConsensus}=await loadModule(),calls=[];
  const result=await ensureBoundedAccountConsensus({BETPRO_ODDS_API_IO_KEY:'configured'},{pending:true},async env=>{calls.push(env);return{ok:true,mutated:true,target:'Unibet',mode:'ACCOUNT_SELECTED_THREE_BOOKMAKER',after:{bet365Selected:true,targetSelected:true,accountConsensusReady:true}};});
  assert.equal(calls.length,1);assert.equal(result.mutated,true);assert.equal(result.accountConsensusReady,true);assert.equal(JSON.stringify(result).includes('BETPRO_ODDS_API_IO_KEY'),false);
});

test('governed forced scan executes without account mutation',async()=>{
  const {runBoundedGovernedFeed}=await loadModule(),LIVE_KV=new MemoryKV(),env={LIVE_KV,BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'active-peer-v1',BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS:'3'};let calls=0;
  const result=await runBoundedGovernedFeed({env,controller:{cron:'*/15 * * * *'},scheduledFeedOrchestrator:async input=>{calls++;return{ok:true,skipped:false,source:input.source,metrics:{providerError:null}};}});
  assert.equal(calls,1);assert.equal(result.bookmakerSelection.attempted,false);assert.equal(result.bookmakerSelection.accountMutationRequired,false);assert.equal(result.forceOnce.attempts,1);
});

test('manual governed scan forces remote dry-run and redacts receipt identifiers',async()=>{
  const {handleManualGovernedPickScan,MANUAL_GOVERNED_SCAN_VERSION}=await loadModule(),captured=[];
  const scheduler=async input=>{captured.push(input);return{ok:true,skipped:false,runId:'manual-1',source:'remote',metrics:{eventsReceived:14,picksReadyForReview:2,providerError:null}};};
  const cycleRunner=async(orchestrator,env,controller)=>{const result=await orchestrator({env,controller});return{...result,privateReviewHandoff:{ok:true,reviewRequested:true,messageId:321,chatId:'private-chat'},privateReviewSummary:{candidatesReceived:2,verifiedReceipts:1},pickLaneOperational:{prematch:{candidates:2,verifiedReceipts:1}}};};
  const response=await handleManualGovernedPickScan(new Request('https://example.test/api/admin/picks/scan-now',{method:'POST',headers:{'content-type':'application/json','x-admin-token':'admin-secret'},body:JSON.stringify({confirmRemote:true})}),{BETPRO_ADMIN_TOKEN:'admin-secret'},scheduler,cycleRunner),body=await response.json();
  assert.equal(response.status,200);assert.equal(body.version,MANUAL_GOVERNED_SCAN_VERSION);assert.equal(captured[0].force,true);assert.equal(captured[0].dryRun,true);assert.equal(body.privateReview.messageReceiptPresent,true);assert.equal(Object.hasOwn(body.privateReview,'messageId'),false);assert.equal(JSON.stringify(body).includes('private-chat'),false);
});

test('manual governed scan requires authentication and explicit confirmation',async()=>{
  const {handleManualGovernedPickScan}=await loadModule(),scheduler=async()=>({ok:true});
  assert.equal((await handleManualGovernedPickScan(new Request('https://example.test/api/admin/picks/scan-now',{method:'POST',body:'{}'}),{BETPRO_ADMIN_TOKEN:'admin-secret'},scheduler)).status,401);
  assert.equal((await handleManualGovernedPickScan(new Request('https://example.test/api/admin/picks/scan-now',{method:'POST',headers:{'x-admin-token':'admin-secret','content-type':'application/json'},body:'{}'}),{BETPRO_ADMIN_TOKEN:'admin-secret'},scheduler)).status,409);
});

test('production config preserves the current bounded governed scan and both lanes',()=>{
  const config=fs.readFileSync('wrangler.toml','utf8');
  // Bumped (including its descriptive suffix, not just the trailing version number) on every
  // forced Cloudflare redeploy -- match only the leading ISO date shape common to every real
  // campaign marker, which would otherwise break this test on every future bump/rename.
  assert.match(config,/^BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION\s*=\s*"\d{4}-\d{2}-\d{2}-.+"$/m);
  assert.match(config,/^BETPRO_FORCE_GOVERNED_SCAN_MAX_ATTEMPTS\s*=\s*"3"$/m);
  assert.match(config,/^BETPRO_CRON_DRY_RUN\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_PRIVATE_REVIEW_AUTOMATION_ENABLED\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_PRIVATE_REVIEW_MAX_PER_CYCLE\s*=\s*"25"$/m);
  // 2026-09-03 (issue #837, owner-authorized Bet365-only policy): the manual API-Football
  // third-source fallback this flag controlled is now permanently disabled everywhere (see
  // apiFootballThirdSourceAttemptLimit() in odds-api-io-selected-consensus.js), so it's off here too.
  assert.match(config,/^BETPRO_MANUAL_PREMATCH_API_FOOTBALL_FALLBACK_ENABLED\s*=\s*"false"$/m);
  // Stable "true" since cb16789c (2026-08-11), well before and unaffected by the 2026-09-03
  // Bet365-only retirement and its 2026-09-10 owner-authorized reactivation (c3444388) --
  // exclusivity is enforced inside the audit's own code (bookmaker=Bet365 forced, peer discovery
  // permanently disabled), not by this cron flag. See tests/manual-prematch-next-24h-fallback.test.js.
  assert.match(config,/^BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED\s*=\s*"true"$/m);
  assert.match(config,/^BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED\s*=\s*"true"$/m);
  // 2026-09-05 (owner directive): PREMATCH re-enabled now that Bet365-only is globally live
  // (#1333) and the centralized API-Football daily-quota reservation (#1330) protects
  // LIVE/PREMATCH's combined 95% share from backfill consumption.
  assert.match(config,/^BETPRO_LIVE_SKIP_PREMATCH_FEED\s*=\s*"false"$/m);
  assert.match(config,/^BETPRO_THE_ODDS_API_MARKETS\s*=\s*"h2h,totals,btts,spreads"$/m);
  // 2026-09-05 (owner directive): the dedicated "7 * * * *" PREMATCH cron is restored -- confirmed
  // current by tests/api-football-quota-routing-v51.test.js and
  // tests/runtime/live-cron-cloudflare-alignment.test.js.
  assert.match(config,/^crons\s*=\s*\["\* \* \* \* \*", "10,25,40,55 \* \* \* \*", "7 \* \* \* \*", "3,8,13,18,23,28,33,38,43,48,53,58 \* \* \* \*"\]$/m);
  assert.doesNotMatch(config,/BETPRO_(AUTOMATIC_BETTING|PAYMENTS)_ENABLED\s*=\s*"true"/);
});