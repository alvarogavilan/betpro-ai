function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function text(value) {
  return String(value ?? '').trim();
}

export function evaluateLiveSignalEvidence(signal = {}, now = new Date().toISOString()) {
  const blockers = [];
  const minute = number(signal.minute);
  const observedAt = Date.parse(signal.observedAt || '');
  const evaluatedAt = Date.parse(now);
  const ageSeconds = Number.isFinite(observedAt) && Number.isFinite(evaluatedAt)
    ? Math.max(0, Math.floor((evaluatedAt - observedAt) / 1000))
    : Infinity;

  const stats = signal.stats && typeof signal.stats === 'object' ? signal.stats : {};
  const shots = number(stats.shots);
  const shotsOnTarget = number(stats.shotsOnTarget);
  const dangerousAttacks = number(stats.dangerousAttacks);
  const corners = number(stats.corners);
  const sportsThesis = text(signal.sportsThesis);
  const market = text(signal.market);
  const selection = text(signal.selection);

  if (signal.live !== true) blockers.push('LIVE_SIGNAL_REQUIRED');
  if (minute < 1 || minute > 120) blockers.push('VALID_LIVE_MINUTE_REQUIRED');
  if (ageSeconds > 90) blockers.push('LIVE_EVIDENCE_STALE');
  if (!market || !selection) blockers.push('MARKET_SELECTION_REQUIRED');
  if (shots + dangerousAttacks + corners <= 0) blockers.push('LIVE_STATS_REQUIRED');
  if (shotsOnTarget > shots) blockers.push('INVALID_LIVE_STATS');
  if (sportsThesis.length < 40) blockers.push('SPORTING_THESIS_REQUIRED');
  if (signal.publish === true || signal.telegramSend === true || signal.xPublish === true || signal.placeBet === true) {
    blockers.push('EXTERNAL_EFFECTS_DISABLED');
  }

  const approved = blockers.length === 0;
  return {
    approved,
    state: approved ? 'LIVE_SIGNAL_READY_FOR_COMMITTEE' : 'LIVE_SIGNAL_BLOCKED',
    evidence: {
      minute,
      observedAt: signal.observedAt || null,
      ageSeconds: Number.isFinite(ageSeconds) ? ageSeconds : null,
      stats: { shots, shotsOnTarget, dangerousAttacks, corners },
      sportsThesis,
      market,
      selection
    },
    blockers,
    safety: {
      committeeRequired: true,
      humanReviewRequired: true,
      dryRun: true,
      externalEffectsAllowed: false
    }
  };
}

export default { evaluateLiveSignalEvidence };
