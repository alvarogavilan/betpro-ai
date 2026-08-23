function asId(value) {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function optionalNumber(value) {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function unwrapArray(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  for (const key of ['elements', 'standing', 'standings', 'ranking']) {
    if (Array.isArray(value[key])) return value[key];
  }
  return [];
}

function parseStanding(value) {
  const ranking = [];
  for (const entry of unwrapArray(value)) {
    if (!entry || typeof entry !== 'object' || !entry.team || typeof entry.team !== 'object') continue;
    const teamId = asId(entry.team.id);
    const position = optionalNumber(entry.position);
    const points = optionalNumber(entry.points ?? entry.team.teamPoints);
    if (!teamId || !Number.isInteger(position) || position < 1 || points == null) continue;
    const manager = entry.team.manager && typeof entry.team.manager === 'object' ? entry.team.manager : {};
    ranking.push({
      teamId,
      position,
      points,
      managerName: String(manager.managerName || entry.team.name || `Equipo ${teamId}`),
      teamPoints: optionalNumber(entry.team.teamPoints) ?? points
    });
  }
  return ranking.sort((left, right) => left.position - right.position || right.points - left.points);
}

function buildLeagueContext(value, ownTeamId) {
  const ranking = Array.isArray(value) && value.every(item => item && typeof item === 'object' && 'teamId' in item)
    ? [...value].sort((a, b) => a.position - b.position || b.points - a.points)
    : parseStanding(value);
  const ownId = asId(ownTeamId);
  const own = ranking.find(item => item.teamId === ownId) || null;
  const leader = ranking.find(item => item.position === 1) || ranking[0] || null;
  const second = ranking.find(item => item.position === 2) || null;
  if (!own) {
    return {
      available: false,
      managers: ranking.length,
      reason: 'OWN_TEAM_NOT_IN_STANDING'
    };
  }
  const ahead = own.position > 1 ? ranking.find(item => item.position === own.position - 1) || null : null;
  const behind = ranking.find(item => item.position === own.position + 1) || null;
  return {
    available: true,
    managers: ranking.length,
    state: own.position === 1 ? 'LEADING' : 'CHASING',
    position: own.position,
    points: own.points,
    leader: leader ? { teamId: leader.teamId, managerName: leader.managerName, points: leader.points } : null,
    gapToLeader: leader ? Number(Math.max(0, leader.points - own.points).toFixed(2)) : null,
    leadOverSecond: own.position === 1 && second ? Number(Math.max(0, own.points - second.points).toFixed(2)) : null,
    nextTarget: ahead ? {
      teamId: ahead.teamId,
      managerName: ahead.managerName,
      position: ahead.position,
      points: ahead.points,
      gap: Number(Math.max(0, ahead.points - own.points).toFixed(2))
    } : null,
    nearestChaser: behind ? {
      teamId: behind.teamId,
      managerName: behind.managerName,
      position: behind.position,
      points: behind.points,
      lead: Number(Math.max(0, own.points - behind.points).toFixed(2))
    } : null
  };
}

export { parseStanding, buildLeagueContext };
export default buildLeagueContext;
