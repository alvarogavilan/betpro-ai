const PLAYER_PROP_TOPICS = Object.freeze([
  'shots',
  'shots_on_target',
  'expected_minutes',
  'starting_probability',
  'position_role',
  'per90_exposure',
  'xg_per_shot',
  'opponent_shot_suppression',
  'team_shot_share',
  'lineup_substitution_context',
  'game_state',
  'market_line_identity',
  'bookmaker_consensus',
  'calibration'
]);

function text(value) {
  return String(value ?? '').trim();
}

export function buildPlayerPropVideoResearchQueue(input = {}) {
  const sources = Array.isArray(input.sources) ? input.sources : [];
  const seen = new Set();
  const tasks = [];

  for (const source of sources) {
    const url = text(source.url);
    const title = text(source.title);
    const channel = text(source.channel);
    const key = text(source.videoId) ? `youtube:${text(source.videoId)}` : `url:${url.toLowerCase()}`;
    if (!url || seen.has(key)) continue;
    seen.add(key);

    const combined = [title, channel, text(source.description), ...(source.topics || [])].join(' ').toLowerCase();
    const matchedTopics = PLAYER_PROP_TOPICS.filter((topic) => combined.includes(topic.replaceAll('_', ' ')) || combined.includes(topic));
    tasks.push({
      key,
      url,
      title: title || null,
      channel: channel || null,
      language: text(source.language || 'unknown'),
      specialization: 'PLAYER_PROP_INTELLIGENCE',
      topics: matchedTopics.length ? matchedTopics : ['calibration'],
      state: 'DISCOVERED',
      productionEligible: false,
      requiredNext: [
        'SUMMARISE_CLAIM_WITHOUT_COPYING_TRANSCRIPT',
        'CORROBORATE_WITH_INDEPENDENT_SOURCE',
        'IMPLEMENT_AS_RESEARCH_ONLY_EXPERIMENT',
        'FREEZE_PARAMETERS_BEFORE_OOS',
        'VALIDATE_OUT_OF_SAMPLE'
      ],
      safeguards: {
        youtubeIsDiscoveryNotProof: true,
        magicWinningClaimsRejected: true,
        rawHitRateIsNotModelProbability: true,
        exactBet365MarketLineRequiredForPick: true,
        minimumThreeFreshBookmakersRequiredForPick: true,
        maxQuoteAgeSeconds: 900,
        hardPickGatesUnchanged: true,
        humanReviewRequired: true,
        automaticBetting: false
      }
    });
  }

  return {
    schemaVersion: 'betpro-video-intelligence-player-props-v1',
    workforce: {
      model: 'virtual-task-sharding',
      literalEmployeesClaimed: false,
      horizontallyShardable: true,
      targetLogicalTasks: Math.max(1, Math.floor(Number(input.targetLogicalTasks) || 1_000_000))
    },
    supportedTopics: PLAYER_PROP_TOPICS,
    count: tasks.length,
    tasks
  };
}

export function assessPlayerPropFindingForExperiment(finding = {}) {
  const blockers = [];
  if (finding.independentCorroboration !== true) blockers.push('INDEPENDENT_CORROBORATION_REQUIRED');
  if (finding.reproducibleMethod !== true) blockers.push('REPRODUCIBLE_METHOD_REQUIRED');
  if (finding.lookaheadFree !== true) blockers.push('LOOKAHEAD_FREE_REQUIRED');
  if (finding.parametersFrozenBeforeOos !== true) blockers.push('PARAMETERS_MUST_BE_FROZEN_BEFORE_OOS');
  if (finding.guaranteedProfitClaim === true) blockers.push('GUARANTEED_PROFIT_CLAIM_REJECTED');
  return {
    ok: blockers.length === 0,
    state: blockers.length === 0 ? 'EXPERIMENT_READY' : 'DISCOVERY_ONLY',
    blockers
  };
}

export { PLAYER_PROP_TOPICS };
export default { buildPlayerPropVideoResearchQueue, assessPlayerPropFindingForExperiment };
