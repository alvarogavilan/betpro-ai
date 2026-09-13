import test from 'node:test';
import assert from 'node:assert/strict';
import orchestrator from '../../src/orchestration/pick-pipeline-orchestrator.js';

const { orchestratePickPipeline, buildExpectedValueDecomposition } = orchestrator;

const events = [
  {
    id: 'opp-low', eventId: 'evt-low', home: 'Sevilla', away: 'Betis', market: 'Goles', selection: 'Más de 2.5',
    odd: 1.9, expectedValue: 5, expectedEdge: 3, confidence: 64, score: 66, dataQuality: 72, risk: 35,
    modelProbabilityPct: 60
  },
  {
    id: 'evt-best', eventId: 'evt-best', home: 'Arsenal', away: 'Chelsea', competition: 'Premier League', market: 'Córners', selection: 'Más de 8.5',
    odd: 2.05, currentMarketOdd: 1.95, projectedClosingOdd: 1.88, fairOdd: 1.86,
    expectedValue: 11, expectedEdge: 6, confidence: 83, score: 88, dataQuality: 90, risk: 28,
    modelProbabilityPct: 61
  },
  {
    id: 'opp-blocked', eventId: 'evt-blocked', home: 'Inter', away: 'Milan', market: 'Tarjetas', selection: 'Más de 4.5',
    odd: 1.8, expectedValue: 12, expectedEdge: 7, confidence: 90, score: 94, dataQuality: 95, risk: 20,
    ruleStatus: 'BLOCKED'
  }
];

test('orchestrates events into ranked canonical picks and previews without publishing', async () => {
  const result = await orchestratePickPipeline(events);
  assert.equal(result.ok, true);
  assert.equal(result.bestPick.id, 'evt-best');
  assert.equal(result.picks.length, 2);
  assert.equal(result.discarded.length, 1);
  assert.equal(result.discarded[0].eventId, 'evt-blocked');
  assert.equal(result.bestPick.mode, 'canonical-pick-v1');
  assert.equal(result.bestPick.fixture.label, 'Arsenal vs Chelsea');
  assert.equal(result.bestPick.intelligence.expectedValuePct, 11);
  assert.equal(result.bestPick.source.clv.decision, 'CLV_REVIEW');
  assert.equal(result.bestPick.source.kelly.decision, 'STAKE_REVIEW');
  assert.equal(result.bestPick.editorial.publishable, false);
  assert.equal(result.bestPick.editorial.telegramAutoSend, false);
  assert.match(result.tweetPreview, /Draft para revisión humana/);
  assert.equal(Array.from(result.tweetPreview).length <= 280, true);
  assert.match(result.telegramPreview, /No enviado a Telegram/);
});

test('accepts object with events and exposes metrics', async () => {
  const result = await orchestratePickPipeline({ events });
  assert.deepEqual(result.metrics, {
    receivedEvents: 3,
    normalizedEvents: 2,
    upstreamBlockedExcludedFromCandidateEvaluation: 1,
    blockedOpportunities: 1,
    discardedOpportunities: 1,
    picksReadyForReview: 2,
    committeeApproved: 0,
    committeeRejected: 0,
    consensusPicks: 2,
    independentBet365Picks: 0,
    averageScore: 83.5,
    averageExpectedValuePct: 8,
    bestPickId: 'evt-best',
    consolidatedAlternativeOpportunities: 0
  });
  assert.equal(result.safety.realBettingEnabled, false);
  assert.equal(result.safety.telegramAutoSend, false);
});

test('returns empty safe pack when every opportunity is blocked', async () => {
  const result = await orchestratePickPipeline([{ ...events[0], ruleStatus: 'BLOCKED' }]);
  assert.equal(result.bestPick, null);
  assert.deepEqual(result.picks, []);
  assert.equal(result.tweetPreview, '');
  assert.equal(result.telegramPreview, '');
  assert.equal(result.metrics.picksReadyForReview, 0);
});

