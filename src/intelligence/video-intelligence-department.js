const PROMOTION_STATES = Object.freeze([
  'DISCOVERED',
  'SUMMARISED',
  'CORROBORATED',
  'EXPERIMENT_READY',
  'VALIDATED_OOS',
  'PRODUCTION_CANDIDATE',
  'REJECTED'
]);

const LIVE_STAGES = Object.freeze([
  'LIVE_FIXTURES',
  'BET365_CATALOG',
  'BET365_PAYLOAD',
  'LIVE_STATISTICS',
  'MARKET_SIGNALS',
  'MARKET_DEPTH',
  'PROBABILITY',
  'VALUE',
  'EVIDENCE',
  'COMMITTEE',
  'SHADOW_LEDGER',
  'PENDING_HUMAN_REVIEW',
  'DISTRIBUTION'
]);

const MAGIC_CLAIM_PATTERNS = Object.freeze([
  /guaranteed\s+(profit|win)/i,
  /sure\s*bet/i,
  /fixed\s*match/i,
  /100\s*%\s*(win|winning|profit)/i,
  /never\s+lose/i,
  /martingale/i,
  /double\s+(your|the)\s+(stake|bet)/i,
  /chasing\s+loss/i
]);

const TOPIC_STAGE_RULES = Object.freeze([
  { pattern: /(rate.?limit|cache|provider|api|quota|backoff|odds.?feed)/i, stage: 'BET365_PAYLOAD' },
  { pattern: /(bet365|bookmaker|market.?microstructure|odds.?movement|price.?discovery)/i, stage: 'BET365_CATALOG' },
  { pattern: /(xg|expected.?goal|shots?|pressure|dangerous|possession|red.?card|substitution|game.?state|pace)/i, stage: 'LIVE_STATISTICS' },
  { pattern: /(momentum|signal|attacking.?event|territorial)/i, stage: 'MARKET_SIGNALS' },
  { pattern: /(consensus|vig|margin|three.?book|3.?book|market.?depth)/i, stage: 'MARKET_DEPTH' },
  { pattern: /(calibration|brier|log.?loss|probability|model)/i, stage: 'PROBABILITY' },
  { pattern: /(value|expected.?value|positive.?ev|clv|closing.?line)/i, stage: 'VALUE' },
  { pattern: /(historical|evidence|news|injury|lineup|tactical)/i, stage: 'EVIDENCE' },
  { pattern: /(twitter|\bx\b|telegram|growth|content|distribution|followers?)/i, stage: 'DISTRIBUTION' }
]);

function text(value) {
  return String(value ?? '').trim();
}

function sourceKey(source = {}) {
  const videoId = text(source.videoId);
  if (videoId) return `youtube:${videoId}`;
  const url = text(source.url).toLowerCase();
  if (url) return `url:${url}`;
  return `title:${text(source.channel).toLowerCase()}::${text(source.title).toLowerCase()}`;
}

function sourceText(source = {}) {
  return [
    source.title,
    source.channel,
    source.description,
    ...(Array.isArray(source.topics) ? source.topics : []),
    ...(Array.isArray(source.claims) ? source.claims : [])
  ].map(text).filter(Boolean).join(' ');
}

export function classifyVideoResearchSource(source = {}) {
  const combined = sourceText(source);
  const magicClaims = MAGIC_CLAIM_PATTERNS.filter((pattern) => pattern.test(combined)).map((pattern) => pattern.source);
  const mappedRule = TOPIC_STAGE_RULES.find((rule) => rule.pattern.test(combined));
  const stage = mappedRule?.stage || 'EVIDENCE';
  const promotionalRisk = magicClaims.length > 0 ? 'HIGH' : /tipster|tips?|picks?|winning/i.test(combined) ? 'MEDIUM' : 'LOW';

  return {
    key: sourceKey(source),
    stage,
    promotionalRisk,
    magicClaims,
    admissibleForDiscovery: Boolean(text(source.url) || text(source.videoId)),
    canChangeProductionDirectly: false
  };
}

