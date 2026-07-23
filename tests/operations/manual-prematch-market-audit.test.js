const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../../src/operations/manual-prematch-market-audit.js?audit=${sequence}`);}
async function loadRouter(){sequence+=1;return import(`../../src/runtime/worker-router.js?router=${sequence}`);}
async function loadPickLaneStatus(){sequence+=1;return import(`../../src/operations/pick-lane-operational-status.js?status=${sequence}`);}

function memoryStore(){
  const values=new Map();
  return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},values};
}
function quote(bookmaker,selection,decimalOdd,updatedAt){return{bookmaker,market:'match_winner',family:'match_winner',period:'full_match',selection,decimalOdd,timestamp:updatedAt};}
function peerOdds(updatedAt){return[
  quote('Winamax FR','home',2.18,updatedAt),quote('Winamax FR','draw',3.25,updatedAt),quote('Winamax FR','away',3.45,updatedAt),
  quote('Unibet','home',2.22,updatedAt),quote('Unibet','draw',3.15,updatedAt),quote('Unibet','away',3.5,updatedAt)
];}
function bet365Payload(updatedAt,id){return{id,updatedAt,bookmakers:{Bet365:[{name:'ML',updatedAt,odds:[{home:2.2,draw:3.2,away:3.4}]}]}};}
function pendingState(nowMs,ids=['a','b']){
  const startsAt='2026-07-23T18:00:00.000Z',updatedAt=new Date(nowMs).toISOString();
  return{version:'betpro-manual-prematch-market-audit-v41',initialized:true,status:'pending',dateMadrid:'2026-07-23',startedAt:updatedAt,updatedAt,completedAt:null,catalog:ids.map(id=>({id,sport:'football',competition:id.toUpperCase(),startsAt,homeTeam:`Home ${id}`,awayTeam:`Away ${id}`,status:'scheduled',odds:peerOdds(updatedAt)})),cursor:0,acceptedEvents:[],failures:[],batches:[],rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:null,peerDiscovery:{catalogEvents:ids.length,activeEvents:ids.length,matchedEvents:ids.length,eventsWithNoCompletePeer:0,eventsWithOnePeer:0,eventsWithTwoPeers:ids.length,maxCompletePeers:2,blocker:null,nearestError:null,sportsScanned:2,sportsInside24h:2,oddsSportsRequested:1,successfulSports:1,competitionTargetedSports:1,overlappingSports:1,selectionMode:'exact_fixture_overlap',eventFailureReasons:{},oddsFailureReasons:{},sourceMode:'targeted_regions_h2h',regions:'eu,uk',markets:'h2h'},result:null};
}

test('manual audit batch merges targeted h2h peers with Bet365 using one reference-only request',async()=>{
  const {VERSION,STATE_KEY,processBatch}=await loadAudit();
  assert.equal(VERSION,'betpro-manual-prematch-market-audit-v41');
  assert.equal(STATE_KEY,'operations:manual-prematch-market-audit:v41');
  const nowMs=Date.parse('2026-07-23T12:00:00.000Z'),state=pendingState(nowMs);
  const env={BETPRO_ODDS_API_IO_KEY:'test-key',BETPRO_MANUAL_PREMATCH_AUDIT_BATCH_SIZE:'8',LIVE_KV:memoryStore()};
  let calls=0;
  const fetchImpl=async url=>{
    calls++;
    const parsed=new URL(url);
    assert.equal(parsed.pathname,'/v3/odds/multi');
    assert.equal(parsed.searchParams.get('bookmakers'),'Bet365');
    return{ok:true,status:200,json:async()=>state.catalog.map(event=>bet365Payload(new Date(nowMs).toISOString(),event.id))};
  };
  const next=await processBatch(env,state,fetchImpl,nowMs);
  assert.equal(calls,1);
  assert.equal(next.cursor,2);
  assert.equal(next.status,'finalizing');
  assert.equal(next.acceptedEvents.length,2);
  assert.ok(next.acceptedEvents.every(event=>event.consensusMarket==='match_winner'));
  assert.ok(next.acceptedEvents.every(event=>new Set(event.odds.map(row=>row.bookmaker)).size===3));
  assert.equal(next.failures.length,0);
  assert.equal(next.batches.at(-1).providerRequests,1);
  assert.equal(next.batches.at(-1).requestMode,'targeted_h2h_peers_plus_bet365_reference');
  assert.equal(next.batches.at(-1).peerReady,2);
});

test('events without two complete peers are rejected before spending a Bet365 request',async()=>{
  const {processBatch}=await loadAudit();
  const nowMs=Date.parse('2026-07-23T12:00:00.000Z'),state=pendingState(nowMs,['a','b']);
  state.catalog=state.catalog.map(event=>({...event,odds:event.odds.filter(row=>row.bookmaker==='Winamax FR')}));
  let calls=0;
  const next=await processBatch({BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:memoryStore()},state,async()=>{calls++;throw new Error('must_not_call');},nowMs);
  assert.equal(calls,0);
  assert.equal(next.cursor,2);
  assert.equal(next.status,'finalizing');
  assert.equal(next.acceptedEvents.length,0);
  assert.equal(next.failures.length,2);
  assert.ok(next.failures.every(item=>item.reason==='insufficient_peer_bookmakers'));
  assert.equal(next.batches.at(-1).peerReady,0);
  assert.equal(next.batches.at(-1).providerRequests,0);
});

test('rate-limited Bet365 reference request keeps the whole batch untouched',async()=>{
  const {processBatch}=await loadAudit();
  const nowMs=Date.parse('2026-07-23T12:00:00.000Z'),state=pendingState(nowMs,['a','b','c']);
  let calls=0;
  const next=await processBatch({BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:memoryStore()},state,async()=>{calls++;return{ok:false,status:429,json:async()=>({})};},nowMs);
  assert.equal(calls,1);
  assert.equal(next.status,'rate_limited');
  assert.equal(next.cursor,0);
  assert.equal(next.acceptedEvents.length,0);
  assert.equal(next.failures.length,0);
  assert.equal(next.batches.at(-1).advanced,0);
  assert.equal(next.batches.at(-1).retryingBatch,true);
});

test('active peer join preserves only exact governed fixture matches',async()=>{
  const {attachActivePeerOdds,completePeerBookmakerCount,peerCoverageSummary}=await loadAudit();
  const startsAt='2026-07-23T18:00:00.000Z',updatedAt='2026-07-23T12:00:00.000Z';
  const catalog=[{id:'bet365-id',competition:'Uruguay Primera Division',startsAt,homeTeam:'Montevideo City Torque FC',awayTeam:'Nacional de Montevideo'}];
  const active=[{id:'peer-id',competition:'Uruguay Primera Division',startsAt,homeTeam:'Montevideo City Torque',awayTeam:'Nacional de Montevideo',odds:peerOdds(updatedAt)}];
  const joined=attachActivePeerOdds(catalog,active);
  assert.equal(joined.length,1);
  assert.equal(joined[0].id,'bet365-id');
  assert.equal(joined[0].odds.length,6);
  assert.equal(completePeerBookmakerCount(joined[0]),2);
  assert.deepEqual(peerCoverageSummary(joined),{matchedEvents:1,eventsWithNoCompletePeer:0,eventsWithOnePeer:0,eventsWithTwoPeers:1,maxCompletePeers:2});
});

test('classifies peer provider acquisition blockers before scanning empty batches',async()=>{
  const {peerAcquisitionBlocker}=await loadAudit();
  assert.equal(peerAcquisitionBlocker({events:[],discovery:{oddsRequestFailures:[{error:'provider_http_429'}]}},null),'THE_ODDS_API_RATE_LIMITED');
  assert.equal(peerAcquisitionBlocker({events:[],discovery:{oddsRequestFailures:[{error:'provider_http_401'}]}},null),'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED');
  assert.equal(peerAcquisitionBlocker({events:[],discovery:{oddsRequestFailures:[{error:'provider_http_422'}]}},null),'THE_ODDS_API_REQUEST_REJECTED');
  assert.equal(peerAcquisitionBlocker({events:[],discovery:{}},null),'THE_ODDS_API_NO_ODDS_EVENTS');
  assert.equal(peerAcquisitionBlocker({events:[{}],discovery:{oddsRequestFailures:[{error:'provider_http_429'}]}},null),null);
});

test('public audit status exposes targeted provider blocker without candidate identity',async()=>{
  const {publicManualPrematchAuditStatus}=await loadAudit();
  const status=publicManualPrematchAuditStatus({status:'rate_limited',dateMadrid:'2026-07-23',catalog:[{id:'private'}],cursor:0,acceptedEvents:[],failures:[],batches:[],rateLimited:true,retryAt:'2026-07-23T12:15:00.000Z',peerDiscovery:{catalogEvents:1,activeEvents:0,matchedEvents:0,eventsWithTwoPeers:0,maxCompletePeers:0,blocker:'THE_ODDS_API_RATE_LIMITED',nearestError:'provider_http_429',sourceMode:'targeted_regions_h2h',regions:'eu,uk',markets:'h2h'} ,result:{nearestBlocker:'THE_ODDS_API_RATE_LIMITED'}});
  assert.equal(status.version,'betpro-manual-prematch-market-audit-v41');
  assert.equal(status.provider.peerSource,'the-odds-api-targeted-h2h');
  assert.equal(status.provider.preflightBlocker,'THE_ODDS_API_RATE_LIMITED');
  assert.equal(status.provider.referenceSource,'odds-api-io-bet365');
  assert.equal(status.provider.accountMutationRequired,false);
  assert.equal(status.result.nearestBlocker,'THE_ODDS_API_RATE_LIMITED');
  assert.equal(JSON.stringify(status).includes('private'),false);
});

test('manual audit runtime is prematch-only and clears fixed bookmakers',async()=>{
  const {manualAuditRuntimeEnv,manualAuditAuthorized,MANUAL_AUDIT_PATH,sha256Hex,activePeerConsensusReceipt}=await loadRouter();
  const runtime=manualAuditRuntimeEnv({BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'v23',BETPRO_THE_ODDS_API_BOOKMAKERS:'fixed'});
  assert.equal(runtime.BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION,'');
  assert.equal(runtime.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED,'false');
  assert.equal(runtime.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED,'false');
  assert.equal(runtime.BETPRO_THE_ODDS_API_BOOKMAKERS,'');
  const receipt=activePeerConsensusReceipt();
  assert.equal(receipt.ok,true);
  assert.equal(receipt.attempted,false);
  assert.equal(receipt.mutated,false);
  assert.equal(receipt.accountMutationRequired,false);
  assert.equal(receipt.mode,'THE_ODDS_API_PEERS_PLUS_BET365_REFERENCE');
  assert.equal(await sha256Hex('test-token'),'6c5f447078d3e72139fb8deac8fe45c95f4f6c04d9f30b60e11c8824a4bc12b8');
  assert.equal(await manualAuditAuthorized(new Request(`https://example.test${MANUAL_AUDIT_PATH}?token=wrong`)),false);
});