// "Motor de decisión y selección" fix (2026-08-03): when the SAME real fixture (eventId)
// produces more than one real, unblocked candidate -- here a weaker match_winner selection and
// a genuinely stronger double_chance alternative for the identical match -- only the best one
// (by the exact same EV/confidence/risk ordering already used for global ranking) becomes the
// pick for that fixture. The other real candidate is never silently duplicated as its own
// separate "pick"; it is attached to the winner's own dossier with its own real, unfabricated
// numbers, so the comparison is honest and fixture-specific -- not just two unrelated entries
// in a global list.
const sameFixtureCandidates = [
  {
    id: 'evt-shared-1x2', eventId: 'evt-shared', home: 'River Plate', away: 'Boca Juniors', competition: 'Liga Profesional',
    market: 'match_winner', selection: 'home', odd: 2.0,
    expectedValue: 4, expectedEdge: 2, confidence: 60, score: 62, dataQuality: 70, risk: 40, modelProbabilityPct: 52
  },
  {
    id: 'evt-shared-dc', eventId: 'evt-shared', home: 'River Plate', away: 'Boca Juniors', competition: 'Liga Profesional',
    market: 'double_chance', selection: 'home_or_draw', odd: 1.35,
    expectedValue: 9, expectedEdge: 5, confidence: 80, score: 85, dataQuality: 88, risk: 22, modelProbabilityPct: 70
  }
];
test('consolidates multiple real opportunities for the same fixture into one winning pick, attaching the real (unfabricated) alternative to its own dossier', async () => {
  const result = await orchestratePickPipeline(sameFixtureCandidates);
  assert.equal(result.picks.length, 1, 'both candidates share eventId "evt-shared" -- only one pick must surface for this fixture');
  assert.equal(result.bestPick.id, 'evt-shared-dc', 'the genuinely higher-EV/confidence double_chance candidate must win, not just whichever came first');
  assert.equal(result.bestPick.market.name, 'double_chance');
  assert.equal(result.bestPick.discardedMarkets.length, 1);
  const alternative = result.bestPick.discardedMarkets[0];
  assert.equal(alternative.market, 'match_winner');
  assert.equal(alternative.selection, 'home');
  // Every number here is the losing candidate's OWN real modeled output, not a fabricated one.
  assert.equal(alternative.modelProbabilityPct, 52);
  assert.equal(alternative.expectedValuePct, 4);
  assert.match(alternative.reason, /consenso real de mercado/);
  assert.equal(result.metrics.consolidatedAlternativeOpportunities, 1);
  // Priority 4: the narrative itself must state the comparison explicitly, with both EV numbers
  // coming straight from each candidate's own real modeled output.
  const comparisonFactor = result.bestPick.explanation.grounded.marketFactors.find(factor => factor.includes('Comparación explícita de mercados'));
  assert.ok(comparisonFactor, 'expected an explicit market-comparison sentence in marketFactors');
  assert.match(comparisonFactor, /double_chance.*\+9%.*match_winner.*\+4%/);
});

// 2026-09-05 (P0 owner ask, issue #837): "necesitamos ver la descomposicion concreta de
// NON_POSITIVE_EXPECTED_VALUE -- probabilidades BetPro, break-even Bet365 y que familias de
// mercado lo sufren ... asegurate que abarca todo el mercado de opciones, no solo resultados."
const evDecompositionEvents = [
  { id: 'd1', eventId: 'evt-d1', home: 'A', away: 'B', competition: 'Premier League', family: 'match_winner', market: 'match_winner', selection: 'home', odd: 2.0, modelProbabilityPct: 40, expectedValue: -4, expectedEdge: -10, confidence: 60, dataQuality: 70, risk: 40 },
  { id: 'd2', eventId: 'evt-d2', home: 'C', away: 'D', competition: 'Premier League', family: 'total_corners', market: 'total_corners', selection: 'over', odd: 1.9, modelProbabilityPct: 38, expectedValue: -9.4, expectedEdge: -14.6, confidence: 55, dataQuality: 65, risk: 45 },
  { id: 'd3', eventId: 'evt-d3', home: 'E', away: 'F', competition: 'La Liga', family: 'both_teams_to_score', market: 'both_teams_to_score', selection: 'yes', odd: 1.8, modelProbabilityPct: 60, expectedValue: 8, expectedEdge: 4.4, confidence: 70, dataQuality: 80, risk: 25 }
];

