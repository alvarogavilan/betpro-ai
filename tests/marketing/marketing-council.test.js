import test from 'node:test';
import assert from 'node:assert/strict';
import { runMarketingCouncil } from '../../src/marketing/marketing-council.js';

const input = {
  timingObservations: [
    { id: 'MORNING', impressions: 1000, engagements: 40, clicks: 10, follows: 2, samples: 5 },
    { id: 'EVENING', impressions: 900, engagements: 65, clicks: 20, follows: 5, samples: 5 }
  ],
  xVariants: [
    { text: 'La cuota no cuenta toda la historia. BetPro AI cruza contexto, mercado y datos antes de elevar una oportunidad a revisión humana.', hookScore: 8, clarityScore: 9, evidenceScore: 9, interactionScore: 5, hypeRisk: 0 },
    { text: 'Ganaremos siempre con IA.', hookScore: 9, clarityScore: 5, evidenceScore: 0, interactionScore: 3, hypeRisk: 10 }
  ],
  hashtagObservations: [
    { tag: '#Futbol', relevance: 9, engagementRate: 6, conversionRate: 4, saturation: 8, source: 'account-analytics', observedAt: '2026-07-16T00:00:00Z' },
    { tag: '#BetProAI', relevance: 10, engagementRate: 5, conversionRate: 7, saturation: 2, source: 'account-analytics', observedAt: '2026-07-16T00:00:00Z' }
  ],
  benchmarks: [
    { source: 'verified-peer-analysis', pattern: 'Open with one concrete insight and close with a question.', observedAt: '2026-07-16T00:00:00Z' }
  ]
};

test('selects evidence-backed timing, copy and hashtags', () => {
  const result = runMarketingCouncil(input);
  assert.equal(result.ok, true);
  assert.equal(result.state, 'MANUAL_REVIEW_PACK_READY');
  assert.equal(result.recommendation.timing.id, 'EVENING');
  assert.match(result.recommendation.xCopy.text, /cuota/i);
  assert.equal(result.recommendation.hashtags[0].tag, '#BetProAI');
  assert.equal(result.safety.canPublish, false);
  assert.equal(result.council.length, 9);
});

test('fails closed without audience and benchmark evidence', () => {
  const result = runMarketingCouncil({ xVariants: input.xVariants });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('AUDIENCE_TIMING_EVIDENCE_REQUIRED'));
  assert.ok(result.blockers.includes('BENCHMARK_EVIDENCE_REQUIRED'));
  assert.ok(result.blockers.includes('VERIFIED_HASHTAGS_REQUIRED'));
});

test('blocks direct publishing attempts', () => {
  const result = runMarketingCouncil({ ...input, xPublish: true });
  assert.equal(result.ok, false);
  assert.ok(result.blockers.includes('PUBLISHING_DISABLED'));
});
