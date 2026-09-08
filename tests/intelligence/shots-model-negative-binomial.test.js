const test = require('node:test');
const assert = require('node:assert/strict');
const { negativeBinomialOverProb, poissonOverProb, fitOverdispersion, reEvaluateWithNegativeBinomial } = require('../../src/intelligence/shots-model-calibration.js');

test('negative binomial converges to Poisson as dispersion approaches zero', () => {
  const poisson = poissonOverProb(22, 22.5);
  const nb = negativeBinomialOverProb(22, 1e-6, 22.5);
  assert.ok(Math.abs(poisson - nb) < 1e-6);
});

test('negative binomial produces a valid probability in (0,1) under real overdispersion', () => {
  const p = negativeBinomialOverProb(22, 0.2, 22.5);
  assert.ok(p > 0 && p < 1);
});

test('fitOverdispersion detects real overdispersion from residual variance vs the model\'s own predicted mean', () => {
  const rows = []; for (let i = 0; i < 20; i++) rows.push({ predictedLambda: 20, actual: i % 2 === 0 ? 10 : 30 });
  const fit = fitOverdispersion(rows);
  assert.equal(fit.overdispersed, true);
  assert.ok(fit.dispersionPhi > 0);
});

test('fitOverdispersion reports no overdispersion when residual variance matches the Poisson-implied variance', () => {
  const rows = []; for (let i = 0; i < 20; i++) rows.push({ predictedLambda: 20, actual: 20 });
  const fit = fitOverdispersion(rows);
  assert.equal(fit.overdispersed, false);
  assert.equal(fit.dispersionPhi, 0);
});

test('fitOverdispersion refuses to estimate from too few real fixtures rather than fabricating a value', () => {
  const fit = fitOverdispersion([{ predictedLambda: 20, actual: 22 }]);
  assert.equal(fit.overdispersed, false);
  assert.equal(fit.dispersionPhi, null);
  assert.equal(fit.reason, 'INSUFFICIENT_SAMPLE_FOR_DISPERSION_ESTIMATE');
});

test('reEvaluateWithNegativeBinomial re-scores the identical real (fixture,line) pairs already used for Poisson', () => {
  const perFixtureRows = [{ predictedLambda: 22, actual: 25, lines: [{ line: 20.5, outcomeOver: 1 }, { line: 24.5, outcomeOver: 1 }] }];
  const rescored = reEvaluateWithNegativeBinomial(perFixtureRows, 0.05);
  assert.equal(rescored.length, 2);
  assert.deepEqual(rescored.map(row => row.line), [20.5, 24.5]);
  assert.deepEqual(rescored.map(row => row.outcomeOver), [1, 1]);
  assert.ok(rescored.every(row => row.predictedProb > 0 && row.predictedProb < 1));
});

test('trainTestNegativeBinomialComparison fits dispersion on train only and scores on a genuinely held-out test slice', () => {
  const { trainTestNegativeBinomialComparison } = require('../../src/intelligence/shots-model-calibration.js');
  const rows = [];
  for (let i = 0; i < 30; i++) {
    const kickoff = new Date(Date.UTC(2026, 0, 1 + i)).toISOString();
    const actual = i % 2 === 0 ? 12 : 32; // real overdispersion relative to a constant predicted mean
    rows.push({ predictedLambda: 22, actual, kickoff, lines: [{ line: 20.5, outcomeOver: actual > 20.5 ? 1 : 0 }, { line: 24.5, outcomeOver: actual > 24.5 ? 1 : 0 }] });
  }
  const result = trainTestNegativeBinomialComparison(rows);
  assert.equal(result.evidenceLevel, 'HELD_OUT_TEST_SPLIT');
  assert.equal(result.attempted, true);
  assert.equal(result.trainSample, 21);
  assert.equal(result.testSample, 9);
  assert.ok(Number.isFinite(result.dispersionPhiFitOnTrain));
  assert.ok(Number.isFinite(result.poissonTestBrierScore));
  assert.ok(Number.isFinite(result.negativeBinomialTestBrierScore));
  assert.ok(['poisson', 'negative_binomial'].includes(result.recommendedDistribution));
});

test('trainTestNegativeBinomialComparison refuses to run below the minimum fixture count', () => {
  const { trainTestNegativeBinomialComparison } = require('../../src/intelligence/shots-model-calibration.js');
  const result = trainTestNegativeBinomialComparison([{ predictedLambda: 22, actual: 20, kickoff: '2026-01-01T00:00:00Z', lines: [] }]);
  assert.equal(result.attempted, false);
  assert.equal(result.reason, 'INSUFFICIENT_SAMPLE_FOR_TRAIN_TEST_SPLIT');
});
