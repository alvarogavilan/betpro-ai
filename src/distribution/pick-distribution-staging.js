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

function hashtag(value) {
  return `#${text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9]+/g,'')}`;
}

function teamTag(team='') {
  const raw=text(team);
  if(!raw)return '';
  const simplified=raw
    .replace(/^(ca|rcd|rc|cf|fc|ud|cd)\s+/i,'')
    .replace(/\s+(cf|fc|ud|cd)$/i,'')
    .trim();
  return hashtag(simplified||raw);
}

function competitionTag(competition='') {
  const raw=text(competition).toLowerCase();
  if(!raw)return '';
  if(/la\s*liga|laliga/.test(raw))return '#LaLiga';
  if(/premier/.test(raw))return '#PremierLeague';
  if(/champions/.test(raw))return '#ChampionsLeague';
  if(/europa\s*league/.test(raw))return '#EuropaLeague';
  return hashtag(competition);
}

function normalizePick(input = {}) {
  const blockers = [];
  const pickId = text(input.pickId || input.id);
  const fixtureId = text(input.fixtureId);
  const homeTeam = text(input.homeTeam);
  const awayTeam = text(input.awayTeam);
  const competition = text(input.competition || input.league);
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
    competition,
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
    pick.competition?`🏆 ${pick.competition}`:null,
    `📌 ${pick.market}: ${pick.selection}`,
    `💰 Cuota Bet365 verificada: ${pick.odds.toFixed(2)}`,
    `🧠 Tesis: ${pick.thesis}`,
    '🔒 Pendiente de aprobación humana. No es una publicación automática.'
  ].filter(Boolean).join('\n');
}

function xCopy(pick) {
  const tags=[teamTag(pick.homeTeam),teamTag(pick.awayTeam),competitionTag(pick.competition),'#ApuestasDeportivas','#BetProAI'].filter(Boolean);
  const header=`⚽ ${pick.homeTeam} vs ${pick.awayTeam}${pick.competition?` · ${pick.competition}`:''}`;
  const core=`${header}\n📌 ${pick.market}: ${pick.selection} @ ${pick.odds.toFixed(2)} Bet365\n🧠 ${pick.thesis}`;
  const suffix=`\n${[...new Set(tags)].join(' ')}`;
  const room=Math.max(0,280-suffix.length);
  const trimmed=core.length<=room?core:`${core.slice(0,Math.max(0,room-1)).trim()}…`;
  return `${trimmed}${suffix}`;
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

export {teamTag,competitionTag,xCopy};
export default { buildDistributionStaging };