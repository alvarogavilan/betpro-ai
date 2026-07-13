const MODEL = 'data-reliability-engine-v1';

function number(value, fallback = null) {
  if (value === null || value === undefined || String(value).trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function timestamp(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function clamp(value, minimum = 0, maximum = 100) {
  return Math.min(maximum, Math.max(minimum, value));
}

function requiredLiveStats(snapshot = {}) {
  return [
    snapshot.minute,
    snapshot.scoreHome,
    snapshot.scoreAway,
    snapshot.shotsHome,
    snapshot.shotsAway,
    snapshot.shotsOnTargetHome,
    snapshot.shotsOnTargetAway,
    snapshot.xgHome,
    snapshot.xgAway
  ].every((value) => number(value) !== null);
}

export function evaluateDataReliability(input = {}) {
  const snapshot = input.snapshot || {};
  const now = timestamp(input.now) || new Date();
  const observedAt = timestamp(snapshot.observedAt);
  const liveMode = snapshot.liveMode === true;
  const maximumLiveAgeSeconds = Math.max(1, Math.floor(number(input.maximumLiveAgeSeconds, 120) ?? 120));
  const minimumReliabilityScore = clamp(number(input.minimumReliabilityScore, 75) ?? 75);
  const providerAgreement = clamp(number(input.providerAgreementScore, 0) ?? 0);
  const historicalQuality = clamp(number(input.historicalQualityScore, 0) ?? 0);
  const dataQuality = clamp(number(input.dataQualityScore, snapshot.dataQualityScore ?? 0) ?? 0);
  const observedAgeSeconds = observedAt ? (now.getTime() - observedAt.getTime()) / 1000 : null;

  const checks = {
    bet365Verified: snapshot.bet365Verified === true,
    observedAtValid: observedAt !== null && observedAgeSeconds !== null && observedAgeSeconds >= 0,
    liveFresh: !liveMode || (observedAgeSeconds !== null && observedAgeSeconds <= maximumLiveAgeSeconds),
    liveStatsComplete: !liveMode || requiredLiveStats(snapshot),
    providerAgreementSufficient: providerAgreement >= 70,
    historicalQualitySufficient: historicalQuality >= 70,
    baseDataQualitySufficient: dataQuality >= 70
  };

  const componentScores = {
    bet365: checks.bet365Verified ? 100 : 0,
    freshness: checks.observedAtValid ? (checks.liveFresh ? 100 : 0) : 0,
    liveCompleteness: checks.liveStatsComplete ? 100 : 0,
    providerAgreement,
    historicalQuality,
    dataQuality
  };

  const reliabilityScore = Math.round((
    componentScores.bet365 * 0.2 +
    componentScores.freshness * 0.2 +
    componentScores.liveCompleteness * 0.2 +
    componentScores.providerAgreement * 0.15 +
    componentScores.historicalQuality * 0.1 +
    componentScores.dataQuality * 0.15
  ) * 100) / 100;

  const blockers = [
    ...(!checks.bet365Verified ? ['BET365_MARKET_REQUIRED'] : []),
    ...(!checks.observedAtValid ? ['OBSERVED_AT_REQUIRED'] : []),
    ...(!checks.liveFresh ? ['LIVE_EVIDENCE_STALE'] : []),
    ...(!checks.liveStatsComplete ? ['LIVE_STATS_INCOMPLETE'] : []),
    ...(!checks.providerAgreementSufficient ? ['PROVIDER_DISAGREEMENT'] : []),
    ...(!checks.historicalQualitySufficient ? ['HISTORICAL_DATA_QUALITY_LOW'] : []),
    ...(!checks.baseDataQualitySufficient ? ['DATA_QUALITY_LOW'] : []),
    ...(reliabilityScore < minimumReliabilityScore ? ['DATA_RELIABILITY_BELOW_THRESHOLD'] : [])
  ];

  return {
    model: MODEL,
    reliable: blockers.length === 0,
    reliabilityScore,
    minimumReliabilityScore,
    observedAgeSeconds: observedAgeSeconds === null ? null : Math.round(observedAgeSeconds * 100) / 100,
    checks,
    componentScores,
    blockers,
    safety: {
      publish: false,
      telegram: false,
      x: false,
      betting: false,
      payments: false,
      humanReviewRequired: true
    }
  };
}

export const DATA_RELIABILITY_ENGINE = Object.freeze({ MODEL });