test('exposes an aggregate-only expected-value decomposition covering the full market menu, not just match_winner', async () => {
  const result = await orchestratePickPipeline(evDecompositionEvents);
  const { byFamily, byLeague } = result.expectedValueDecomposition;
  const families = byFamily.map(row => row.family);
  assert.ok(families.includes('total_corners'), 'total_corners must appear -- the decomposition must not be limited to match_winner');
  assert.ok(families.includes('both_teams_to_score'));
  assert.ok(families.includes('match_winner'));

  const matchWinnerRow = byFamily.find(row => row.family === 'match_winner');
  assert.equal(matchWinnerRow.sampleSize, 1);
  assert.equal(matchWinnerRow.avgBetProProbabilityPct, 40);
  assert.equal(matchWinnerRow.avgBet365BreakEvenProbabilityPct, 50); // break-even = 100 / odd(2.0)
  assert.equal(matchWinnerRow.avgEdgePct, -10); // BetPro 40% vs Bet365 break-even 50%
  assert.equal(matchWinnerRow.nonPositiveEvCount, 1);
  assert.equal(matchWinnerRow.positiveEvCount, 0);
  // A directly-fielded synthetic candidate (no independent-model lane invoked) is treated as
  // genuinely evaluated, not "insufficient data" -- see the dedicated classification tests below.
  assert.equal(matchWinnerRow.modelEvaluatedNonPositiveCount, 1);
  assert.equal(matchWinnerRow.modelNotEvaluatedInsufficientDataCount, 0);
  assert.equal(matchWinnerRow.modelNotEvaluatedUnsupportedMarketCount, 0);
  assert.equal(matchWinnerRow.modelEvaluatedMarketDisagreementCount, 0);

  const bttsRow = byFamily.find(row => row.family === 'both_teams_to_score');
  assert.equal(bttsRow.nonPositiveEvCount, 0);
  assert.equal(bttsRow.positiveEvCount, 1);

  const premierLeagueRow = byLeague.find(row => row.league === 'Premier League');
  assert.equal(premierLeagueRow.sampleSize, 2);
  assert.equal(premierLeagueRow.nonPositiveEvCount, 2);
  const laLigaRow = byLeague.find(row => row.league === 'La Liga');
  assert.equal(laLigaRow.sampleSize, 1);
});

test('buildExpectedValueDecomposition never exposes odds, team names, or candidate identity -- aggregate fields only', () => {
  const decomposition = buildExpectedValueDecomposition([
    { event: { family: 'match_winner', competition: 'Premier League' }, opportunity: { opportunityId: 'SECRET-ID', odd: 2.0, modelProbabilityPct: 40, expectedValue: -4, blockedReasons: ['NON_POSITIVE_EXPECTED_VALUE'] } }
  ]);
  const allowedKeys = new Set(['family', 'league', 'sampleSize', 'avgBetProProbabilityPct', 'avgBet365BreakEvenProbabilityPct', 'avgEdgePct', 'avgExpectedValuePct', 'positiveEvCount', 'nonPositiveEvCount', 'modelNotEvaluatedInsufficientDataCount', 'modelNotEvaluatedInsufficientDataWithFetchErrorsCount', 'modelNotEvaluatedUnsupportedMarketCount', 'modelEvaluatedMarketDisagreementCount', 'modelEvaluatedNonPositiveCount', 'valueLanes', 'distinctHistoricalFetchErrors']);
  for (const row of [...decomposition.byFamily, ...decomposition.byLeague]) {
    for (const key of Object.keys(row)) assert.ok(allowedKeys.has(key), `unexpected field leaked: ${key}`);
    assert.ok(JSON.stringify(row).indexOf('SECRET-ID') === -1);
  }
});

