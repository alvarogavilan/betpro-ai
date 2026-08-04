const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadAudit(){sequence+=1;return import(`../../src/operations/manual-prematch-market-audit.js?audit=${sequence}`);}
async function loadRouter(){sequence+=1;return import(`../../src/runtime/worker-router.js?router=${sequence}`);}
async function loadPickLaneStatus(){sequence+=1;return import(`../../src/operations/pick-lane-operational-status.js?status=${sequence}`);}

function memoryStore(){const values=new Map();return{async get(key){return values.get(key)||null;},async put(key,value){values.set(key,value);},values};}
function quote(bookmaker,selection,decimalOdd,updatedAt,market='match_winner',extra={}){return{bookmaker,market,family:market,period:'full_match',selection,decimalOdd,timestamp:updatedAt,...extra};}
function onePeerOdds(bookmaker,updatedAt){return[quote(bookmaker,'home',2.18,updatedAt),quote(bookmaker,'draw',3.25,updatedAt),quote(bookmaker,'away',3.45,updatedAt)];}
function peerOdds(updatedAt){return[...onePeerOdds('Winamax FR',updatedAt),...onePeerOdds('Unibet',updatedAt)];}
function bet365Payload(updatedAt,id){return{id,updatedAt,bookmakers:{Bet365:[{name:'ML',updatedAt,odds:[{home:2.2,draw:3.2,away:3.4}]},{name:'First Half Total Goals',updatedAt,odds:[{selection:'Over 1.5',odd:2.1},{selection:'Under 1.5',odd:1.72}]},{name:'Total Corners',updatedAt,odds:[{selection:'Over 9.5',odd:1.95},{selection:'Under 9.5',odd:1.85}]}]}};}
function madridDate(nowMs){return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(nowMs));}
function pendingState(nowMs,ids=['a','b']){
  const updatedAt=new Date(nowMs).toISOString(),startsAt=new Date(nowMs+6*60*60*1000).toISOString(),windowEndsAt=new Date(nowMs+24*60*60*1000).toISOString(),catalog=ids.map(id=>({id,sport:'football',competition:id.toUpperCase(),startsAt,homeTeam:`Home ${id}`,awayTeam:`Away ${id}`,status:'scheduled',odds:peerOdds(updatedAt)}));
  return{version:'betpro-manual-prematch-market-audit-v43',initialized:true,status:'pending',dateMadrid:madridDate(nowMs),windowStartsAt:updatedAt,windowEndsAt,startedAt:updatedAt,updatedAt,completedAt:null,catalog,cursor:0,acceptedEvents:[],marketAnalysisEvents:catalog,analysisSummary:{eventsAnalyzed:ids.length,quotesAnalyzed:ids.length*6,families:{match_winner:{}},positiveValueOpportunities:0},failures:[],batches:[],rateLimited:false,capabilityBlocked:false,retryAt:null,preflightBlocker:null,peerDiscovery:{catalogEvents:ids.length,activeEvents:ids.length,theOddsApiEvents:ids.length,apiFootballEvents:0,apiFootballError:null,matchedEvents:ids.length,eventsWithNoCompletePeer:0,eventsWithOnePeer:0,eventsWithTwoPeers:ids.length,maxCompletePeers:2,blocker:null,nearestError:null,sportsScanned:2,oddsSportsRequested:1,successfulSports:1,sourceMode:'multi_provider_peers',regions:'eu,uk',markets:'complete_provider_market'},result:null};
}

test('manual audit v43 adds Bet365 and preserves first-half and corners analysis',async()=>{
  const {VERSION,STATE_KEY,ANALYSIS_KEY,processBatch}=await loadAudit();
  assert.equal(VERSION,'betpro-manual-prematch-market-audit-v43');
  assert.equal(STATE_KEY,'operations:manual-prematch-market-audit:v43');
  assert.equal(ANALYSIS_KEY,'operations:comprehensive-prematch-market-analysis:v1');
  const nowMs=Date.parse('2026-07-24T12:00:00.000Z'),state=pendingState(nowMs),env={BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:memoryStore()};
  let calls=0;
  const next=await processBatch(env,state,async url=>{calls++;const parsed=new URL(url);assert.equal(parsed.pathname,'/v3/odds/multi');assert.equal(parsed.searchParams.get('bookmakers'),'Bet365');return{ok:true,status:200,json:async()=>state.catalog.map(event=>bet365Payload(new Date(nowMs).toISOString(),event.id))};},nowMs);
  assert.equal(calls,1);
  assert.equal(next.cursor,2);
  assert.equal(next.status,'finalizing');
  assert.equal(next.acceptedEvents.length,2);
  assert.ok(next.analysisSummary.quotesAnalyzed>12);
  assert.ok(next.analysisSummary.families.total_goals);
  assert.ok(next.analysisSummary.families.total_corners);
  assert.equal(next.batches.at(-1).familiesAnalyzed>=3,true);
});

