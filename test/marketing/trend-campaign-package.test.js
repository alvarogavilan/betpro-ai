import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrendCampaignPackage } from '../../src/marketing/trend-campaign-package.js';

test('builds a copy-ready multichannel trend package', () => {
  const result = buildTrendCampaignPackage({
    trend: 'Final mundialista',
    objective: 'REACH',
    evidence: [{ source: 'official-schedule', observedAt: '2026-07-16T00:00:00Z' }],
    hashtags: ['WorldCupFinal', 'SpainArgentina'],
    recommendedWindow: '2026-07-19T18:30:00+02:00',
    timingSource: 'FIRST_PARTY_ACCOUNT_OBSERVATION'
  });

  assert.equal(result.ok, true);
  assert.equal(result.state, 'READY_FOR_HUMAN_REVIEW');
  assert.equal(result.package.xVariants.length, 3);
  assert.ok(result.package.xVariants.every((item) => item.length <= 280));
  assert.equal(result.package.video.durationSeconds, 20);
  assert.equal(result.package.publishingEnabled, false);
  assert.equal(result.package.humanReviewRequired, true);
});

test('blocks unlicensed commercial use of a real person likeness or cloned voice', () => {
  const result = buildTrendCampaignPackage({
    trend: 'Final mundialista',
    evidence: [{ source: 'official-schedule' }],
    realPeople: ['Player A', 'Player B'],
    usesRealPersonLikeness: true,
    usesClonedVoice: true,
    hasCommercialRightsLicense: false
  });

  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('COMMERCIAL_LIKENESS_OR_VOICE_LICENSE_REQUIRED'));
});

test('allows licensed real-person creative while keeping publication disabled', () => {
  const result = buildTrendCampaignPackage({
    trend: 'Final mundialista',
    evidence: [{ source: 'official-schedule' }],
    realPeople: ['Player A'],
    usesRealPersonLikeness: true,
    hasCommercialRightsLicense: true
  });

  assert.equal(result.ok, true);
  assert.equal(result.package.externalEffectsAllowed, false);
});
