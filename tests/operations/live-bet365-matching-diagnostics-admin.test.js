const test = require('node:test');
const assert = require('node:assert/strict');
const { handleLiveBet365MatchingDiagnosticsAdmin, verificationTraceEntries } = require('../../src/operations/live-bet365-matching-diagnostics-admin.js');
const { PICK_LANE_STATUS_KEY } = require('../../src/operations/pick-lane-operational-status.js');

class MemoryKV {
  constructor(){ this.map = new Map(); }
  async get(key){ return this.map.get(key) ?? null; }
  async put(key,value){ this.map.set(key,value); }
}

function request({ method='GET', token='' } = {}){
  return new Request('https://example.test/api/admin/live/radar/matching-diagnostics',{
    method,
    headers: token ? { 'x-admin-token':token } : {}
  });
}

// Production diagnosis: /api/operations/pick-status only ever exposed count summaries
// (bet365CatalogEvents, bet365QueryTargets) because teamNamesExposed:false on that PUBLIC,
// unauthenticated endpoint. This admin endpoint reuses the existing BETPRO_ADMIN_TOKEN
// mechanism (same tokenFrom/sameText pattern as live-radar-verified-admin.js) to surface the
// real team-identity diagnostics needed to resolve BET365_LIVE_EVENT_NOT_FOUND, without
// touching the public endpoint's privacy declaration or any matching logic.

test('matching diagnostics admin rejects unauthorized requests',async()=>{
  const response = await handleLiveBet365MatchingDiagnosticsAdmin(request(),{ BETPRO_ADMIN_TOKEN:'secret' });
  const body = await response.json();
  assert.equal(response.status,401);
  assert.equal(body.error,'unauthorized');
  assert.equal(body.safety.externalEffectsExecuted,false);
});

test('matching diagnostics admin rejects non-GET requests',async()=>{
  const response = await handleLiveBet365MatchingDiagnosticsAdmin(request({ method:'POST',token:'secret' }),{ BETPRO_ADMIN_TOKEN:'secret' });
  assert.equal(response.status,405);
});

test('matching diagnostics admin surfaces persisted scheduler rejectionReasons and a safe empty shape when the scan cannot run',async()=>{
  const kv = new MemoryKV();
  await kv.put(PICK_LANE_STATUS_KEY,JSON.stringify({
    scheduler:{ rejectionReasons:[{ reason:'market_incomplete',count:2 },{ reason:'insufficient_bookmakers',count:1 }] }
  }));
  const response = await handleLiveBet365MatchingDiagnosticsAdmin(request({ token:'secret' }),{ BETPRO_ADMIN_TOKEN:'secret',LIVE_KV:kv });
  const body = await response.json();
  assert.equal(response.status,200);
  assert.equal(body.ok,true);
  assert.deepEqual(body.scheduler.rejectionReasons,[{ reason:'market_incomplete',count:2 },{ reason:'insufficient_bookmakers',count:1 }]);
  assert.deepEqual(body.matches,[]);
  assert.deepEqual(body.queryTargets,[]);
  assert.deepEqual(body.catalogEvents,[]);
  assert.deepEqual(body.pipelineTrace,[]);
  assert.deepEqual(body.pipelineTraceSummary,{});
  assert.deepEqual(body.verificationTrace,[]);
  assert.equal(body.safety.teamNamesExposed,true);
  assert.equal(body.safety.oddsExposed,false);
  assert.equal(body.safety.humanReviewRequired,true);
});