test('a multi-bookmaker 403 is recorded but never leaves the complete scan at cursor zero',async()=>{
  const {processBatch}=await loadAudit();
  const nowMs=Date.parse('2026-07-24T12:00:00.000Z'),state=pendingState(nowMs,['a','b']);
  state.catalog=state.catalog.map(event=>({...event,odds:[]}));state.marketAnalysisEvents=state.catalog;
  let calls=0;
  const next=await processBatch({BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:memoryStore()},state,async()=>{calls++;return{ok:false,status:403,json:async()=>({})};},nowMs);
  assert.equal(calls,2);
  assert.equal(next.cursor,2);
  assert.equal(next.status,'finalizing');
  assert.equal(next.capabilityBlocked,false);
  assert.equal(next.batches.at(-1).fallbackCapabilityBlocked,true);
  assert.equal(next.batches.at(-1).analysisRecoveryCapabilityBlocked,true);
  assert.ok(next.failures.some(item=>item.reason==='odds_api_io_http_403'));
});

test('a 429 still pauses without consuming the batch',async()=>{
  const {processBatch}=await loadAudit();
  const nowMs=Date.parse('2026-07-24T12:00:00.000Z'),state=pendingState(nowMs,['a','b','c']);
  const next=await processBatch({BETPRO_ODDS_API_IO_KEY:'test-key',LIVE_KV:memoryStore()},state,async()=>({ok:false,status:429,json:async()=>({})}),nowMs);
  assert.equal(next.status,'rate_limited');
  assert.equal(next.cursor,0);
  assert.equal(next.batches.at(-1).advanced,0);
  assert.equal(next.batches.at(-1).retryingBatch,true);
});

test('exact fixture join merges complete bookmakers across providers',async()=>{
  const {attachActivePeerOdds,completePeerBookmakerCount,peerCoverageSummary}=await loadAudit();
  const startsAt='2026-07-24T18:00:00.000Z',updatedAt='2026-07-24T12:00:00.000Z',catalog=[{id:'bet365-id',competition:'Uruguay Primera Division',startsAt,homeTeam:'Montevideo City Torque FC',awayTeam:'Nacional de Montevideo'}],active=[{id:'one',competition:'Uruguay Primera Division',startsAt,homeTeam:'Montevideo City Torque',awayTeam:'Nacional de Montevideo',odds:onePeerOdds('The Odds Peer',updatedAt)},{id:'two',competition:'Uruguay Primera Division',startsAt,homeTeam:'Montevideo City Torque',awayTeam:'Nacional de Montevideo',odds:onePeerOdds('API-Football Peer',updatedAt)}],joined=attachActivePeerOdds(catalog,active);
  assert.equal(joined[0].odds.length,6);
  assert.equal(completePeerBookmakerCount(joined[0]),2);
  assert.deepEqual(peerCoverageSummary(joined),{matchedEvents:1,eventsWithNoCompletePeer:0,eventsWithOnePeer:0,eventsWithTwoPeers:1,maxCompletePeers:2});
});

test('public v43 status exposes only aggregate complete-market analysis',async()=>{
  const {publicManualPrematchAuditStatus}=await loadAudit();
  const status=publicManualPrematchAuditStatus({status:'pending',dateMadrid:'2026-07-24',windowStartsAt:'2026-07-24T00:00:00.000Z',windowEndsAt:'2026-07-25T00:00:00.000Z',catalog:[{id:'private'}],cursor:0,acceptedEvents:[],analysisSummary:{eventsAnalyzed:1,quotesAnalyzed:99,families:{match_winner:{},asian_handicap:{},total_cards:{}},positiveValueOpportunities:2},failures:[],batches:[],peerDiscovery:{catalogEvents:1,activeEvents:3,theOddsApiEvents:1,apiFootballEvents:2,matchedEvents:1,eventsWithTwoPeers:1,maxCompletePeers:2,fallbackMode:'odds-api-io-multi-bookmaker',upstreamBlocker:'THE_ODDS_API_AUTH_OR_PLAN_BLOCKED'},result:null});
  assert.equal(status.version,'betpro-manual-prematch-market-audit-v43');
  assert.equal(status.provider.capabilityBlocked,false);
  assert.equal(status.comprehensiveMarketAnalysis.familiesAnalyzed,3);
  assert.equal(status.comprehensiveMarketAnalysis.quotesAnalyzed,99);
  assert.equal(status.comprehensiveMarketAnalysis.positiveValueOpportunities,2);
  assert.equal(JSON.stringify(status).includes('private'),false);
});

