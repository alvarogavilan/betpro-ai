const CHANNELS = Object.freeze(['X','TELEGRAM_FREE','TELEGRAM_PRIVATE']);
const CONTENT_PILLARS = Object.freeze(['BIG_LIVE_ALERT','PREMATCH_THESIS','RESULT_PROOF','EDUCATION','TRANSPARENCY']);

function number(value) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; }
function text(value) { return String(value ?? '').trim(); }

export function buildFollowerGrowthPlan({ baseline = {}, approvedPicks = [], now = new Date().toISOString() } = {}) {
  const followers = number(baseline.followers);
  const subscribers = number(baseline.telegramFreeSubscribers);
  const picks = Array.isArray(approvedPicks) ? approvedPicks : [];
  const live = picks.filter((pick) => text(pick.mode).toUpperCase() === 'LIVE');
  const prematch = picks.filter((pick) => text(pick.mode).toUpperCase() === 'PREMATCH');
  const proof = picks.filter((pick) => ['WON','LOST','VOID'].includes(text(pick.result).toUpperCase()));

  const queue = [
    { id: 'publish-big-live', priority: 'P0', pillar: 'BIG_LIVE_ALERT', channel: 'TELEGRAM_FREE', ready: live.length > 0, count: live.length, requirement: 'VERIFIED_LIVE_PICK' },
    { id: 'publish-pre-thesis', priority: 'P0', pillar: 'PREMATCH_THESIS', channel: 'TELEGRAM_PRIVATE', ready: prematch.length > 0, count: prematch.length, requirement: 'VERIFIED_PREMATCH_PICK' },
    { id: 'publish-result-proof', priority: 'P0', pillar: 'RESULT_PROOF', channel: 'X', ready: proof.length > 0, count: proof.length, requirement: 'SETTLED_PICK_WITH_LEDGER_REFERENCE' },
    { id: 'publish-method-education', priority: 'P1', pillar: 'EDUCATION', channel: 'X', ready: true, count: 1, requirement: 'NO_GUARANTEED_RETURNS_CLAIM' },
    { id: 'publish-transparency', priority: 'P1', pillar: 'TRANSPARENCY', channel: 'TELEGRAM_FREE', ready: true, count: 1, requirement: 'AUDITED_RECORD' }
  ];

  return {
    model: 'betpro-follower-growth-os-v1',
    generatedAt: now,
    baseline: { followers, telegramFreeSubscribers: subscribers },
    targets: {
      sevenDayFollowers: Math.max(followers + 25, Math.ceil(followers * 1.15)),
      sevenDayTelegramFree: Math.max(subscribers + 20, Math.ceil(subscribers * 1.2)),
      dailyQualifiedPosts: 3
    },
    channels: CHANNELS,
    pillars: CONTENT_PILLARS,
    queue,
    readyActions: queue.filter((item) => item.ready).length,
    blockedActions: queue.filter((item) => !item.ready).length,
    prohibitedClaims: ['GUARANTEED_PROFIT','RISK_FREE','CERTAIN_WIN','FAKE_TRACK_RECORD'],
    automaticXPublishingEnabled: false,
    automaticBettingEnabled: false,
    externalEffectsExecuted: false
  };
}

export default { buildFollowerGrowthPlan };
