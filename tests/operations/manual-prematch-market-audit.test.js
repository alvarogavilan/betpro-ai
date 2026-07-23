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
function onePeerOdds(bookmaker,updatedAt){return[
  quote(bookmaker,'home',2.18,updatedAt),quote(bookmaker,'draw',3.25,updatedAt),quote(bookmaker,'away',3.45,updatedAt)
];}
function peerOdds(updatedAt){return[...onePeerOdds('Winamax FR',updatedAt),...onePeerOdds('Unibet',updatedAt)];}
function bet365Payload(updatedAt,id){return{id,updatedAt,bookmakers:{Bet365:[{name:'ML',updatedAt,odds:[{home:2.2,draw:3.2,away:3.4}]}]}};}
function pendingState(nowMs,ids=['a','b']){
  const startsAt='2026-07-24T18:00:00.000Z',updatedAt=new Date(nowMs).toISOString();
  return{version:'betpro-manual-prematch-market-audit-v42',initialized:true,status:'pending',dateMadrid:'2026-07-24',windowStartsAt:updatedAt,windowEndsAt:'2026-07-25T12:00:00.000Z',startedAt:updatedAt,updatedAt,completedAt:null,catalog:ids.map(id=>({id,sport:'football',competition:id.toUpperCase(),startsAt,homeTeam:`Home ${id}`,awayTeam:`Away ${id}`,status:'scheduled',odds:peerOdds(updatedAt)})),cursor:0,acceptedEvents:[],failures:[],batches:[],rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:null,peerDiscovery:{catalogEvents:ids.length,activeEvents:ids.length,theOddsApiEvents:ids.length,apiFootballEvents:0,apiFootballError:null,matchedEvents:ids.length,eventsWithNoCompletePeer:0,eventsWithOnePeer:0,eventsWithTwoPeers:ids.length,maxCompletePeers:2,blocker:null,nearestError:null,sportsScanned:2,sportsInside24h:2,oddsSportsRequested:1,successfulSports:1,competitionTargetedSports:1,overlappingSports:1,selectionMode:'exact_fixture_overlap',eventFailureReasons:{},oddsFailureReasons:{},sourceMode:'the-odds-api-plus-api-football-peers',regions:'eu,uk',markets:'h2h'},result:null};
}

test('manual audit batch adds Bet365 to events already carrying two complete peers',async()=>{
  const {VERSION,STATE_KEY,processBatch}=await loadAudit();
  assert.equal(VERSION,'betpro-manual-prematch-market-audit-v42');
  assert.equal(STATE_KEY,'operations:manual-prematch-market-audit:v42');
  const nowMs=Date.parse('2026-07-24T12:00:00.000Z'),state=pendingState(nowMs);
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
  assert.equal(next.batches.at(-1).requestMode,'mixed_peer_consensus');
  assert.equal(next.batches.at(-1).referenceReady,2);
  assert.equal(next.batches.at(-1).fallbackNeeded,0);
});