test('dedicated one-minute audit cron is inert when disabled or already completed',async()=>{
  const {STATE_KEY}=await loadAudit();
  const {MANUAL_AUDIT_CRON,MANUAL_AUDIT_CRON_ENV,runScheduledManualPrematchAudit}=await loadRouter();
  assert.equal(MANUAL_AUDIT_CRON,'* * * * *');
  assert.equal(MANUAL_AUDIT_CRON_ENV,'BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED');
  const disabled=await runScheduledManualPrematchAudit({env:{},controller:{cron:MANUAL_AUDIT_CRON,scheduledTime:Date.parse('2026-07-23T12:16:00.000Z')},normalizeRuntimeEnv:()=>{}});
  assert.equal(disabled.skipped,true);
  const kv=memoryStore();
  await kv.put(STATE_KEY,JSON.stringify({version:'betpro-manual-prematch-market-audit-v41',status:'completed'}));
  const completed=await runScheduledManualPrematchAudit({env:{LIVE_KV:kv,BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED:'true'},controller:{cron:MANUAL_AUDIT_CRON,scheduledTime:Date.parse('2026-07-23T12:16:00.000Z')},normalizeRuntimeEnv:()=>{}});
  assert.equal(completed.reason,'manual_prematch_audit_completed');
});

