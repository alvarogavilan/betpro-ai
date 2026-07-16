function text(value) {
  return String(value ?? '').trim();
}

function decimal(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 1 ? parsed.toFixed(2) : '';
}

export function buildManualPrivatePickCard(record = {}) {
  const proposal = record.proposal && typeof record.proposal === 'object' ? record.proposal : record;
  const candidate = proposal.candidate && typeof proposal.candidate === 'object' ? proposal.candidate : {};
  const committee = proposal.committee && typeof proposal.committee === 'object' ? proposal.committee : {};
  const blockers = [];

  if (text(proposal.status).toUpperCase() !== 'PENDING_HUMAN_REVIEW') blockers.push('PENDING_HUMAN_REVIEW_REQUIRED');
  if (record.humanReviewApproved !== true) blockers.push('HUMAN_APPROVAL_REQUIRED');
  if (candidate.bet365Verified !== true) blockers.push('BET365_VERIFICATION_REQUIRED');
  if (committee.approved !== true) blockers.push('COMMITTEE_APPROVAL_REQUIRED');
  if (!text(candidate.homeTeam) || !text(candidate.awayTeam)) blockers.push('TEAMS_REQUIRED');
  if (!text(candidate.market) || !text(candidate.selection)) blockers.push('MARKET_SELECTION_REQUIRED');
  if (!decimal(candidate.odds)) blockers.push('VALID_ODDS_REQUIRED');
  if (!text(proposal.sportsThesis)) blockers.push('SPORTING_THESIS_REQUIRED');
  if (!proposal.historicalContext) blockers.push('HISTORICAL_EVIDENCE_REQUIRED');
  if (!proposal.marketAnalysis) blockers.push('MARKET_EVIDENCE_REQUIRED');

  if (blockers.length) {
    return {
      ready: false,
      state: 'PRIVATE_PICK_CARD_BLOCKED',
      blockers,
      externalEffectsExecuted: false,
      telegramSendAllowed: false
    };
  }

  const card = [
    '🔒 BETPRO AI · PICK REVISADO',
    '',
    `⚽ ${text(candidate.homeTeam)} vs ${text(candidate.awayTeam)}`,
    `📊 Mercado: ${text(candidate.market)}`,
    `🎯 Selección: ${text(candidate.selection)}`,
    `💰 Bet365: ${decimal(candidate.odds)} ✅`,
    '',
    `🧠 Tesis: ${text(proposal.sportsThesis)}`,
    '',
    '✅ Comité aprobado',
    '✅ Evidencia histórica, deportiva y de mercado',
    '👤 Revisión humana completada',
    '',
    'Publicación manual. Sin apuesta automática.'
  ].join('\n');

  return {
    ready: true,
    state: 'PRIVATE_PICK_CARD_READY_FOR_MANUAL_COPY',
    card,
    externalEffectsExecuted: false,
    telegramSendAllowed: false,
    manualCopyRequired: true
  };
}

export default { buildManualPrivatePickCard };