test('rate-limited Bet365 reference request keeps the whole batch untouched',async()=>{
  const {processBatch}=await loadAudit();
  const nowMs=Date.parse('2026-07-24T12:00:00.000Z'),state=pendingState(nowMs,['a','b','c']);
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

test('peer join merges complete bookmakers from distinct real providers for the exact same fixture',async()=>{
  const {attachActivePeerOdds,completePeerBookmakerCount,peerCoverageSummary}=await loadAudit();
  const startsAt='2026-07-24T18:00:00.000Z',updatedAt='2026-07-24T12:00:00.000Z';
  const catalog=[{id:'bet365-id',competition:'Uruguay Primera Division',startsAt,homeTeam:'Montevideo City Torque FC',awayTeam:'Nacional de Montevideo'}];
  const active=[
    {id:'the-odds-api-id',competition:'Uruguay Primera Division',startsAt,homeTeam:'Montevideo City Torque',awayTeam:'Nacional de Montevideo',odds:onePeerOdds('The Odds Peer',updatedAt)},
    {id:'api-football-id',competition:'Uruguay Primera Division',startsAt,homeTeam:'Montevideo City Torque',awayTeam:'Nacional de Montevideo',odds:onePeerOdds('API-Football Peer',updatedAt)}
  ];
  const joined=attachActivePeerOdds(catalog,active);
  assert.equal(joined.length,1);
  assert.equal(joined[0].id,'bet365-id');
  assert.equal(joined[0].odds.length,6);
  assert.equal(completePeerBookmakerCount(joined[0]),2);
  assert.deepEqual(peerCoverageSummary(joined),{matchedEvents:1,eventsWithNoCompletePeer:0,eventsWithOnePeer:0,eventsWithTwoPeers:1,maxCompletePeers:2});
});

test('classifies The Odds API acquisition blockers without confusing successful peer feeds',async()=>{
  const {peerAcquisitionBlocker}=await loadAudit();
  assert.equal(peerAcquisitionBlocker({events:[],discovery:{oddsRequestFailures:[{error:'provider_http_429'}]}},null),'THE_ODDS_API_RATE_LIMITED');
  assert.equal(peerAcquisitionBlocker({events:[],discovery:{oddsRequestFailures:[{error:'provider_http_401'}]}},null),'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED');
  assert.equal(peerAcquisitionBlocker({events:[],discovery:{oddsRequestFailures:[{error:'provider_http_422'}]}},null),'THE_ODDS_API_REQUEST_REJECTED');
  assert.equal(peerAcquisitionBlocker({events:[],discovery:{}},null),'THE_ODDS_API_NO_ODDS_EVENTS');
  assert.equal(peerAcquisitionBlocker({events:[{}],discovery:{oddsRequestFailures:[{error:'provider_http_429'}]}},null),null);
});

test('public audit status exposes aggregate v42 peer sources without candidate identity',async()=>{
  const {publicManualPrematchAuditStatus}=await loadAudit();
  const status=publicManualPrematchAuditStatus({status:'pending',dateMadrid:'2026-07-24',windowStartsAt:'2026-07-24T00:00:00.000Z',windowEndsAt:'2026-07-25T00:00:00.000Z',catalog:[{id:'private'}],cursor:0,acceptedEvents:[],failures:[],batches:[],peerDiscovery:{catalogEvents:1,activeEvents:3,theOddsApiEvents:1,apiFootballEvents:2,apiFootballError:null,matchedEvents:1,eventsWithTwoPeers:1,maxCompletePeers:2,fallbackMode:'odds-api-io-multi-bookmaker',upstreamBlocker:'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED'},result:null});
  assert.equal(status.version,'betpro-manual-prematch-market-audit-v42');
  assert.equal(status.provider.peerSource,'odds-api-io-multi-bookmaker');
  assert.equal(status.provider.referenceSource,'odds-api-io-bet365');
  assert.equal(status.provider.accountMutationRequired,false);
  assert.equal(status.provider.peerDiscovery.apiFootballEvents,2);
  assert.equal(status.window.horizonHours,24);
  assert.equal(JSON.stringify(status).includes('private'),false);
});

test('manual audit runtime remains prematch-only and clears fixed bookmakers',async()=>{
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
  const disabled=await runScheduledManualPrematchAudit({env:{},controller:{cron:MANUAL_AUDIT_CRON,scheduledTime:Date.parse('2026-07-24T12:16:00.000Z')},normalizeRuntimeEnv:()=>{}});
  assert.equal(disabled.skipped,true);
  const kv=memoryStore();
  await kv.put(STATE_KEY,JSON.stringify({version:'betpro-manual-prematch-market-audit-v42',status:'completed'}));
  const completed=await runScheduledManualPrematchAudit({env:{LIVE_KV:kv,BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED:'true'},controller:{cron:MANUAL_AUDIT_CRON,scheduledTime:Date.parse('2026-07-24T12:16:00.000Z')},normalizeRuntimeEnv:()=>{}});
  assert.equal(completed.reason,'manual_prematch_audit_completed');
});

test('manual audit yields quarter-hour slots to governed production',async()=>{
  const {manualAuditDefersToGovernedCron,runScheduledManualPrematchAudit}=await loadRouter();
  const quarterHour={cron:'* * * * *',scheduledTime:Date.parse('2026-07-24T12:15:00.000Z')};
  assert.equal(manualAuditDefersToGovernedCron(quarterHour),true);
  const deferred=await runScheduledManualPrematchAudit({env:{BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED:'true'},controller:quarterHour,normalizeRuntimeEnv:()=>{}});
  assert.equal(deferred.reason,'manual_prematch_audit_defers_to_governed_cron');
});

test('operational status exposes redacted v42 progress and changes signature as it advances',async()=>{
  const [{STATE_KEY},{attachManualPrematchAudit,manualAuditLine,pickLaneOperationalSignature}]=await Promise.all([loadAudit(),loadPickLaneStatus()]);
  const store=memoryStore(),state=pendingState(Date.parse('2026-07-24T12:00:00.000Z'),Array.from({length:20},(_,index)=>`private-${index}`));
  state.cursor=8;state.acceptedEvents=[{id:'hidden',odds:[{market:'match_winner'}]}];state.failures=[{reason:'insufficient_bookmakers'}];state.batches=[{}];
  await store.put(STATE_KEY,JSON.stringify(state));
  const attached=await attachManualPrematchAudit({LIVE_KV:store},{prematch:{},live:{}});
  assert.equal(attached.manualPrematchAudit.version,'betpro-manual-prematch-market-audit-v42');
  assert.equal(attached.manualPrematchAudit.progress.examined,8);
  assert.equal(JSON.stringify(attached.manualPrematchAudit).includes('private-'),false);
  assert.match(manualAuditLine(attached),/con 2\+ casas 20/);
  assert.match(manualAuditLine(attached),/examinados 8/);
  const firstSignature=pickLaneOperationalSignature(attached);
  state.cursor=16;state.peerDiscovery.eventsWithTwoPeers=19;await store.put(STATE_KEY,JSON.stringify(state));
  const advanced=await attachManualPrematchAudit({LIVE_KV:store},{prematch:{},live:{}});
  assert.notEqual(pickLaneOperationalSignature(advanced),firstSignature);
});
