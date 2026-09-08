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
    ],
    expectedValueDecomposition:{
      byFamily:[
        {family:'match_winner',sampleSize:18,avgBetProProbabilityPct:41.2,avgBet365BreakEvenProbabilityPct:47.8,avgEdgePct:-6.6,avgExpectedValuePct:-3.1,positiveEvCount:1,nonPositiveEvCount:17,modelNotEvaluatedInsufficientDataCount:10,modelNotEvaluatedUnsupportedMarketCount:2,modelEvaluatedMarketDisagreementCount:0,modelEvaluatedNonPositiveCount:5,valueLanes:['BET365_INDEPENDENT']},
        {family:'total_corners',sampleSize:4,avgBetProProbabilityPct:38.5,avgBet365BreakEvenProbabilityPct:52.1,avgEdgePct:-13.6,avgExpectedValuePct:-9.4,positiveEvCount:0,nonPositiveEvCount:4,modelNotEvaluatedInsufficientDataCount:4,modelNotEvaluatedUnsupportedMarketCount:0,modelEvaluatedMarketDisagreementCount:0,modelEvaluatedNonPositiveCount:0,valueLanes:['BET365_INDEPENDENT']}
      ],
      byLeague:[
        {league:'Premier League',sampleSize:9,avgBetProProbabilityPct:40.0,avgBet365BreakEvenProbabilityPct:46.0,avgEdgePct:-6.0,avgExpectedValuePct:-2.8,positiveEvCount:1,nonPositiveEvCount:8,modelNotEvaluatedInsufficientDataCount:5,modelNotEvaluatedUnsupportedMarketCount:1,modelEvaluatedMarketDisagreementCount:0,modelEvaluatedNonPositiveCount:2,valueLanes:['BET365_INDEPENDENT']}
      ]
    },
    attempts:[
      {providerId:'the-odds-api',ok:true,runtimeDiagnostics:{discovery:{
        selectionMode:'active_events_fallback',
        activeFootballSports:38,
        sportsScanned:38,
        sportsInside24h:1,
        oddsSportsRequested:1,
        prioritizedSportKeys:['soccer_epl','soccer_spain_la_liga','soccer_netherlands_eredivisie'],
        selectedSportKeys:['soccer_netherlands_eredivisie'],
        successfulSportKeys:['soccer_netherlands_eredivisie'],
        rawEventsBySportKey:{soccer_netherlands_eredivisie:12},
        eventsWithinWindowBySportKey:{soccer_netherlands_eredivisie:12},
        overlappingSports:0,
        competitionTargetedSports:0,
        eventRequestFailures:[],
        oddsRequestFailures:[{sportKey:'soccer_epl',error:'the_odds_api_http_422'}]
      }}}
    ]
  };
}

function environment(cached=cachedFeedResult()){
  const entries=[];
  if(cached)entries.push(['feed:ingestion:last-preview:v1',JSON.stringify(cached)]);
  return{LIVE_KV:new MemoryKV(entries),BETPRO_CRON_ENABLED:'true',BETPRO_CRON_DRY_RUN:'true'};
}

// 2026-09-05 (CTO P0): owner observed marketCoverage.positiveValue>0 for several families while
// expectedValueDecomposition.positiveEvCount===0 for every one of them on the same real cycle,
// and asked whether positiveValue means pre-EV/exploratory eligibility rather than confirmed
// positive EV. It does (see feed-pipeline.js's marketFamilySurvivalTable comment) -- this asserts
// the machine-readable safety flag that makes that explicit is always present.
test('public pick status flags that marketCoverage.positiveValue is a pre-evaluation signal, not confirmed EV',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment());
  assert.equal(status.safety.marketCoveragePositiveValueIsPreEvaluationSignalNotFinalEv,true);
});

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

