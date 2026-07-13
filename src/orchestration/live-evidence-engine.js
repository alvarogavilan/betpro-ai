const MIN_MINUTE = 8;
const MAX_MINUTE = 88;
const MAX_STATS_AGE_MS = 3 * 60 * 1000;

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function firstNumber(source, keys) {
  for (const key of keys) {
    const value = number(source?.[key]);
    if (value !== null) return value;
  }
  return null;
}

function normalizeLiveStats(event = {}) {
  const raw = event.liveStats || event.statistics || event.fixture?.statistics || {};
  const home = raw.home || raw.local || raw.homeTeam || {};
  const away = raw.away || raw.visitor || raw.awayTeam || {};
  return {
    timestamp: raw.timestamp || raw.updatedAt || event.statsTimestamp || null,
    home: {
      shots: firstNumber(home, ['shots', 'totalShots', 'shotsTotal']),
      shotsOnTarget: firstNumber(home, ['shotsOnTarget', 'onTarget', 'shots_on_goal']),
      dangerousAttacks: firstNumber(home, ['dangerousAttacks', 'dangerous_attacks']),
      corners: firstNumber(home, ['corners', 'cornerKicks']),
      possession: firstNumber(home, ['possession', 'ballPossession']),
      xg: firstNumber(home, ['xg', 'expectedGoals'])
    },
    away: {
      shots: firstNumber(away, ['shots', 'totalShots', 'shotsTotal']),
      shotsOnTarget: firstNumber(away, ['shotsOnTarget', 'onTarget', 'shots_on_goal']),
      dangerousAttacks: firstNumber(away, ['dangerousAttacks', 'dangerous_attacks']),
      corners: firstNumber(away, ['corners', 'cornerKicks']),
      possession: firstNumber(away, ['possession', 'ballPossession']),
      xg: firstNumber(away, ['xg', 'expectedGoals'])
    }
  };
}

function sideForSelection(selection) {
  if (selection === 'home') return 'home';
  if (selection === 'away') return 'away';
  return null;
}

function delta(stats, key, side) {
  const other = side === 'home' ? 'away' : 'home';
  const selected = stats[side]?.[key];
  const rival = stats[other]?.[key];
  if (selected === null || rival === null) return null;
  return selected - rival;
}

function freshStats(stats, nowMs) {
  const parsed = Date.parse(stats.timestamp || '');
  return Number.isFinite(parsed) && nowMs >= parsed && nowMs - parsed <= MAX_STATS_AGE_MS;
}

function evaluateLiveEvidence(event = {}, opportunity = {}, nowMs = Date.now()) {
  const blockers = [];
  const minute = number(event.minute ?? event.fixture?.minute);
  const selection = opportunity.selection || event.selection;
  const side = sideForSelection(selection);
  const stats = normalizeLiveStats(event);

  if (minute === null || minute < MIN_MINUTE || minute > MAX_MINUTE) blockers.push('LIVE_MINUTE_OUTSIDE_DECISION_WINDOW');
  if (!freshStats(stats, nowMs)) blockers.push('LIVE_STATS_STALE');
  if (!side) blockers.push('LIVE_SELECTION_NOT_DIRECTIONAL');

  const shotsDelta = side ? delta(stats, 'shots', side) : null;
  const onTargetDelta = side ? delta(stats, 'shotsOnTarget', side) : null;
  const dangerDelta = side ? delta(stats, 'dangerousAttacks', side) : null;
  const cornersDelta = side ? delta(stats, 'corners', side) : null;
  const xgDelta = side ? delta(stats, 'xg', side) : null;

  const availableSignals = [shotsDelta, onTargetDelta, dangerDelta, cornersDelta, xgDelta].filter(value => value !== null);
  if (availableSignals.length < 3) blockers.push('LIVE_EVIDENCE_INSUFFICIENT');

  const statisticalApproves = (
    (onTargetDelta !== null && onTargetDelta >= 2) ||
    (xgDelta !== null && xgDelta >= 0.55)
  ) && (shotsDelta === null || shotsDelta >= 3);

  const momentumApproves = (
    (dangerDelta !== null && dangerDelta >= 8) ||
    (cornersDelta !== null && cornersDelta >= 3)
  ) && (onTargetDelta === null || onTargetDelta >= 1);

  const marketApproves = opportunity.expectedValue > 0 && opportunity.expectedEdge > 0;
  const devilVeto = (
    (shotsDelta !== null && shotsDelta < 0) ||
    (onTargetDelta !== null && onTargetDelta < 0) ||
    (xgDelta !== null && xgDelta < -0.2)
  );

  const members = [
    { id: 'statistical-analyst', decision: statisticalApproves ? 'APPROVE' : 'REJECT', evidence: { shotsDelta, onTargetDelta, xgDelta } },
    { id: 'momentum-analyst', decision: momentumApproves ? 'APPROVE' : 'REJECT', evidence: { dangerousAttacksDelta: dangerDelta, cornersDelta, onTargetDelta } },
    { id: 'market-verifier', decision: marketApproves ? 'APPROVE' : 'REJECT', evidence: { expectedValue: opportunity.expectedValue, expectedEdge: opportunity.expectedEdge } },
    { id: 'devils-advocate', decision: devilVeto ? 'VETO' : 'APPROVE', evidence: { shotsDelta, onTargetDelta, xgDelta } }
  ];

  const approvals = members.filter(member => member.decision === 'APPROVE').length;
  const vetoes = members.filter(member => member.decision === 'VETO').length;
  if (vetoes > 0) blockers.push('LIVE_COMMITTEE_VETO');
  if (approvals < 3) blockers.push('LIVE_COMMITTEE_NO_CONSENSUS');

  const facts = [];
  if (shotsDelta !== null) facts.push(`diferencia de tiros ${shotsDelta >= 0 ? '+' : ''}${shotsDelta}`);
  if (onTargetDelta !== null) facts.push(`diferencia de tiros a puerta ${onTargetDelta >= 0 ? '+' : ''}${onTargetDelta}`);
  if (dangerDelta !== null) facts.push(`diferencia de ataques peligrosos ${dangerDelta >= 0 ? '+' : ''}${dangerDelta}`);
  if (xgDelta !== null) facts.push(`diferencia xG ${xgDelta >= 0 ? '+' : ''}${xgDelta.toFixed(2)}`);

  return {
    allowed: blockers.length === 0,
    blockers: [...new Set(blockers)],
    minute,
    statsTimestamp: stats.timestamp,
    selectionSide: side,
    facts,
    committee: { approvals, vetoes, members },
    evidence: { shotsDelta, onTargetDelta, dangerousAttacksDelta: dangerDelta, cornersDelta, xgDelta }
  };
}

module.exports = { evaluateLiveEvidence, normalizeLiveStats, MAX_STATS_AGE_MS, MIN_MINUTE, MAX_MINUTE };