function blockerToStage(blocker) {
  const value = text(blocker).toUpperCase();
  if (!value) return null;
  if (/NO_LIVE_FIXTURES|FIXTURE/.test(value)) return 'LIVE_FIXTURES';
  if (/CATALOG|EVENT_NOT_FOUND/.test(value)) return 'BET365_CATALOG';
  if (/RATE_LIMIT|PAYLOAD|ODDS_API|QUOTE/.test(value)) return 'BET365_PAYLOAD';
  if (/STAT/.test(value)) return 'LIVE_STATISTICS';
  if (/SIGNAL/.test(value)) return 'MARKET_SIGNALS';
  if (/BOOKMAKER|MARKET_DEPTH|CONSENSUS/.test(value)) return 'MARKET_DEPTH';
  if (/PROBABILITY|CALIBRATION/.test(value)) return 'PROBABILITY';
  if (/VALUE|EV/.test(value)) return 'VALUE';
  if (/EVIDENCE|NEWS|LINEUP|HISTOR/.test(value)) return 'EVIDENCE';
  if (/COMMITTEE|VETO/.test(value)) return 'COMMITTEE';
  if (/SHADOW/.test(value)) return 'SHADOW_LEDGER';
  if (/PENDING_HUMAN_REVIEW|HUMAN_REVIEW/.test(value)) return 'PENDING_HUMAN_REVIEW';
  if (/TELEGRAM|TWITTER|\bX\b|DISTRIBUT/.test(value)) return 'DISTRIBUTION';
  return null;
}

export function buildVideoResearchWorkQueue(input = {}) {
  const sources = Array.isArray(input.sources) ? input.sources : [];
  const currentStage = blockerToStage(input.currentLiveBlocker);
  const seen = new Set();
  const tasks = [];

  for (const source of sources) {
    const classification = classifyVideoResearchSource(source);
    if (seen.has(classification.key)) continue;
    seen.add(classification.key);

    if (!classification.admissibleForDiscovery) continue;

    const p0 = currentStage && classification.stage === currentStage;
    const rejectedAtTriage = classification.promotionalRisk === 'HIGH';
    tasks.push({
      sourceKey: classification.key,
      videoId: text(source.videoId) || null,
      url: text(source.url) || null,
      title: text(source.title) || null,
      channel: text(source.channel) || null,
      language: text(source.language || 'unknown'),
      mappedLiveStage: classification.stage,
      priority: p0 ? 'P0' : classification.stage === 'DISTRIBUTION' ? 'P2' : 'P1',
      state: rejectedAtTriage ? 'REJECTED' : 'DISCOVERED',
      rejectionReason: rejectedAtTriage ? 'UNVERIFIABLE_OR_MAGIC_WINNING_CLAIM' : null,
      requiredNext: rejectedAtTriage ? null : 'SUMMARISE_AND_CORROBORATE',
      productionEligible: false,
      safeguards: {
        independentCorroborationRequired: true,
        frozenOutOfSampleValidationRequired: true,
        hardPickGatesUnchanged: true,
        automaticBetting: false
      }
    });
  }

  tasks.sort((a, b) => {
    const weight = { P0: 0, P1: 1, P2: 2 };
    return weight[a.priority] - weight[b.priority] || a.sourceKey.localeCompare(b.sourceKey);
  });

  return {
    schemaVersion: 'betpro-video-intelligence-work-queue-v1',
    currentLiveBlocker: text(input.currentLiveBlocker) || null,
    currentLiveStage: currentStage,
    logicalWorkforce: {
      model: 'agent-swarm-work-queue',
      literalEmployeesClaimed: false,
      horizontallyShardable: true,
      maxLogicalTasks: Number.isFinite(Number(input.maxLogicalTasks)) ? Math.max(1, Math.floor(Number(input.maxLogicalTasks))) : 1_000_000
    },
    promotionStates: PROMOTION_STATES,
    liveStages: LIVE_STAGES,
    counts: {
      input: sources.length,
      unique: tasks.length,
      p0: tasks.filter((task) => task.priority === 'P0').length,
      rejected: tasks.filter((task) => task.state === 'REJECTED').length
    },
    tasks
  };
}

export function canPromoteVideoFinding(finding = {}) {
  const state = text(finding.state).toUpperCase();
  const corroborated = finding.independentCorroboration === true;
  const oos = finding.frozenOutOfSampleValidated === true;
  const gates = finding.hardPickGatesUnchanged === true;
  const noAutomaticBetting = finding.automaticBetting !== true;
  const blockers = [];

  if (state !== 'VALIDATED_OOS') blockers.push('VALIDATED_OOS_REQUIRED');
  if (!corroborated) blockers.push('INDEPENDENT_CORROBORATION_REQUIRED');
  if (!oos) blockers.push('FROZEN_OOS_VALIDATION_REQUIRED');
  if (!gates) blockers.push('HARD_PICK_GATES_MUST_REMAIN_UNCHANGED');
  if (!noAutomaticBetting) blockers.push('AUTOMATIC_BETTING_PROHIBITED');

  return {
    ok: blockers.length === 0,
    nextState: blockers.length === 0 ? 'PRODUCTION_CANDIDATE' : state || 'DISCOVERED',
    blockers
  };
}

export default {
  classifyVideoResearchSource,
  buildVideoResearchWorkQueue,
  canPromoteVideoFinding
};