// 2026-09-05 (owner directive): "necesitamos ver la descomposicion concreta de
// NON_POSITIVE_EXPECTED_VALUE -- probabilidades BetPro, break-even Bet365 y que familias de
// mercado lo sufren ... asegurate que abarca todo el mercado de opciones, no solo resultados."
test('public pick status surfaces the real, already-computed EV decomposition by family and by league',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment());
  assert.ok(status.expectedValueDecomposition);
  assert.equal(status.expectedValueDecomposition.byFamily.length,2);
  const cornersRow=status.expectedValueDecomposition.byFamily.find(row=>row.family==='total_corners');
  assert.ok(cornersRow,'expected a non-match_winner family to be present in the decomposition');
  assert.equal(cornersRow.avgBetProProbabilityPct,38.5);
  assert.equal(cornersRow.avgBet365BreakEvenProbabilityPct,52.1);
  assert.equal(cornersRow.nonPositiveEvCount,4);
  assert.equal(status.expectedValueDecomposition.byLeague[0].league,'Premier League');
  assert.equal(status.safety.expectedValueDecompositionAggregateOnly,true);
});

test('expected value decomposition is null (never throws) when no cycle has run yet',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment(null));
  assert.equal(status.ok,true);
  assert.equal(status.expectedValueDecomposition,null);
});

test('expected value decomposition never carries per-candidate detail -- only aggregate fields',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment());
  const allowedRowKeys=new Set(['family','league','sampleSize','avgBetProProbabilityPct','avgBet365BreakEvenProbabilityPct','avgEdgePct','avgExpectedValuePct','positiveEvCount','nonPositiveEvCount','modelNotEvaluatedInsufficientDataCount','modelNotEvaluatedInsufficientDataWithFetchErrorsCount','modelNotEvaluatedUnsupportedMarketCount','modelEvaluatedMarketDisagreementCount','modelEvaluatedNonPositiveCount','valueLanes','distinctHistoricalFetchErrors']);
  for(const row of[...status.expectedValueDecomposition.byFamily,...status.expectedValueDecomposition.byLeague])for(const key of Object.keys(row))assert.ok(allowedRowKeys.has(key),`unexpected field leaked onto a public EV-decomposition row: ${key}`);
});

// 2026-09-05 (CTO P0): "Trace activeFootballSports -> selectedSportKeys/league names -> odds
// requests -> normalized candidates" -- proves the real, already-computed discovery diagnostics
// (which sports were scanned/selected/succeeded, and why others were skipped) reach
// publicPickStatus() so a real "why did this cycle collapse to one league" question can be
// answered from evidence instead of another guess.
test('public pick status surfaces the real, already-computed league-discovery diagnostics',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment());
  assert.ok(status.leagueDiscovery);
  assert.equal(status.leagueDiscovery.selectionMode,'active_events_fallback');
  assert.equal(status.leagueDiscovery.sportsScanned,38);
  assert.deepEqual(status.leagueDiscovery.selectedSportKeys,['soccer_netherlands_eredivisie']);
  assert.deepEqual(status.leagueDiscovery.prioritizedSportKeys,['soccer_epl','soccer_spain_la_liga','soccer_netherlands_eredivisie']);
  assert.equal(status.leagueDiscovery.oddsRequestFailures.length,1);
  assert.equal(status.leagueDiscovery.oddsRequestFailures[0].sportKey,'soccer_epl');
  // 2026-09-06 (CTO P0, real production evidence): "por que solo veo una liga si consultasteis
  // 20 ligas reales" -- real per-league event counts before/after the 24h prematch window filter
  // must also reach this same public status, so a benign fixture-calendar gap (no real fixtures
  // in the next 24h right now) can be told apart from a real downstream bug.
  assert.deepEqual(status.leagueDiscovery.rawEventsBySportKey,{soccer_netherlands_eredivisie:12});
  assert.deepEqual(status.leagueDiscovery.eventsWithinWindowBySportKey,{soccer_netherlands_eredivisie:12});
  assert.equal(status.safety.leagueDiscoveryAggregateOnly,true);
});

test('league discovery is null (never throws) when no cycle has run yet',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment(null));
  assert.equal(status.ok,true);
  assert.equal(status.leagueDiscovery,null);
});

test('league discovery is null when the cached cycle carries no discovery diagnostics',async()=>{
  const {publicPickStatus}=await loadModule();
  const status=await publicPickStatus(environment({fetchedAt:'2026-09-05T09:00:00.000Z',attempts:[{providerId:'the-odds-api',ok:true}]}));
  assert.equal(status.leagueDiscovery,null);
});
