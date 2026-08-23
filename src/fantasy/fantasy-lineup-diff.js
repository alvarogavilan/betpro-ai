const CURRENT_LINEUP_COOKIE = 'betpro_fantasy_current_lineup';
const CURRENT_LINEUP_COOKIE_MAX_AGE = 1800;

const POSITION_KEYS = [
  ['goalkeeper', 'GK'],
  ['defender', 'DEF'],
  ['midfield', 'MID'],
  ['midfielder', 'MID'],
  ['striker', 'FWD'],
  ['forward', 'FWD']
];

function asId(value) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function playerName(value = {}) {
  return String(value.nickname || value.name || '').trim();
}

function normalizeCurrentLineup(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { available: false, reason: 'CURRENT_LINEUP_UNAVAILABLE', formation: null, players: [], complete: false };
  }
  const formation = value.formation && typeof value.formation === 'object' && !Array.isArray(value.formation)
    ? value.formation
    : value;
  const players = [];
  const seen = new Set();
  for (const [key, position] of POSITION_KEYS) {
    const entries = Array.isArray(formation[key]) ? formation[key] : [];
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const master = entry.playerMaster && typeof entry.playerMaster === 'object' && !Array.isArray(entry.playerMaster)
        ? entry.playerMaster
        : entry;
      const id = asId(master.id || entry.playerId || entry.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      players.push({ id, name: playerName(master) || `Jugador ${id}`, position });
    }
  }
  const formationName = String(formation.tacticalFormation || value.tacticalFormation || value.formationName || '').trim() || null;
  return {
    available: players.length > 0,
    reason: players.length > 0 ? null : 'CURRENT_LINEUP_EMPTY',
    formation: formationName,
    players,
    complete: players.length === 11
  };
}

function serializeCurrentLineup(value) {
  const normalized = value && value.players && Array.isArray(value.players) ? value : normalizeCurrentLineup(value);
  if (!normalized.available) return '';
  return encodeURIComponent(JSON.stringify({
    f: normalized.formation || null,
    p: normalized.players.map(player => player.id).slice(0, 11)
  }));
}

function parseCurrentLineupCookie(value) {
  if (!value) return { available: false, reason: 'CURRENT_LINEUP_COOKIE_MISSING', formation: null, players: [], complete: false };
  try {
    const payload = JSON.parse(decodeURIComponent(value));
    const ids = Array.isArray(payload?.p) ? payload.p.map(asId).filter(Boolean).slice(0, 11) : [];
    const unique = [...new Set(ids)];
    return {
      available: unique.length > 0,
      reason: unique.length > 0 ? null : 'CURRENT_LINEUP_COOKIE_EMPTY',
      formation: typeof payload?.f === 'string' && payload.f.trim() ? payload.f.trim() : null,
      players: unique.map(id => ({ id })),
      complete: unique.length === 11
    };
  } catch {
    return { available: false, reason: 'CURRENT_LINEUP_COOKIE_INVALID', formation: null, players: [], complete: false };
  }
}

function currentLineupCookie(value) {
  const serialized = serializeCurrentLineup(value);
  if (!serialized) return `${CURRENT_LINEUP_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`;
  return `${CURRENT_LINEUP_COOKIE}=${serialized}; Max-Age=${CURRENT_LINEUP_COOKIE_MAX_AGE}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}

function buildLineupDiff(current, recommended = [], squad = []) {
  if (!current?.available) {
    return { available: false, reason: current?.reason || 'CURRENT_LINEUP_UNAVAILABLE', changed: false, exactSame: false, enters: [], exits: [], keeps: [] };
  }
  const recommendedPlayers = Array.isArray(recommended) ? recommended : [];
  const recommendedById = new Map();
  for (const player of recommendedPlayers) {
    const id = asId(player?.id || player?.playerId);
    if (id) recommendedById.set(id, player);
  }
  if (recommendedById.size === 0) {
    return { available: false, reason: 'RECOMMENDED_LINEUP_UNAVAILABLE', changed: false, exactSame: false, enters: [], exits: [], keeps: [] };
  }
  const squadById = new Map();
  for (const player of Array.isArray(squad) ? squad : []) {
    const id = asId(player?.id || player?.playerId);
    if (id) squadById.set(id, player);
  }
  const currentIds = new Set(current.players.map(player => asId(player?.id)).filter(Boolean));
  const recommendedIds = new Set(recommendedById.keys());
  const nameFor = id => {
    const candidate = recommendedById.get(id) || squadById.get(id) || current.players.find(player => asId(player?.id) === id) || {};
    return String(candidate.name || candidate.nickname || `Jugador ${id}`);
  };
  const exits = [...currentIds].filter(id => !recommendedIds.has(id)).map(id => ({ id, name: nameFor(id) }));
  const enters = [...recommendedIds].filter(id => !currentIds.has(id)).map(id => ({ id, name: nameFor(id) }));
  const keeps = [...recommendedIds].filter(id => currentIds.has(id)).map(id => ({ id, name: nameFor(id) }));
  const exactSame = exits.length === 0 && enters.length === 0 && currentIds.size === recommendedIds.size;
  return {
    available: true,
    reason: null,
    currentFormation: current.formation || null,
    currentCount: currentIds.size,
    recommendedCount: recommendedIds.size,
    currentComplete: current.complete === true,
    changed: !exactSame,
    exactSame,
    enters,
    exits,
    keeps
  };
}

function addLineupDiffToPlan(plan, current, squad = []) {
  if (!plan || typeof plan !== 'object' || !plan.lineup?.ok) return { ...plan, lineupDiff: { available: false, reason: 'RECOMMENDED_LINEUP_UNAVAILABLE' } };
  const diff = buildLineupDiff(current, plan.lineup.lineup, squad);
  if (!diff.available) return { ...plan, lineupDiff: diff };
  const existing = Array.isArray(plan.priorities) ? plan.priorities : [];
  const setLineup = existing.filter(item => item?.action === 'SET_LINEUP');
  const beforeLineup = existing.filter(item => item?.action !== 'SET_LINEUP');
  const changes = [];
  if (!diff.currentComplete) {
    changes.push({ action: 'XI ACTUAL INCOMPLETO', reason: `LALIGA Fantasy devuelve ${diff.currentCount}/11 jugadores en tu once actual. No se inventan los que faltan.` });
  }
  if (diff.exactSame) {
    changes.push({ action: 'MANTENER XI', reason: 'Tu once actual ya coincide exactamente con el once recomendado.' });
  } else {
    for (const player of diff.exits) changes.push({ action: 'SALE DEL XI', player: player.name, reason: 'No está en el once óptimo calculado para esta jornada.' });
    for (const player of diff.enters) changes.push({ action: 'ENTRA AL XI', player: player.name, reason: 'Sí está en el once óptimo calculado para esta jornada.' });
  }
  const priorities = [...beforeLineup, ...changes, ...setLineup].map((item, index) => ({ ...item, priority: index + 1 }));
  return { ...plan, lineupDiff: diff, priorities };
}

export {
  CURRENT_LINEUP_COOKIE,
  CURRENT_LINEUP_COOKIE_MAX_AGE,
  normalizeCurrentLineup,
  serializeCurrentLineup,
  parseCurrentLineupCookie,
  currentLineupCookie,
  buildLineupDiff,
  addLineupDiffToPlan
};

export default addLineupDiffToPlan;