// 2026-09-05 (P0 owner follow-up, real production evidence, then CTO review correction on this
// same PR): a real forced production scan showed EVERY family's avgExpectedValuePct pinned at
// exactly 0 with real, differentiated BetPro-vs-break-even probabilities underneath -- the
// signature of applyIndependentModel's blockedIndependent() bailing out before ever computing a
// real conservative probability, leaving expectedValue at buildMarketConsensus's 0 "pending"
// placeholder. All four reasons below get tagged NON_POSITIVE_EXPECTED_VALUE by
// opportunity-normalizer.js's generic check and are otherwise indistinguishable without this --
// but they are NOT all the same kind of "not evaluated": SPORTING_MARKET_DISAGREEMENT fires AFTER
// a real pointProbability was computed (the model DID run), so it must not collapse into the same
// bucket as INDEPENDENT_SAMPLE_TOO_SMALL/INDEPENDENT_MARKET_MODEL_UNSUPPORTED (never evaluated at
// all) -- doing so would misdiagnose a real model-vs-market disagreement as missing historical
// data. Each of the four buckets is proven separately here, per the owner's explicit request.
test('distinguishes all four EV-evaluation states: insufficient data, unsupported market, market disagreement, and genuinely evaluated non-positive value', () => {
  const decomposition = buildExpectedValueDecomposition([
    // (1) blockedIndependent() bailed before building a settlement profile at all -- never evaluated.
    { event: { family: 'asian_handicap', competition: 'Dutch Eredivisie' }, opportunity: { odd: 1.9, modelProbabilityPct: 25, expectedValue: 0, blockedReasons: ['INDEPENDENT_SAMPLE_TOO_SMALL', 'NON_POSITIVE_EXPECTED_VALUE'] } },
    { event: { family: 'asian_handicap', competition: 'Dutch Eredivisie' }, opportunity: { odd: 1.9, modelProbabilityPct: 25, expectedValue: 0, blockedReasons: ['INDEPENDENT_SAMPLE_TOO_SMALL', 'NON_POSITIVE_EXPECTED_VALUE'] } },
    // (2) profile/pointProbability came back null (market type the settlement model can't grid) -- never evaluated.
    { event: { family: 'asian_handicap', competition: 'Dutch Eredivisie' }, opportunity: { odd: 1.9, modelProbabilityPct: 30, expectedValue: 0, blockedReasons: ['INDEPENDENT_MARKET_MODEL_UNSUPPORTED', 'NON_POSITIVE_EXPECTED_VALUE'] } },
    // (3) a real pointProbability WAS computed, but disagreed too much with the market and was distrusted -- genuinely evaluated.
    { event: { family: 'asian_handicap', competition: 'Dutch Eredivisie' }, opportunity: { odd: 1.9, modelProbabilityPct: 25, expectedValue: 0, blockedReasons: ['SPORTING_MARKET_DISAGREEMENT', 'NON_POSITIVE_EXPECTED_VALUE'] } },
    // (4) applyIndependentModel DID compute a conservative probability, just below the minimum EV/edge threshold -- genuinely evaluated.
    { event: { family: 'asian_handicap', competition: 'Dutch Eredivisie' }, opportunity: { odd: 1.9, modelProbabilityPct: 48, expectedValue: -1.2, blockedReasons: ['INSUFFICIENT_CONSERVATIVE_EXPECTED_VALUE', 'NON_POSITIVE_EXPECTED_VALUE'] } }
  ]);
  const row = decomposition.byFamily[0];
  assert.equal(row.sampleSize, 5);
  assert.equal(row.nonPositiveEvCount, 5, 'all five carry the generic NON_POSITIVE_EXPECTED_VALUE tag');
  assert.equal(row.modelNotEvaluatedInsufficientDataCount, 2, 'only the two INDEPENDENT_SAMPLE_TOO_SMALL candidates');
  assert.equal(row.modelNotEvaluatedUnsupportedMarketCount, 1, 'only the INDEPENDENT_MARKET_MODEL_UNSUPPORTED candidate');
  assert.equal(row.modelEvaluatedMarketDisagreementCount, 1, 'SPORTING_MARKET_DISAGREEMENT must NOT be counted as not-evaluated -- the model did run');
  assert.equal(row.modelEvaluatedNonPositiveCount, 1, 'only the INSUFFICIENT_CONSERVATIVE_EXPECTED_VALUE candidate');
});

