import { readInternalTeamContext } from './private-football-warehouse.js';

// 2026-09-13 (explicit CEO order: "rebusca y crea lo no creado... alcanza el nivel máximo
// posible"): player-prop markets (shots, shots on target, tackles, fouls, cards, goalscorer,
// assists) already have a complete evaluation model (player-prop-intelligence.js) and real
// per-player historical extraction (private-player-streak-context.js), and real Bet365 quotes
// are already normalized (bet365-player-prop-quote-normalizer.js) -- but nothing joins them,
// because a Bet365 quote only ever carries a raw player NAME LABEL ("L. Messi"), never a
// resolved player id. This resolver is the missing join, built to the standing "exact market
// identity mandatory" requirement: it NEVER guesses. A wrong player match would be worse than no
// coverage at all, so every ambiguous or unresolved case fails closed with a distinct, honest
// reason rather than picking the "closest" name.
//
// Bounded to the two real rosters of the two teams in this specific fixture (never the whole
// league) to keep same-surname collisions genuinely rare, then matched in two passes, both
// requiring a UNIQUE candidate across the combined roster or the whole label is rejected:
//   1. exact normalized full-name match (handles "Lionel Messi" straight from Bet365)
//   2. surname-exact + first-initial match (handles Bet365's common "L. Messi" abbreviation) --
//      reused from the same, already-proven initialSurnameMatch/findUnique pattern in
//      fantasy-starting-probability.js, which solves the identical ambiguity-safety problem for
//      a different real feature.
// Roster data itself is real, already ingested in production (private-football-warehouse-
// backfill.js's queued 'squad' lane, gated by BETPRO_PRIVATE_WAREHOUSE_BACKFILL_ENABLED), but
// coverage for any specific team is queue-order-dependent -- "roster not yet ingested" is a
// legitimate, expected rejection reason, not a bug.

function text(value) { return String(value ?? '').trim(); }
function normalizePlayerName(value = '') {
  return text(value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
function initialSurnameMatch(left, right) {
  const a = normalizePlayerName(left).split(' ').filter(Boolean);
  const b = normalizePlayerName(right).split(' ').filter(Boolean);
  if (a.length < 2 || b.length < 2) return false;
  const firstA = a[0], firstB = b[0], surnameA = a.at(-1), surnameB = b.at(-1);
  return surnameA === surnameB && firstA[0] === firstB[0] && (firstA.length === 1 || firstB.length === 1);
}
function matching(candidates, predicate) { return candidates.filter(predicate); }

function rosterCandidates(roster, teamId, side) {
  const items = Array.isArray(roster?.items) ? roster.items : [];
  return items
    .map((player) => {
      const canonicalId = text(player.canonicalId);
      const fullName = [text(player.firstname), text(player.lastname)].filter(Boolean).join(' ');
      const displayName = text(player.name) || fullName;
      return { canonicalId, displayName, fullName: fullName || displayName, teamId: text(teamId), side };
    })
    .filter((player) => player.canonicalId && player.displayName);
}

async function teamRosterCandidates(env, teamId, season, side) {
  if (!text(teamId)) return { available: false, candidates: [] };
  const context = await readInternalTeamContext(env, teamId, { season });
  const candidates = rosterCandidates(context?.roster, teamId, side);
  return { available: candidates.length > 0, candidates };
}

export async function resolvePlayerIdentity(env = {}, { homeTeamId, awayTeamId, season = 'current' } = {}, rawLabel = '') {
  const label = text(rawLabel);
  if (!label) return { ok: false, reason: 'PLAYER_LABEL_REQUIRED' };
  if (!text(homeTeamId) || !text(awayTeamId)) return { ok: false, reason: 'TEAM_IDS_REQUIRED' };

  const [home, away] = await Promise.all([
    teamRosterCandidates(env, homeTeamId, season, 'home'),
    teamRosterCandidates(env, awayTeamId, season, 'away')
  ]);
  const pool = [...home.candidates, ...away.candidates];
  if (!pool.length) return { ok: false, reason: 'ROSTER_NOT_YET_INGESTED' };

  const normalizedLabel = normalizePlayerName(label);
  const exact = matching(pool, (player) =>
    [normalizePlayerName(player.displayName), normalizePlayerName(player.fullName)].filter(Boolean).includes(normalizedLabel)
  );
  if (exact.length === 1) return resolved(exact[0], 'EXACT_NORMALIZED_NAME', pool.length);
  if (exact.length > 1) return { ok: false, reason: 'AMBIGUOUS_EXACT_NAME_MATCH', rosterSize: pool.length };

  const abbreviated = matching(pool, (player) => initialSurnameMatch(label, player.displayName) || initialSurnameMatch(label, player.fullName));
  if (abbreviated.length === 1) return resolved(abbreviated[0], 'SURNAME_AND_FIRST_INITIAL', pool.length);
  if (abbreviated.length > 1) return { ok: false, reason: 'AMBIGUOUS_SURNAME_MATCH', rosterSize: pool.length };

  return { ok: false, reason: 'NO_MATCH', rosterSize: pool.length };
}
function resolved(player, matchStrategy, rosterSize) {
  return { ok: true, playerId: player.canonicalId, playerName: player.displayName || player.fullName, teamId: player.teamId, side: player.side, matchStrategy, rosterSize };
}

export { normalizePlayerName, initialSurnameMatch };
export default { resolvePlayerIdentity, normalizePlayerName, initialSurnameMatch };
