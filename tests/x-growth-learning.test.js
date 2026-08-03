import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGrowthDelta,
  rankGrowthFormats,
  recommendGrowthFormat,
  scoreGrowthResult
} from '../src/marketing/x-growth-learning.js';

test('calculates non-negative metric deltas between X snapshots', () => {
  const delta = calculateGrowthDelta(
    { postId: '10001', format: 'event-proof', eventType: 'goal', impressions: 100, profileVisits: 4, followersGained: 1, reposts: 2, replies: 1, telegramClicks: 3 },
    { postId: '10001', format: 'event-proof', eventType: 'goal', impressions: 350, profileVisits: 15, followersGained: 5, reposts: 8, replies: 4, telegramClicks: 12 }
  );
  assert.equal(delta.impressions, 250);
  assert.equal(delta.profileVisits, 11);
  assert.equal(delta.followersGained, 4);
  assert.equal(delta.telegramClicks, 9);
});

test('scores follower conversion and Telegram CTR above empty engagement', () => {
  const converting = scoreGrowthResult({ postId: '10002', impressions: 1000, profileVisits: 40, followersGained: 12, reposts: 8, replies: 5, telegramClicks: 30 });
  const vanity = scoreGrowthResult({ postId: '10003', impressions: 1000, profileVisits: 40, followersGained: 0, reposts: 40, replies: 20, telegramClicks: 0 });
  assert.ok(converting.score > vanity.score);
  assert.equal(converting.telegramCtr, 0.03);
  assert.equal(converting.followerConversionRate, 0.012);
});

test('aggregates and ranks formats only after minimum evidence', () => {
  const ranking = rankGrowthFormats([
    { postId: '10004', format: 'verified-event', eventType: 'lineup', impressions: 1000, profileVisits: 50, followersGained: 15, reposts: 12, replies: 8, telegramClicks: 35 },
    { postId: '10005', format: 'verified-event', eventType: 'lineup', impressions: 800, profileVisits: 32, followersGained: 10, reposts: 9, replies: 6, telegramClicks: 20 },
    { postId: '10006', format: 'generic-phrase', eventType: 'none', impressions: 2000, profileVisits: 20, followersGained: 2, reposts: 5, replies: 2, telegramClicks: 4 },
    { postId: '10007', format: 'untested', eventType: 'injury', impressions: 20, profileVisits: 10, followersGained: 5, telegramClicks: 8 }
  ], { minimumImpressions: 100 });
  assert.equal(ranking.length, 2);
  assert.equal(ranking[0].format, 'verified-event');
  assert.equal(ranking[0].posts, 2);
  assert.equal(ranking[0].rank, 1);
});

test('fails closed when there is not enough measured evidence', () => {
  const result = recommendGrowthFormat([
    { postId: '10008', format: 'event-proof', eventType: 'goal', impressions: 40, followersGained: 4, telegramClicks: 5 }
  ], { minimumImpressions: 100 });
  assert.equal(result.ok, false);
  assert.equal(result.blocker, 'X_GROWTH_EVIDENCE_INSUFFICIENT');
  assert.equal(result.recommendation, null);
});

test('recommends the best observed event-format pair without authorizing publication', () => {
  const result = recommendGrowthFormat([
    { postId: '10009', format: 'market-movement', eventType: 'odds-shift', impressions: 1200, profileVisits: 60, followersGained: 18, reposts: 14, replies: 10, telegramClicks: 42 },
    { postId: '10010', format: 'match-context', eventType: 'goal', impressions: 1200, profileVisits: 35, followersGained: 6, reposts: 20, replies: 12, telegramClicks: 10 }
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.recommendation.format, 'market-movement');
  assert.equal(result.recommendation.eventType, 'odds-shift');
  assert.equal('publish' in result.recommendation, false);
  assert.equal('humanReviewApproved' in result.recommendation, false);
});