test('manual runtime remains prematch-only and clears fixed bookmakers',async()=>{
  const {manualAuditRuntimeEnv,activePeerConsensusReceipt}=await loadRouter();
  const runtime=manualAuditRuntimeEnv({BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION:'old',BETPRO_THE_ODDS_API_BOOKMAKERS:'fixed'});
  assert.equal(runtime.BETPRO_FORCE_GOVERNED_SCAN_ONCE_VERSION,'');
  assert.equal(runtime.BETPRO_LIVE_PRIVATE_REVIEW_CRON_ENABLED,'false');
  assert.equal(runtime.BETPRO_COMBINATION_PRIVATE_REVIEW_CRON_ENABLED,'false');
  assert.equal(runtime.BETPRO_THE_ODDS_API_BOOKMAKERS,'');
  assert.equal(activePeerConsensusReceipt().accountMutationRequired,false);
});

test('one-minute audit cron is inert when the current cycle is already completed',async()=>{
  const {STATE_KEY,VERSION}=await loadAudit(),{MANUAL_AUDIT_CRON,runScheduledManualPrematchAudit}=await loadRouter(),kv=memoryStore(),nowMs=Date.now(),scheduledTime=new Date(nowMs).getUTCMinutes()%15===0?nowMs+60_000:nowMs,completedAt=new Date(scheduledTime).toISOString();
  await kv.put(STATE_KEY,JSON.stringify({version:VERSION,initialized:true,status:'completed',dateMadrid:madridDate(scheduledTime),windowStartsAt:new Date(scheduledTime-60_000).toISOString(),windowEndsAt:new Date(scheduledTime+24*60*60*1000).toISOString(),completedAt,catalog:[],cursor:0,result:{ready:false,nearestBlocker:'NO_VALID_OPPORTUNITIES',picksReadyForReview:0}}));
  const completed=await runScheduledManualPrematchAudit({env:{LIVE_KV:kv,BETPRO_MANUAL_PREMATCH_AUDIT_CRON_ENABLED:'true'},controller:{cron:MANUAL_AUDIT_CRON,scheduledTime},normalizeRuntimeEnv:()=>{}});
  assert.equal(completed.reason,'manual_prematch_audit_completed');
});

test('operational Telegram line shows current complete-market progress without candidate identity',async()=>{
  const [{STATE_KEY},{attachManualPrematchAudit,manualAuditLine,pickLaneOperationalSignature}]=await Promise.all([loadAudit(),loadPickLaneStatus()]);
  const nowMs=Date.now(),kv=memoryStore(),state=pendingState(nowMs,Array.from({length:20},(_,index)=>`private-${index}`));state.cursor=8;state.analysisSummary={eventsAnalyzed:20,quotesAnalyzed:400,families:{match_winner:{},total_goals:{},asian_handicap:{},total_corners:{},total_cards:{}},positiveValueOpportunities:3};await kv.put(STATE_KEY,JSON.stringify(state));
  const attached=await attachManualPrematchAudit({LIVE_KV:kv},{prematch:{},live:{}}),line=manualAuditLine(attached);
  assert.equal(attached.manualPrematchAudit.version,'betpro-manual-prematch-market-audit-v43');
  assert.match(line,/familias 5/);
  assert.match(line,/cuotas 400/);
  assert.match(line,/value 3/);
  assert.equal(JSON.stringify(attached.manualPrematchAudit).includes('private-'),false);
  const first=pickLaneOperationalSignature(attached);state.cursor=16;await kv.put(STATE_KEY,JSON.stringify(state));const advanced=await attachManualPrematchAudit({LIVE_KV:kv},{prematch:{},live:{}});assert.notEqual(pickLaneOperationalSignature(advanced),first);
});
