const test = require('node:test');
const assert = require('node:assert/strict');
const { handleLiveBet365MatchingDiagnosticsAdmin } = require('../../src/operations/live-bet365-matching-diagnostics-admin.js');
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
  assert.equal(body.safety.teamNamesExposed,true);
  assert.equal(body.safety.humanReviewRequired,true);
});