// Diagnostic-only, admin-protected: distinguishes LIVE_MARKET_SIGNAL_REQUIRED (no radar candidate,
// unrelated to Bet365) from LIVE_MARKET_QUOTES_REQUIRED (payload arrived but nothing matched), with
// per-filter-stage counts. Never appears on the public status endpoint (that one keeps
// candidateDetailsExposed:false unmodified). Exposes only canonical market/selection/line/period
// identifiers and counts -- no API keys, no chat IDs, no raw payload dump, no odds prices.
test('verificationTraceEntries redacts to counts and canonical identifiers only, with no odds price ever present',()=>{
  const scanResult={
    events:[
      { fixtureId:'fx-1',radar:{ bet365SignalDiagnostics:{
        recommendedMarketsCount:2,expandedCandidatesCount:2,totalNormalizedQuotes:3,totalBet365Quotes:1,
        rawPayload:{ bookmakersReceivedCount:1,bookmakersReceived:['Bet365'],bet365MarketBlocksRaw:2,bet365RowsRaw:2,bet365RowsWithCanonicalMarket:2,bet365RowsWithValidSelectionAndOdd:2,bet365RowsFresh:1,bet365RowsStaleDropped:1,canonicalMarketsPresent:['total_goals'],selectionsPresent:['over'],linesPresent:[2.5],periodsPresent:['live'] },
        candidateFilters:[{ requested:{market:'total_goals',selection:'over',line:2.5,period:null},matchesAfterBookmaker:1,matchesAfterMarket:1,matchesAfterSelection:1,matchesAfterLine:1,matchesAfterPeriod:1,verified:true }],
        finalBlocker:null
      } } },
      { fixtureId:'fx-2',radar:{ bet365SignalDiagnostics:{
        recommendedMarketsCount:0,expandedCandidatesCount:0,totalNormalizedQuotes:0,totalBet365Quotes:0,
        rawPayload:{ bookmakersReceivedCount:0,bookmakersReceived:[],bet365MarketBlocksRaw:0,bet365RowsRaw:0,bet365RowsWithCanonicalMarket:0,bet365RowsWithValidSelectionAndOdd:0,bet365RowsFresh:0,bet365RowsStaleDropped:0,canonicalMarketsPresent:[],selectionsPresent:[],linesPresent:[],periodsPresent:[] },
        candidateFilters:[],
        finalBlocker:'LIVE_MARKET_SIGNAL_REQUIRED'
      } } },
      { fixtureId:'fx-3',radar:{} }
    ],
    bet365PipelineTrace:[
      { fixtureId:'fx-1',eventId:'evt-1',lostAt:null },
      { fixtureId:'fx-2',eventId:'evt-2',lostAt:'markets_received',reason:'LIVE_MARKET_SIGNAL_REQUIRED' }
    ]
  };
  const entries=verificationTraceEntries(scanResult);
  assert.equal(entries.length,2,'fx-3 has no bet365SignalDiagnostics and must be skipped');
  const serialized=JSON.stringify(entries);
  assert.ok(!/decimalOdd|apiKey|Bearer|chatId|x-admin-token/i.test(serialized),'must never carry raw odds, keys, tokens or chat identifiers');
  const [fx1,fx2]=entries;
  assert.equal(fx1.fixtureId,'fx-1');
  assert.equal(fx1.eventId,'evt-1');
  assert.equal(fx1.stageReached,'fully_matched');
  assert.equal(fx1.finalBlocker,null);
  assert.deepEqual(fx1.candidateFilters[0].requested,{market:'total_goals',selection:'over',line:2.5,period:null});
  assert.equal(fx2.fixtureId,'fx-2');
  assert.equal(fx2.stageReached,'markets_received');
  assert.equal(fx2.finalBlocker,'LIVE_MARKET_SIGNAL_REQUIRED');
  assert.equal(fx2.recommendedMarketsCount,0);
  assert.ok(fx2.rawPayload.bet365RowsFresh===0 || fx2.rawPayload.bet365RowsFresh>0,'signal-required fixtures still surface raw payload counts for contrast, independent of the payload having data');
});

test('verificationTraceEntries runs synchronously with no network call and no mutation of the scan result',()=>{
  const originalFetch=global.fetch;
  global.fetch=()=>{throw new Error('verificationTraceEntries must never call fetch');};
  const scanResult={ events:[{ fixtureId:'fx-1',radar:{ bet365SignalDiagnostics:{ recommendedMarketsCount:1,expandedCandidatesCount:1,totalNormalizedQuotes:1,totalBet365Quotes:1,rawPayload:{},candidateFilters:[],finalBlocker:null } } }],bet365PipelineTrace:[] };
  const before=JSON.stringify(scanResult);
  try{
    const entries=verificationTraceEntries(scanResult);
    assert.equal(entries instanceof Promise,false);
    assert.equal(entries.length,1);
  }finally{ global.fetch=originalFetch; }
  assert.equal(JSON.stringify(scanResult),before,'must not mutate the scan result it reads from');
});