test('manual audit yields quarter-hour slots to governed production',async()=>{
  const {manualAuditDefersToGovernedCron,runScheduledManualPrematchAudit}=await loadRouter();
  const quarterHour={cron:'* * * * *',scheduledTime:Date.parse('2026-07-23T12:15:00.000Z')};
  assert.equal(manualAuditDefersToGovernedCron(quarterHour),true);
  const deferred=await runScheduledManualPrematchAudit({env:{BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED:'true'},controller:quarterHour,normalizeRuntimeEnv:()=>{}});
  assert.equal(deferred.reason,'manual_prematch_audit_defers_to_governed_cron');
});

test('operational status exposes redacted v41 peer progress and changes signature as it advances',async()=>{
  const [{STATE_KEY},{attachManualPrematchAudit,manualAuditLine,pickLaneOperationalSignature}]=await Promise.all([loadAudit(),loadPickLaneStatus()]);
  const store=memoryStore(),state=pendingState(Date.parse('2026-07-23T12:00:00.000Z'),Array.from({length:20},(_,index)=>`private-${index}`));
  state.cursor=8;state.acceptedEvents=[{id:'hidden',odds:[{market:'match_winner'}]}];state.failures=[{reason:'insufficient_peer_bookmakers'}];state.batches=[{}];
  await store.put(STATE_KEY,JSON.stringify(state));
  const attached=await attachManualPrematchAudit({LIVE_KV:store},{prematch:{},live:{}});
  assert.equal(attached.manualPrematchAudit.version,'betpro-manual-prematch-market-audit-v41');
  assert.equal(attached.manualPrematchAudit.progress.examined,8);
  assert.equal(JSON.stringify(attached.manualPrematchAudit).includes('private-'),false);
  assert.match(manualAuditLine(attached),/con 2\+ casas 20/);
  assert.match(manualAuditLine(attached),/examinados 8/);
  const firstSignature=pickLaneOperationalSignature(attached);
  state.cursor=16;state.peerDiscovery.eventsWithTwoPeers=19;await store.put(STATE_KEY,JSON.stringify(state));
  const advanced=await attachManualPrematchAudit({LIVE_KV:store},{prematch:{},live:{}});
  assert.notEqual(pickLaneOperationalSignature(advanced),firstSignature);
});