test('buildExpectedValueDecomposition handles a missing odd or league without throwing', () => {
  const decomposition = buildExpectedValueDecomposition([
    { event: { family: 'correct_score' }, opportunity: { modelProbabilityPct: 12, expectedValue: -1 } }
  ]);
  assert.equal(decomposition.byFamily[0].family, 'correct_score');
  assert.equal(decomposition.byFamily[0].avgBet365BreakEvenProbabilityPct, null);
  assert.deepEqual(decomposition.byLeague, []);
});

// 2026-09-05 (P0 owner ask): "dar al modelo los datos historicos reales que le faltan" --
// intelligence-evidence-join.js's recentRowsForTeam records every real fetch attempt (params,
// rows, completedRows, error) on event.sportingAnalysis.recentFetchAttempts, but every attempt
// silently swallows a real provider error and returns an empty array -- indistinguishable from a
// team that genuinely has fewer than 5 completed matches. This proves the two are told apart.
test('distinguishes a real provider fetch error from genuinely insufficient historical data', () => {
  const decomposition = buildExpectedValueDecomposition([
    // Real pattern: every fallback attempt hit a real provider error (rate limit / quota) --
    // the "insufficient data" verdict is an artifact of the provider failing, not real scarcity.
    { event: { family: 'total_corners', competition: 'Dutch Eredivisie', sportingAnalysis: { recentFetchAttempts: {
      home: [{ params: {}, rows: 0, completedRows: 0, error: 'the_odds_api_http_429' }],
      away: [{ params: {}, rows: 0, completedRows: 0, error: 'DAILY_QUOTA_EXHAUSTED' }]
    } } }, opportunity: { odd: 1.9, modelProbabilityPct: 25, expectedValue: 0, blockedReasons: ['INDEPENDENT_SAMPLE_TOO_SMALL', 'NON_POSITIVE_EXPECTED_VALUE'] } },
    // Real pattern: every fallback attempt succeeded cleanly and just found few/no completed matches --
    // a genuine data-availability limitation, not a provider bug.
    { event: { family: 'total_corners', competition: 'Dutch Eredivisie', sportingAnalysis: { recentFetchAttempts: {
      home: [{ params: {}, rows: 2, completedRows: 2, error: null }],
      away: [{ params: {}, rows: 1, completedRows: 1, error: null }]
    } } }, opportunity: { odd: 1.9, modelProbabilityPct: 25, expectedValue: 0, blockedReasons: ['INDEPENDENT_SAMPLE_TOO_SMALL', 'NON_POSITIVE_EXPECTED_VALUE'] } }
  ]);
  const row = decomposition.byFamily[0];
  assert.equal(row.modelNotEvaluatedInsufficientDataCount, 2);
  assert.equal(row.modelNotEvaluatedInsufficientDataWithFetchErrorsCount, 1, 'only the candidate whose fetch attempts actually errored');
  assert.deepEqual(row.distinctHistoricalFetchErrors.sort(), ['DAILY_QUOTA_EXHAUSTED', 'the_odds_api_http_429']);
});

