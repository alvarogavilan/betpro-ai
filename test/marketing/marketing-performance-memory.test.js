import test from 'node:test';
import assert from 'node:assert/strict';
import { recordMarketingOutcome, rankMarketingOutcomes } from '../../src/marketing/marketing-performance-memory.js';

test('records first-party campaign performance and derived rates', () => {
  const result = recordMarketingOutcome({
    campaignId: 'campaign-1',
    channel: 'X',
    publishedAt: '2026-07-16T10:00:00Z',
    format: 'SHORT_VIDEO',
    metrics: {
      impressions: 1000,
      engagements: 100,
      linkClicks: 50,
      followersGained: 20,
      telegramJoins: 10,
      videoViews: 500,
      videoCompletions: 250
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.memory.derived.engagementRate, 0.1);
  assert.equal(result.memory.derived.clickThroughRate, 0.05);
  assert.equal(result.memory.derived.telegramConversionRate, 0.2);
  assert.equal(result.memory.source, 'FIRST_PARTY_ACCOUNT_OBSERVATION');
});

test('rejects records without traceable campaign metadata', () => {
  const result = recordMarketingOutcome({ channel: 'X', publishedAt: 'bad-date' });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('CAMPAIGN_ID_REQUIRED'));
  assert.ok(result.blockers.includes('VALID_PUBLISHED_AT_REQUIRED'));
});

test('ranks campaigns by the selected business objective', () => {
  const first = recordMarketingOutcome({
    campaignId: 'first', channel: 'X', publishedAt: '2026-07-16T10:00:00Z',
    metrics: { impressions: 1000, engagements: 100, followersGained: 5 }
  }).memory;
  const second = recordMarketingOutcome({
    campaignId: 'second', channel: 'X', publishedAt: '2026-07-16T11:00:00Z',
    metrics: { impressions: 1000, engagements: 50, followersGained: 30 }
  }).memory;

  const ranked = rankMarketingOutcomes([first, second], 'FOLLOWER_GROWTH');
  assert.equal(ranked[0].campaignId, 'second');
  assert.equal(ranked[0].rank, 1);
});
