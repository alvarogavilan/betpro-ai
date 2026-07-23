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

function consensusPayload(updatedAt){
  const market=(home,draw,away)=>[{name:'ML',updatedAt,odds:[{home,draw,away}]}];
  return{updatedAt,bookmakers:{Bet365:market(2.2,3.2,3.4),'Winamax FR':market(2.18,3.25,3.45),Unibet:market(2.22,3.15,3.5)}};
}

test('manual audit batch examines every supplied event and preserves three-bookmaker governed consensus',async()=>{
  const {processBatch}=await loadAudit();
  const nowMs=Date.parse('2026-07-23T12:00:00.000Z');
  const startsAt='2026-07-23T18:00:00.000Z';
  const state={version:'betpro-manual-prematch-market-audit-v25',status:'pending',dateMadrid:'2026-07-23',startedAt:new Date(nowMs).toISOString(),updatedAt:new Date(nowMs).toISOString(),completedAt:null,catalog:[
    {id:'a',sport:'football',competition:'A',startsAt,homeTeam:'Home A',awayTeam:'Away A',status:'scheduled',odds:[]},
    {id:'b',sport:'football',competition:'B',startsAt,homeTeam:'Home B',awayTeam:'Away B',status:'scheduled',odds:[]}
  ],cursor:0,acceptedEvents:[],failures:[],batches:[],rateLimited:false,capabilityBlocked:false,retryAt:null,result:null};
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',BETPRO_ODDS_API_IO_CONSENSUS_BOOKMAKERS:'Bet365,Winamax FR,Unibet',BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE:'8',LIVE_KV:memoryStore()};
  const fetchImpl=async()=>({ok:true,status:200,json:async()=>consensusPayload(new Date(nowMs).toISOString())});
  const next=await processBatch(env,state,fetchImpl,nowMs);
  assert.equal(next.cursor,2);
  assert.equal(next.status,'finalizing');
  assert.equal(next.acceptedEvents.length,2);
  assert.ok(next.acceptedEvents.every(event=>event.consensusMarket==='match_winner'));
  assert.equal(next.failures.length,0);
});

test('manual audit public status is redacted and reports governed market coverage',async()=>{
  const {publicManualPrematchAuditStatus}=await loadAudit();
  const status=publicManualPrematchAuditStatus({status:'pending',dateMadrid:'2026-07-23',catalog:[{id:'private'}],cursor:0,acceptedEvents:[{id:'private',odds:[{market:'match_winner'},{market:'match_winner'},{market:'both_teams_to_score'}]}],failures:[{reason:'insufficient_bookmakers'}],batches:[]});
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
  const disabled=await runScheduledManualPrematchAudit({env:{},controller:{cron:MANUAL_AUDIT_CRON},normalizeRuntimeEnv:()=>{}});
  assert.equal(disabled.skipped,true);
  assert.equal(disabled.reason,'manual_prematch_audit_cron_disabled');
  const kv=memoryStore();
  await kv.put(STATE_KEY,JSON.stringify({status:'completed'}));
  const completed=await runScheduledManualPrematchAudit({env:{LIVE_KV:kv,BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED:'true'},controller:{cron:MANUAL_AUDIT_CRON},normalizeRuntimeEnv:()=>{}});
  assert.equal(completed.skipped,true);
  assert.equal(completed.reason,'manual_prematch_audit_completed');
});

test('operational status exposes redacted manual prematch audit progress',async()=>{
  const [{STATE_KEY},{attachManualPrematchAudit,manualAuditLine,pickLaneOperationalSignature}]=await Promise.all([loadAudit(),loadPickLaneStatus()]);
  const store=memoryStore();
  await store.put(STATE_KEY,JSON.stringify({
    version:'betpro-manual-prematch-market-audit-v25',status:'pending',dateMadrid:'2026-07-23',startedAt:'2026-07-23T12:00:00.000Z',updatedAt:'2026-07-23T12:01:00.000Z',completedAt:null,
    catalog:Array.from({length:20},(_,index)=>({id:`private-${index}`})),cursor:8,acceptedEvents:[{id:'hidden',odds:[{market:'match_winner'}]}],failures:[{reason:'insufficient_bookmakers'}],batches:[{}],rateLimited:false,capabilityBlocked:false,retryAt:null,result:null
  }));
  const attached=await attachManualPrematchAudit({LIVE_KV:store},{prematch:{},live:{}});
  assert.equal(attached.manualPrematchAudit.progress.catalogEvents,20);
  assert.equal(attached.manualPrematchAudit.progress.examined,8);
  assert.equal(attached.manualPrematchAudit.progress.remaining,12);
  assert.equal(JSON.stringify(attached.manualPrematchAudit).includes('private-'),false);
  assert.match(manualAuditLine(attached),/examinados 8/);
  assert.match(manualAuditLine(attached),/restantes 12/);
  const firstSignature=pickLaneOperationalSignature(attached);
  const advancedState=JSON.parse(await store.get(STATE_KEY));
  advancedState.cursor=16;
  await store.put(STATE_KEY,JSON.stringify(advancedState));
  const advanced=await attachManualPrematchAudit({LIVE_KV:store},{prematch:{},live:{}});
  assert.notEqual(pickLaneOperationalSignature(advanced),firstSignature);
});
