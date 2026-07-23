const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../../src/operations/manual-prematch-market-audit.js?audit=${sequence}`);}
async function loadRouter(){sequence+=1;return import(`../../src/runtime/worker-router.js?router=${sequence}`);}
async function loadPickLaneStatus(){sequence+=1;return import(`../../src/operations/pick-lane-operational-status.js?status=${sequence}`);}

function memoryStore(){
  const values=new Map();
  return{
    async get(key){return values.get(key)||null;},
    async put(key,value){values.set(key,value);},
    values
  };
}

function consensusPayload(updatedAt,id){
  const market=(home,draw,away)=>[{name:'ML',updatedAt,odds:[{home,draw,away}]}];
  return{id,updatedAt,bookmakers:{Bet365:market(2.2,3.2,3.4),'Winamax FR':market(2.18,3.25,3.45),Unibet:market(2.22,3.15,3.5)}};
}

function pendingState(nowMs,ids=['a','b']){
  const startsAt='2026-07-23T18:00:00.000Z';
  return{version:'betpro-manual-prematch-market-audit-v31',initialized:true,status:'pending',dateMadrid:'2026-07-23',startedAt:new Date(nowMs).toISOString(),updatedAt:new Date(nowMs).toISOString(),completedAt:null,catalog:ids.map(id=>({id,sport:'football',competition:id.toUpperCase(),startsAt,homeTeam:`Home ${id}`,awayTeam:`Away ${id}`,status:'scheduled',odds:[]})),cursor:0,acceptedEvents:[],failures:[],batches:[],rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:null,result:null};
}

test('manual audit batch examines every supplied event through one multi request',async()=>{
  const {VERSION,STATE_KEY,processBatch}=await loadAudit();
  assert.equal(VERSION,'betpro-manual-prematch-market-audit-v31');
  assert.equal(STATE_KEY,'operations:manual-prematch-market-audit:v31');
  const nowMs=Date.parse('2026-07-23T12:00:00.000Z');
  const state=pendingState(nowMs);
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,Unibet',BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE:'8',LIVE_KV:memoryStore()};
  let calls=0;
  const fetchImpl=async url=>{
    calls++;
    assert.equal(new URL(url).pathname,'/v3/odds/multi');
    return{ok:true,status:200,json:async()=>state.catalog.map(event=>consensusPayload(new Date(nowMs).toISOString(),event.id))};
  };
  const next=await processBatch(env,state,fetchImpl,nowMs);
  assert.equal(calls,1);
  assert.equal(next.cursor,2);
  assert.equal(next.status,'finalizing');
  assert.equal(next.acceptedEvents.length,2);
  assert.ok(next.acceptedEvents.every(event=>event.consensusMarket==='match_winner'));
  assert.equal(next.failures.length,0);
  assert.equal(next.batches.at(-1).providerRequests,1);
  assert.equal(next.batches.at(-1).requestMode,'batch_multi_bookmaker_consensus');
});

test('rate-limited multi request keeps the whole batch untouched for retry',async()=>{
  const {processBatch}=await loadAudit();
  const nowMs=Date.parse('2026-07-23T12:00:00.000Z');
  const state=pendingState(nowMs,['a','b','c']);
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,Unibet',BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE:'8',LIVE_KV:memoryStore()};
  let calls=0;
  const fetchImpl=async()=>{calls++;return{ok:false,status:429,json:async()=>({})};};
  const next=await processBatch(env,state,fetchImpl,nowMs);
  assert.equal(calls,1);
  assert.equal(next.status,'rate_limited');
  assert.equal(next.cursor,0);
  assert.equal(next.acceptedEvents.length,0);
  assert.equal(next.failures.length,0);
  assert.equal(next.batches.at(-1).advanced,0);
  assert.equal(next.batches.at(-1).retryingBatch,true);
});

test('manual audit public status is redacted and reports governed market coverage',async()=>{
  const {publicManualPrematchAuditStatus}=await loadAudit();
  const status=publicManualPrematchAuditStatus({status:'pending',dateMadrid:'2026-07-23',catalog:[{id:'private'}],cursor:0,acceptedEvents:[{id:'private',odds:[{market:'match_winner'},{market:'match_winner'},{market:'both_teams_to_score'}]}],failures:[{reason:'insufficient_bookmakers'}],batches:[]});
  assert.equal(status.version,'betpro-manual-prematch-market-audit-v31');
  assert.equal(status.progress.catalogEvents,1);
  assert.equal(status.progress.consensusEvents,1);
  assert.equal(status.marketCoverage.match_winner.events,1);
  assert.equal(status.marketCoverage.both_teams_to_score.events,1);
  assert.equal(status.failures.insufficient_bookmakers,1);
  assert.equal(JSON.stringify(status).includes('private'),false);
});

test('manual audit runtime remains prematch-only and authorization rejects unknown tokens',async()=>{
  const {manualAuditRuntimeEnv,manualAuditAuthorized,MANUAL_AUDIT_PATH,sha256Hex}=await loadRouter();
  const runtime=manualAuditRuntimeEnv({BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'v23'});
  assert.equal(runtime.BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION,'');
  assert.equal(runtime.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED,'false');
  assert.equal(runtime.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED,'false');
  assert.equal(await sha256Hex('test-token'),'6c5f447078d3e72139fb8deac8fe45c95f4f6c04d9f30b60e11c8824a4bc12b8');
  const invalid=new Request(`https://example.test${MANUAL_AUDIT_PATH}?token=wrong`);
  assert.equal(await manualAuditAuthorized(invalid),false);
});

