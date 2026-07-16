const COUNCIL = Object.freeze([
  { id: 'STRATEGIST', focus: 'campaign objective and audience fit' },
  { id: 'COPY_CHIEF', focus: 'hook, clarity, proof and call to action' },
  { id: 'GROWTH_ANALYST', focus: 'timing, engagement and conversion history' },
  { id: 'SOCIAL_LISTENER', focus: 'topic relevance and community language' },
  { id: 'VIDEO_DIRECTOR', focus: 'short-form storyboard and retention beats' },
  { id: 'VISUAL_DESIGNER', focus: 'graphics, stickers, emojis and pizarra scenes' },
  { id: 'BENCHMARK_RESEARCHER', focus: 'patterns observed in high-performing peers' },
  { id: 'BRAND_GUARDIAN', focus: 'credibility, responsible betting and consistency' },
  { id: 'DEVILS_ADVOCATE', focus: 'reject hype, unsupported claims and weak evidence' }
]);

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function normalize(value) {
  return String(value ?? '').trim();
}

function scoreTiming(slot = {}) {
  const impressions = finite(slot.impressions);
  const engagements = finite(slot.engagements);
  const clicks = finite(slot.clicks);
  const follows = finite(slot.follows);
  const samples = Math.max(1, finite(slot.samples, 1));
  return ((engagements * 2) + (clicks * 3) + (follows * 5)) / samples + Math.log10(impressions + 1);
}

function rankHashtags(items = []) {
  return items
    .filter((item) => normalize(item.tag).startsWith('#'))
    .map((item) => ({
      tag: normalize(item.tag),
      score: finite(item.relevance) * 4 + finite(item.engagementRate) * 3 + finite(item.conversionRate) * 5 - finite(item.saturation) * 2,
      source: normalize(item.source),
      observedAt: normalize(item.observedAt)
    }))
    .filter((item) => item.source && item.observedAt)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

function scoreVariant(variant = {}) {
  const text = normalize(variant.text);
  const hook = finite(variant.hookScore);
  const clarity = finite(variant.clarityScore);
  const evidence = finite(variant.evidenceScore);
  const interaction = finite(variant.interactionScore);
  const hypePenalty = finite(variant.hypeRisk) * 4;
  const lengthPenalty = text.length > 280 ? 100 : 0;
  return hook * 3 + clarity * 3 + evidence * 4 + interaction * 2 - hypePenalty - lengthPenalty;
}

export function runMarketingCouncil(input = {}) {
  const blockers = [];
  if (input.publish === true || input.xPublish === true || input.telegramSend === true) blockers.push('PUBLISHING_DISABLED');

  const timing = Array.isArray(input.timingObservations) ? input.timingObservations : [];
  const variants = Array.isArray(input.xVariants) ? input.xVariants : [];
  const benchmarks = Array.isArray(input.benchmarks) ? input.benchmarks : [];
  if (!timing.length) blockers.push('AUDIENCE_TIMING_EVIDENCE_REQUIRED');
  if (!variants.length) blockers.push('COPY_VARIANTS_REQUIRED');
  if (!benchmarks.length) blockers.push('BENCHMARK_EVIDENCE_REQUIRED');

  const bestTiming = timing
    .map((slot) => ({ ...slot, score: scoreTiming(slot) }))
    .sort((a, b) => b.score - a.score)[0] || null;
  const bestCopy = variants
    .map((variant) => ({ ...variant, text: normalize(variant.text), score: scoreVariant(variant) }))
    .sort((a, b) => b.score - a.score)[0] || null;
  const hashtags = rankHashtags(input.hashtagObservations);

  if (bestCopy?.text?.length > 280) blockers.push('X_COPY_TOO_LONG');
  if (!hashtags.length) blockers.push('VERIFIED_HASHTAGS_REQUIRED');

  return {
    ok: blockers.length === 0,
    state: blockers.length ? 'BLOCKED' : 'MANUAL_REVIEW_PACK_READY',
    council: COUNCIL,
    recommendation: blockers.length ? null : {
      timing: bestTiming,
      xCopy: bestCopy,
      hashtags,
      placement: {
        hook: 'first line',
        proof: 'middle',
        callToAction: 'final line',
        hashtags: 'end, limited to verified relevant tags'
      },
      interactiveAssets: {
        shortVideo: { format: 'vertical', durationSeconds: 20, structure: ['HOOK', 'BETPRO_PIZARRA', 'ONE_VERIFIABLE_INSIGHT', 'QUESTION_OR_CTA'] },
        stickerSet: ['VALUE_DETECTED', 'LIVE_RADAR', 'HUMAN_REVIEW', 'NO_BET_NO_PICK'],
        emojiPolicy: 'Use only when they improve scanning; never replace evidence.'
      },
      benchmarkLearning: benchmarks.map((item) => ({
        source: normalize(item.source),
        pattern: normalize(item.pattern),
        observedAt: normalize(item.observedAt),
        copyAllowed: false,
        adaptPrincipleOnly: true
      }))
    },
    blockers,
    safety: {
      draftOnly: true,
      humanReviewRequired: true,
      canPublish: false,
      canSendTelegram: false,
      canPostX: false,
      noGuaranteedReachClaims: true,
      noCopiedCompetitorContent: true
    }
  };
}

export { COUNCIL };
export default { runMarketingCouncil, COUNCIL };