test('historical fetch error diagnostics never carry per-candidate detail -- only aggregate fields', () => {
  const decomposition = buildExpectedValueDecomposition([
    { event: { family: 'match_winner', sportingAnalysis: { recentFetchAttempts: { home: [{ params: {}, rows: 0, completedRows: 0, error: 'SECRET_INTERNAL_TRACE_ID_123' }] } } }, opportunity: { odd: 2.0, modelProbabilityPct: 25, expectedValue: 0, blockedReasons: ['INDEPENDENT_SAMPLE_TOO_SMALL', 'NON_POSITIVE_EXPECTED_VALUE'] } }
  ]);
  const allowedKeys = new Set(['family', 'league', 'sampleSize', 'avgBetProProbabilityPct', 'avgBet365BreakEvenProbabilityPct', 'avgEdgePct', 'avgExpectedValuePct', 'positiveEvCount', 'nonPositiveEvCount', 'modelNotEvaluatedInsufficientDataCount', 'modelNotEvaluatedInsufficientDataWithFetchErrorsCount', 'modelNotEvaluatedUnsupportedMarketCount', 'modelEvaluatedMarketDisagreementCount', 'modelEvaluatedNonPositiveCount', 'valueLanes', 'distinctHistoricalFetchErrors']);
  for (const row of [...decomposition.byFamily, ...decomposition.byLeague]) for (const key of Object.keys(row)) assert.ok(allowedKeys.has(key), `unexpected field leaked: ${key}`);
});

// 2026-09-05 (CTO P0): finite()'s Number(value) coercion treats null as 0 (Number(null)===0 is
// finite), so a candidate with a genuinely missing modelProbabilityPct (blocked before the
// sporting model ever produced one) silently contributed a fabricated 0 to
// avgBetProProbabilityPct/avgEdgePct instead of being excluded from the average -- pulling every
// real, non-missing candidate's average down toward a value nothing actually reported.
// P0 2026-09-11 (real production incident: a full day with zero PREMATCH picks). Root cause:
// match_winner/h2h/result/1x2 are ANALYSIS_ONLY for delivery (pick-review-handoff.js), but
// selectBestPerFixture() always delivered the single top-ranked opportunity per fixture with no
// awareness of that policy -- and a confirmed real structural bias (deeper historical sample size
// for match_winner -> higher confidence/dataQuality -> higher ranking score) means match_winner
// wins the per-fixture ranking on most real cycles. Once delivery of that family was blocked,
// nearly every fixture silently produced NO PICK even when a fully valid alternative (corners,
// cards, totals, etc.) was ranked right below it for the exact same fixture. These tests prove the
// fallback: the ANALYSIS_ONLY winner is skipped in favor of the next real, non-ANALYSIS_ONLY
// candidate for that fixture -- never deleted, never silently dropped, just not delivered.
const analysisOnlyBeatsAlternative = [
  {
    id: 'evt-fallback-mw', eventId: 'evt-fallback', home: 'Napoli', away: 'Roma', competition: 'Serie A',
    market: 'match_winner', selection: 'home', odd: 1.95,
    // Deliberately ranked HIGHER than the corners alternative below (higher score/confidence/dataQuality),
    // reproducing the real structural bias that made match_winner win the ranking in production.
    expectedValue: 9, expectedEdge: 5, confidence: 88, score: 92, dataQuality: 94, risk: 22, modelProbabilityPct: 55
  },
  {
    id: 'evt-fallback-corners', eventId: 'evt-fallback', home: 'Napoli', away: 'Roma', competition: 'Serie A',
    market: 'total_corners', selection: 'over', odd: 1.9,
    expectedValue: 6, expectedEdge: 3, confidence: 70, score: 75, dataQuality: 80, risk: 30, modelProbabilityPct: 58
  }
];
test('when the top-ranked candidate for a fixture is match_winner (ANALYSIS_ONLY), the real non-ANALYSIS_ONLY alternative is delivered instead -- never NO PICK when a valid alternative exists', async () => {
  const result = await orchestratePickPipeline(analysisOnlyBeatsAlternative);
  assert.equal(result.picks.length, 1);
  assert.equal(result.bestPick.id, 'evt-fallback-corners', 'the real, valid, non-ANALYSIS_ONLY alternative must be delivered even though match_winner outranked it');
  assert.equal(result.bestPick.market.family, 'total_corners');
  // The match_winner candidate is never deleted -- it survives as a real, attributed alternative
  // on the delivered pick's own dossier, for training/comparison/history.
  assert.equal(result.bestPick.discardedMarkets.length, 1);
  assert.equal(result.bestPick.discardedMarkets[0].market, 'match_winner');
  assert.equal(result.bestPick.discardedMarkets[0].selection, 'home');
});

