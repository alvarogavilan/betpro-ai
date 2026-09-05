function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, finiteNumber(value, min)));
}

function firstValue(source, paths, fallback = null) {
  for (const path of paths) {
    const value = path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), source);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return fallback;
}

function normalizeScore(input) {
  const overallScore = clamp(firstValue(input, ['overallScore', 'betProScore', 'score', 'globalScore', 'intelligence.betProScore', 'forecast.confidence', 'confidence'], 0));
  const confidence = clamp(firstValue(input, ['confidence', 'confianza', 'forecast.confidence', 'intelligence.confidence', 'probability.confidence'], overallScore));
  const riskRaw = firstValue(input, ['risk', 'riskScore', 'risk.score', 'risk.level'], null);
  const risk = typeof riskRaw === 'string'
    ? ({ bajo: 25, low: 25, medio: 50, medium: 50, alto: 75, high: 75 }[riskRaw.toLowerCase()] ?? 100 - confidence)
    : (riskRaw === null ? clamp(100 - confidence) : clamp(riskRaw, 0, 100));

  // P0 2026-09-05: a missing model edge/EV is not the same thing as a real 0% edge/EV.
  // Keep null through normalization so downstream observability can distinguish
  // MODEL_NOT_EVALUATED / MODEL_METRICS_MISSING from a genuine non-positive model verdict.
  // For ranking only, null still contributes zero positive-value boost, so this does not loosen
  // any Value gate or make an unevaluated opportunity publishable.
  const expectedEdgeRaw = firstValue(input, ['expectedEdge', 'edge', 'edgePct', 'value.expectedEdge', 'intelligence.edgePct'], null);
  const expectedEdge = expectedEdgeRaw === null ? null : finiteNumber(expectedEdgeRaw, null);
  const expectedValueRaw = firstValue(input, ['expectedValue', 'ev', 'evPct', 'value.expectedValue', 'value.evPct', 'intelligence.expectedValue'], null);
  const expectedValue = expectedValueRaw === null
    ? (Number.isFinite(expectedEdge) ? expectedEdge : null)
    : finiteNumber(expectedValueRaw, null);
  const dataQuality = clamp(firstValue(input, ['dataQuality', 'quality', 'qualityScore', 'readinessPct', 'publishGate.dataQuality'], confidence > 0 ? confidence : 0));

  const positiveValueBoost = Math.max(0, Math.min(20, (Number.isFinite(expectedValue) ? expectedValue : 0) * 2));
  const riskPenalty = Math.max(0, risk - 70) * 0.6;
  const deterministicScore = clamp((overallScore * 0.34) + (confidence * 0.24) + (dataQuality * 0.18) + ((100 - risk) * 0.12) + positiveValueBoost - riskPenalty, 0, 100);

  return { overallScore: Math.round(deterministicScore), confidence, risk, expectedEdge, expectedValue, dataQuality };
}

function normalizePriority({ blocked, radarState, overallScore, confidence, dataQuality, expectedValue }) {
  if (blocked) return 'REJECTED';
  if (Number.isFinite(expectedValue) && expectedValue >= 8 && overallScore >= 80 && confidence >= 70 && dataQuality >= 70) return 'CRITICAL';
  if (radarState === 'IGNORED' && dataQuality <= 0 && confidence <= 0) return 'REJECTED';
  if (overallScore >= 85) return 'CRITICAL';
  if (overallScore >= 70) return 'HIGH';
  if (overallScore >= 45) return 'MEDIUM';
  return 'LOW';
}

module.exports = { finiteNumber, clamp, firstValue, normalizeScore, normalizePriority };
