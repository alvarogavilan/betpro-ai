const SAFE = Object.freeze({
  stagingOnly: true,
  canPublish: false,
  canSendTelegram: false,
  canPostX: false,
  canBet: false,
  humanReviewRequired: true
});

function text(value) {
  return String(value ?? '').trim();
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizePick(input = {}) {
  const blockers = [];
  const pickId = text(input.pickId || input.id);
  const fixtureId = text(input.fixtureId);
  const homeTeam = text(input.homeTeam);
  const awayTeam = text(input.awayTeam);
  const market = text(input.market);
  const selection = text(input.selection);
  const odds = number(input.odds);
  const status = text(input.status).toUpperCase();
  const evidenceHash = text(input.evidenceHash);
  const thesis = text(input.thesis || input.sportsThesis);

  if (!pickId) blockers.push('PICK_ID_REQUIRED');
  if (!fixtureId) blockers.push('FIXTURE_ID_REQUIRED');
  if (!homeTeam || !awayTeam) blockers.push('TEAMS_REQUIRED');
  if (!market || !selection) blockers.push('MARKET_SELECTION_REQUIRED');
  if (odds === null || odds <= 1) blockers.push('VALID_ODDS_REQUIRED');
  if (status !== 'PENDING_HUMAN_REVIEW') blockers.push('PENDING_HUMAN_REVIEW_REQUIRED');
  if (!evidenceHash) blockers.push('EVIDENCE_HASH_REQUIRED');
  if (thesis.length < 60) blockers.push('SPORTING_THESIS_REQUIRED');
  if (input.bet365Verified !== true) blockers.push('BET365_VERIFICATION_REQUIRED');
  if (input.externalEffectsExecuted !== false) blockers.push('EXTERNAL_EFFECTS_MUST_BE_FALSE');

  return {
    valid: blockers.length === 0,
    pickId,
    fixtureId,
    homeTeam,
    awayTeam,
    market,
    selection,
    odds,
    status,
    evidenceHash,
    thesis,
    blockers
  };
}

function telegramCopy(pick) {
  return [
    '⚽ BETPRO AI — PICK EN REVISIÓN',
    `${pick.homeTeam} vs ${pick.awayTeam}`,
    `📌 ${pick.market}: ${pick.selection}`,
    `💰 Cuota Bet365 verificada: ${pick.odds.toFixed(2)}`,
    `🧠 Tesis: ${pick.thesis}`,
    '🔒 Pendiente de aprobación humana. No es una publicación automática.'
  ].join('\n');
}

function xCopy(pick) {
  const base = `⚽ ${pick.homeTeam} vs ${pick.awayTeam}\n📌 ${pick.selection} @ ${pick.odds.toFixed(2)} Bet365\n🧠 ${pick.thesis}\n🔒 Pendiente de revisión humana #BetProAI`;
  return base.length <= 280 ? base : `${base.slice(0, 276)}…`;
}

export function buildDistributionStaging(input = {}) {
  const pick = normalizePick(input.pick || input);
  const blockers = [...pick.blockers];
  const approval = input.approval || {};

  if (approval.approved === true) blockers.push('LIVE_APPROVAL_NOT_ACCEPTED_IN_STAGING');
  if (text(approval.approvedBy)) blockers.push('APPROVER_MUST_BE_EMPTY_IN_STAGING');
  if (input.publish === true || input.telegramSend === true || input.xPublish === true) {
    blockers.push('PUBLISHING_DISABLED');
  }

  return {
    ok: blockers.length === 0,
    state: blockers.length === 0 ? 'STAGED_FOR_HUMAN_REVIEW' : 'BLOCKED',
    pick,
    channels: blockers.length === 0 ? {
      telegramFree: {
        enabled: false,
        target: 'FREE_CHANNEL',
        content: telegramCopy(pick)
      },
      x: {
        enabled: false,
        target: 'X_ACCOUNT',
        content: xCopy(pick)
      }
    } : null,
    releaseGate: {
      requiresHumanApproval: true,
      requiresEvidenceHashMatch: true,
      requiresFreshBet365Verification: true,
      requiresExplicitChannelEnablement: true
    },
    blockers,
    safety: SAFE
  };
}

export default { buildDistributionStaging };