test('if every real candidate for a fixture is ANALYSIS_ONLY (match_winner/h2h/result/1x2), the correct outcome is NO PICK for that fixture, never a fabricated substitute', async () => {
  const onlyAnalysisOnly = [
    {
      id: 'evt-only-mw', eventId: 'evt-only-analysis-only', home: 'Fenerbahce', away: 'AS Roma', competition: 'Europa League',
      market: 'match_winner', selection: 'home', odd: 3.30,
      expectedValue: 13, expectedEdge: 15, confidence: 78, score: 85, dataQuality: 82, risk: 28, modelProbabilityPct: 34.3
    }
  ];
  const result = await orchestratePickPipeline(onlyAnalysisOnly);
  assert.equal(result.picks.length, 0);
  assert.equal(result.bestPick, null);
});

// 2026-09-13 (real production evidence, P0): pick-review-handoff.js's mandatory EV consistency
// gate needs the model's real, already-computed push probability to correctly recompute
// expectedValue for any market with genuine push mass (an asian-handicap quarter line, a
// whole-number total) -- otherwise a perfectly correct supplied EV for such a market can disagree
// with a naive (push-ignorant) recomputation and get hard-blocked as a false positive. This proves
// the real value survives from the model's own consensusTrace all the way onto the canonical
// pick's `intelligence`, for both the independent and hybrid model lanes, and is null (never a
// fabricated 0) when no model ran at all.
test('threads the real pushProbabilityPct from the independent/hybrid model consensusTrace onto intelligence.pushProbabilityPct', async () => {
  const independentEvent = { ...events[1], consensusTrace: { independentModel: { pushProbabilityPct: 12.5 } } };
  const independentResult = await orchestratePickPipeline([independentEvent]);
  assert.equal(independentResult.bestPick.intelligence.pushProbabilityPct, 12.5);

  const hybridEvent = { ...events[1], consensusTrace: { sportingModel: { pushProbabilityPct: 4.2 } } };
  const hybridResult = await orchestratePickPipeline([hybridEvent]);
  assert.equal(hybridResult.bestPick.intelligence.pushProbabilityPct, 4.2);

  const noModelResult = await orchestratePickPipeline([events[1]]);
  assert.equal(noModelResult.bestPick.intelligence.pushProbabilityPct, null, 'never fabricate a push probability when no real model data is present');
});

test('an already-non-ANALYSIS_ONLY top-ranked candidate is delivered exactly as before -- no behavior change for the common case', async () => {
  const result = await orchestratePickPipeline(sameFixtureCandidates);
  assert.equal(result.bestPick.id, 'evt-shared-dc', 'unchanged from the existing consolidation test above -- double_chance already wins on its own merits');
});

test('a genuinely missing modelProbabilityPct/expectedEdge is excluded from the family average, not fabricated as 0', () => {
  const decomposition = buildExpectedValueDecomposition([
    { event: { family: 'match_winner', competition: 'Premier League' }, opportunity: { odd: 2.0, modelProbabilityPct: 60, expectedValue: 5, expectedEdge: 10, blockedReasons: ['NON_POSITIVE_EXPECTED_VALUE'] } },
    // No modelProbabilityPct/expectedEdge at all -- e.g. blocked before the model ran.
    { event: { family: 'match_winner', competition: 'Premier League' }, opportunity: { odd: null, modelProbabilityPct: null, expectedValue: null, expectedEdge: null, blockedReasons: ['MISSING_MARKET_EVIDENCE'] } }
  ]);
  const row = decomposition.byFamily[0];
  assert.equal(row.sampleSize, 2);
  assert.equal(row.avgBetProProbabilityPct, 60, 'the missing candidate must be excluded, not fabricated as 0 and averaged in (which would read 30)');
  assert.equal(row.avgEdgePct, 10, 'same for edge -- a missing value must not fabricate a 0 that drags the real candidate down');
});