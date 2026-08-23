const TOTAL_LALIGA_WEEKS = 38;
const RACE_PACE_COOKIE = 'betpro_fantasy_race_pace';
const RACE_PACE_COOKIE_MAX_AGE = 1800;

function optionalNumber(value) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function currentWeekNumber(week = {}) {
  const parsed = optionalNumber(week?.weekNumber);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= TOTAL_LALIGA_WEEKS ? parsed : null;
}

function actionableWeeksRemaining(week = {}) {
  const weekNumber = currentWeekNumber(week);
  if (!weekNumber) return null;
  const includeCurrent = week?.isLive === true ? 0 : 1;
  return Math.max(0, TOTAL_LALIGA_WEEKS - weekNumber + includeCurrent);
}

function buildRacePace(leagueContext = {}, week = {}) {
  if (!leagueContext?.available) return { available: false, reason: 'LEAGUE_CONTEXT_UNAVAILABLE' };
  const weekNumber = currentWeekNumber(week);
  const remaining = actionableWeeksRemaining(week);
  if (!weekNumber || remaining == null) return { available: false, reason: 'WEEK_UNAVAILABLE' };
  const state = String(leagueContext.state || '').toUpperCase();
  if (!['LEADING', 'CHASING'].includes(state)) return { available: false, reason: 'LEAGUE_STATE_UNAVAILABLE' };
  const base = {
    available: true,
    state,
    weekNumber,
    currentWeekLive: week?.isLive === true,
    totalWeeks: TOTAL_LALIGA_WEEKS,
    actionableWeeksRemaining: remaining,
    scope: 'NET_POINTS_RELATIVE_TO_DIRECT_RIVAL'
  };
  if (state === 'LEADING') {
    const rawLead = optionalNumber(leagueContext.leadOverSecond);
    if (rawLead == null) return { available: false, reason: 'SECOND_PLACE_GAP_UNAVAILABLE' };
    const lead = Math.max(0, rawLead);
    return {
      ...base,
      leadOverSecond: Number(lead.toFixed(2)),
      cushionPerRemainingWeek: remaining > 0 ? Number((lead / remaining).toFixed(3)) : null
    };
  }
  const rawGap = optionalNumber(leagueContext.gapToLeader);
  if (rawGap == null) return { available: false, reason: 'LEADER_GAP_UNAVAILABLE' };
  const gap = Math.max(0, rawGap);
  return {
    ...base,
    gapToLeader: Number(gap.toFixed(2)),
    requiredNetGainPerRemainingWeek: remaining > 0 ? Number((gap / remaining).toFixed(3)) : null
  };
}

function serializeRacePace(pace) {
  if (!pace?.available) return '';
  const payload = pace.state === 'LEADING'
    ? { s: 'L', w: pace.weekNumber, r: pace.actionableWeeksRemaining, g: pace.leadOverSecond, p: pace.cushionPerRemainingWeek }
    : { s: 'C', w: pace.weekNumber, r: pace.actionableWeeksRemaining, g: pace.gapToLeader, p: pace.requiredNetGainPerRemainingWeek };
  return encodeURIComponent(JSON.stringify(payload));
}

function parseRacePaceCookie(value) {
  if (!value) return { available: false, reason: 'RACE_PACE_COOKIE_MISSING' };
  try {
    const payload = JSON.parse(decodeURIComponent(value));
    const remaining = optionalNumber(payload?.r);
    const gap = optionalNumber(payload?.g);
    const pace = optionalNumber(payload?.p);
    const weekNumber = optionalNumber(payload?.w);
    if (!['L', 'C'].includes(payload?.s) || !Number.isInteger(weekNumber) || !Number.isInteger(remaining) || remaining < 0 || gap == null) {
      return { available: false, reason: 'RACE_PACE_COOKIE_INVALID' };
    }
    if (payload.s === 'L') {
      return { available: true, state: 'LEADING', weekNumber, actionableWeeksRemaining: remaining, leadOverSecond: gap, cushionPerRemainingWeek: pace };
    }
    return { available: true, state: 'CHASING', weekNumber, actionableWeeksRemaining: remaining, gapToLeader: gap, requiredNetGainPerRemainingWeek: pace };
  } catch {
    return { available: false, reason: 'RACE_PACE_COOKIE_INVALID' };
  }
}

function racePaceCookie(pace) {
  const serialized = serializeRacePace(pace);
  if (!serialized) return `${RACE_PACE_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`;
  return `${RACE_PACE_COOKIE}=${serialized}; Max-Age=${RACE_PACE_COOKIE_MAX_AGE}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}

function addRacePaceToPlan(plan, pace) {
  if (!plan || typeof plan !== 'object' || !pace?.available) return { ...plan, racePace: pace || { available: false } };
  const existing = Array.isArray(plan.priorities) ? plan.priorities : [];
  let contextPriority = null;
  if (pace.state === 'LEADING') {
    const weekly = optionalNumber(pace.cushionPerRemainingWeek);
    contextPriority = {
      action: 'DEFENDER LIDERATO',
      reason: pace.actionableWeeksRemaining > 0
        ? `Ventaja de ${Number(pace.leadOverSecond).toFixed(2)} pts sobre el 2.º con ${pace.actionableWeeksRemaining} jornadas accionables: colchón equivalente ${weekly == null ? '—' : weekly.toFixed(3)} pts/jornada.`
        : `Temporada sin jornadas futuras accionables. Ventaja actual sobre el 2.º: ${Number(pace.leadOverSecond).toFixed(2)} pts.`
    };
  } else {
    const weekly = optionalNumber(pace.requiredNetGainPerRemainingWeek);
    contextPriority = {
      action: 'RITMO DE REMONTADA',
      reason: pace.actionableWeeksRemaining > 0
        ? `Distancia al líder: ${Number(pace.gapToLeader).toFixed(2)} pts. Con ${pace.actionableWeeksRemaining} jornadas accionables necesitas recortar ${weekly == null ? '—' : weekly.toFixed(3)} pts netos por jornada frente al líder.`
        : `Temporada sin jornadas futuras accionables. Distancia actual al líder: ${Number(pace.gapToLeader).toFixed(2)} pts.`
    };
  }
  const priorities = [contextPriority, ...existing].map((item, index) => ({ ...item, priority: index + 1 }));
  return { ...plan, racePace: pace, priorities };
}

export {
  TOTAL_LALIGA_WEEKS,
  RACE_PACE_COOKIE,
  RACE_PACE_COOKIE_MAX_AGE,
  actionableWeeksRemaining,
  buildRacePace,
  serializeRacePace,
  parseRacePaceCookie,
  racePaceCookie,
  addRacePaceToPlan
};

export default buildRacePace;
