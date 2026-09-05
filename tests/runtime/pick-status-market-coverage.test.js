const test=require('node:test');
const assert=require('node:assert/strict');

let sequence=0;
async function loadModule(){sequence+=1;return import(`../../src/runtime/worker-router.js?pick-status-market-coverage=${sequence}`);}

class MemoryKV{
  constructor(entries=[]){this.map=new Map(entries);}
  async get(key){return this.map.get(key)??null;}
  async put(key,value){this.map.set(key,value);}
}

// 2026-09-05 (owner directive): "solo veo en prematch resultados 1x2... revisa porque solo veo eso
// siempre como pronóstico." runFeedPickPipeline() already computes a real, aggregate-only,
// per-market-family survival table on every remote cycle -- this proves it now reaches
// publicPickStatus() (and therefore /api/operations/pick-status / CEO HQ) so the real reason a
// market family never converts into a pick is visible, instead of guessed at.
function cachedFeedResult(){
  return{
    fetchedAt:'2026-09-05T09:00:00.000Z',
    selectedProvider:'the-odds-api',
    eventsReceived:42,
    marketFamilySurvival:[
      {family:'match_winner',requested:20,normalized:20,exactIdentity:18,threeOrMoreBookmakers:0,bet365Verified:18,positiveValue:3,committeeApproved:1,eligibleForReview:1,rejectionReasons:{}},
      {family:'both_teams_to_score',requested:15,normalized:6,exactIdentity:2,threeOrMoreBookmakers:0,bet365Verified:1,positiveValue:0,committeeApproved:0,eligibleForReview:0,rejectionReasons:{stale_quote:9}},
      {family:'total_goals_over_2_5',requested:12,normalized:3,exactIdentity:1,threeOrMoreBookmakers:0,bet365Verified:0,positiveValue:0,committeeApproved:0,eligibleForReview:0,rejectionReasons:{market_incomplete:9}}
    ]
  };
}

function environment(cached=cachedFeedResult()){
  const entries=[];
  if(cached)entries.push(['feed:ingestion:last-preview:v1',JSON.stringify(cached)]);
  return{LIVE_KV:new MemoryKV(entries),BETPRO_CRON_ENABLED:'true',BETPRO_CRON_DRY_RUN:'true'};
}

test('public pick status surfaces the real, already-computed per-market-family survival table',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment());
  assert.ok(status.marketCoverage);
  assert.equal(status.marketCoverage.selectedProvider,'the-odds-api');
  assert.equal(status.marketCoverage.eventsReceived,42);
  assert.equal(status.marketCoverage.families.length,3);
  const btts=status.marketCoverage.families.find(row=>row.family==='both_teams_to_score');
  assert.equal(btts.requested,15);
  assert.equal(btts.normalized,6);
  assert.equal(btts.eligibleForReview,0);
  assert.deepEqual(btts.rejectionReasons,{stale_quote:9});
  assert.equal(status.safety.marketCoverageAggregateOnly,true);
});

test('public pick status exposes market coverage as null (never throws) when no cycle has run yet',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment(null));
  assert.equal(status.ok,true);
  assert.equal(status.marketCoverage,null);
});

test('market coverage never carries per-candidate detail -- only the aggregate fields marketFamilySurvivalTable produces',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment());
  const allowedFamilyKeys=new Set(['family','requested','normalized','exactIdentity','threeOrMoreBookmakers','bet365Verified','positiveValue','committeeApproved','eligibleForReview','rejectionReasons']);
  for(const row of status.marketCoverage.families)for(const key of Object.keys(row))assert.ok(allowedFamilyKeys.has(key),`unexpected field leaked onto a public market-coverage row: ${key}`);
});