test('dedicated one-minute audit cron is inert when disabled or already completed',async()=>{
  const {STATE_KEY}=await loadAudit();
  const {MANUAL_AUDIT_CRON,MANUAL_AUDIT_CRON_ENV,runScheduledManualPrematchAudit}=await loadRouter();
  assert.equal(MANUAL_AUDIT_CRON,'* * * * *');
  assert.equal(MANUAL_AUDIT_CRON_ENV,'BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED');
  const disabled=await runScheduledManualPrematchAudit({env:{},controller:{cron:MANUAL_AUDIT_CRON,scheduledTime:Date.parse('2026-07-23T12:16:00.000Z')},normalizeRuntimeEnv:()=>{}});
  assert.equal(disabled.skipped,true);
  assert.equal(disabled.reason,'manual_prematch_audit_cron_disabled');
  const kv=memoryStore();
  await kv.put(STATE_KEY,JSON.stringify({status:'completed'}));
  const completed=await runScheduledManualPrematchAudit({env:{LIVE_KV:kv,BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED:'true'},controller:{cron:MANUAL_AUDIT_CRON,scheduledTime:Date.parse('2026-07-23T12:16:00.000Z')},normalizeRuntimeEnv:()=>{}});
  assert.equal(completed.skipped,true);
  assert.equal(completed.reason,'manual_prematch_audit_completed');
});

test('manual audit yields quarter-hour slots to the governed production cycle',async()=>{
  const {manualAuditDefersToGovernedCron,runScheduledManualPrematchAudit}=await loadRouter();
  const quarterHour={cron:'* * * * *',scheduledTime:Date.parse('2026-07-23T12:15:00.000Z')};
  const nextMinute={cron:'* * * * *',scheduledTime:Date.parse('2026-07-23T12:16:00.000Z')};
  assert.equal(manualAuditDefersToGovernedCron(quarterHour),true);
  assert.equal(manualAuditDefersToGovernedCron(nextMinute),false);
  const deferred=await runScheduledManualPrematchAudit({env:{BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED:'true'},controller:quarterHour,normalizeRuntimeEnv:()=>{}});
  assert.equal(deferred.skipped,true);
  assert.equal(deferred.reason,'manual_prematch_audit_defers_to_governed_cron');
});

test('preflight failures are persisted so the audit cannot disappear from status',async()=>{
  const {STATE_KEY}=await loadAudit();
  const {runScheduledManualPrematchAudit}=await loadRouter();
  const kv=memoryStore();
  const result=await runScheduledManualPrematchAudit({
    env:{LIVE_KV:kv,BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED:'true'},
    controller:{cron:'* * * * *',scheduledTime:Date.parse('2026-07-23T12:16:00.000Z')},
    normalizeRuntimeEnv:()=>{},
    ensureSelection:async()=>({ok:false,error:'SELECTED_BOOKMAKERS_READ_FAILED',httpStatus:429})
  });
  assert.equal(result.ok,false);
  assert.equal(result.audit.version,'betpro-manual-prematch-market-audit-v31');
  assert.equal(result.audit.status,'rate_limited');
  assert.equal(result.audit.provider.preflightBlocker,'SELECTED_BOOKMAKERS_READ_FAILED');
  const persisted=JSON.parse(await kv.get(STATE_KEY));
  assert.equal(persisted.initialized,false);
  assert.equal(persisted.preflightBlocker,'SELECTED_BOOKMAKERS_READ_FAILED');
});

test('operational status exposes redacted v31 audit progress and changes its signature when a batch advances',async()=>{
  const [{STATE_KEY},{attachManualPrematchAudit,manualAuditLine,pickLaneOperationalSignature}]=await Promise.all([loadAudit(),loadPickLaneStatus()]);
  const store=memoryStore();
  const state=pendingState(Date.parse('2026-07-23T12:00:00.000Z'),Array.from({length:20},(_,index)=>`private-${index}`));
  state.cursor=8;
  state.acceptedEvents=[{id:'hidden',odds:[{market:'match_winner'}]}];
  state.failures=[{reason:'insufficient_bookmakers'}];
  state.batches=[{}];
  await store.put(STATE_KEY,JSON.stringify(state));
  const attached=await attachManualPrematchAudit({LIVE_KV:store},{prematch:{},live:{}});
  assert.equal(attached.manualPrematchAudit.version,'betpro-manual-prematch-market-audit-v31');
  assert.equal(attached.manualPrematchAudit.progress.catalogEvents,20);
  assert.equal(attached.manualPrematchAudit.progress.examined,8);
  assert.equal(attached.manualPrematchAudit.progress.remaining,12);
  assert.equal(JSON.stringify(attached.manualPrematchAudit).includes('private-'),false);
  assert.match(manualAuditLine(attached),/examinados 8/);
  assert.match(manualAuditLine(attached),/restantes 12/);
  const firstSignature=pickLaneOperationalSignature(attached);
  state.cursor=16;
  await store.put(STATE_KEY,JSON.stringify(state));
  const advanced=await attachManualPrematchAudit({LIVE_KV:store},{prematch:{},live:{}});
  assert.notEqual(pickLaneOperationalSignature(advanced),firstSignature);
});
