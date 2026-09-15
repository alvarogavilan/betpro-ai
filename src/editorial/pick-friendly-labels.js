import marketTaxonomy from '../ingestion/prematch-market-taxonomy.js';
import { detectRapidSport, rapidSportMarketLabel, rapidSportSelectionLabel } from './rapid-sports-presentation.js';

// 2026-09-15 (real CEO report: "en Telegram veo distintos tipos de publicaciones de picks... quiero
// sean lo más profesional posible, claros y concisos y evitando dudas a la hora de leer"). Four
// different message builders (qualified-prematch-auto-publication.js, private-telegram-pick-admin.js,
// live-direct-publication-policy.js, automatic-shadow-settlement.js) each kept their OWN market and
// selection dictionary, so the exact same internal market code could render with a different Spanish
// label depending on which path published it -- and live-telegram-fanout.js's two builders skipped
// translation entirely, letting a raw internal code (e.g. "total_goals_over_2_5") leak straight into
// a public message, the very defect a 2026-09-14 fix already addressed elsewhere (see the historical
// comment on qualified-prematch-auto-publication.js's own MARKET_LABELS). This is the one merged
// dictionary every public-facing and private-review message now shares, so one market code always
// means exactly one label everywhere it appears.
const text = v => String(v ?? '').trim();
const number = v => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

const MARKET_LABELS = {
  match_winner: 'Resultado final (1X2)', h2h: 'Resultado final (1X2)',
  double_chance: 'Doble oportunidad', draw_no_bet: 'Empate no válido',
  asian_handicap: 'Hándicap asiático', asian_handicap_live: 'Hándicap asiático', european_handicap: 'Hándicap europeo', spreads: 'Hándicap',
  total_goals: 'Total de goles', total_goals_over_2_5: 'Total de goles', 'total_goals_over_2.5': 'Total de goles',
  total_goals_live: 'Total de goles', first_half_total_goals_live: 'Goles 1ª parte', totals: 'Total de goles', over_under: 'Total de goles',
  both_teams_to_score: 'Ambos equipos marcan', btts: 'Ambos equipos marcan', btts_live: 'Ambos marcan',
  team_total_goals: 'Total de goles del equipo', team_totals: 'Goles del equipo',
  first_team_to_score: 'Primer equipo en marcar', last_team_to_score: 'Último equipo en marcar', team_to_score: 'Equipo marcará', next_goal: 'Próximo gol',
  odd_even_goals: 'Goles par/impar', clean_sheet: 'Portería a cero', win_to_nil: 'Gana sin encajar',
  total_corners: 'Total de córners', asian_corners: 'Hándicap de córners', corner_winner: 'Más córners', team_corners: 'Córners del equipo', corners: 'Córners', corners_live: 'Córners',
  total_cards: 'Total de tarjetas', asian_cards: 'Hándicap de tarjetas', card_winner: 'Más tarjetas', team_cards: 'Tarjetas del equipo', cards: 'Tarjetas', cards_live: 'Tarjetas',
  total_shots: 'Total de tiros', shots_on_target: 'Tiros a puerta', team_shots: 'Tiros del equipo', team_shots_on_target: 'Tiros a puerta del equipo', shots: 'Tiros', shots_live: 'Tiros',
  player_props: 'Rendimiento de jugador'
};
const SELECTION_LABELS = { home: 'Victoria local', away: 'Victoria visitante', draw: 'Empate', yes: 'Sí', no: 'No', over: 'Más de', under: 'Menos de', home_or_draw: 'Local o empate', away_or_draw: 'Visitante o empate', home_or_away: 'Local o visitante', odd: 'Impar', even: 'Par' };

// marketTaxonomy's own family aliases were built for PREMATCH market codes and don't recognize the
// separate, shorter LIVE market codes (odds-api.io/api-football name the same market differently
// once it's in-play: "corners_live" instead of "total_corners") -- so a LIVE line-bearing market
// (e.g. corners_live selection "over" line 8.5) fell through as neither line-required nor handicap,
// silently dropping the line and leaving an incomplete selection like "Más de" with no number after
// it. This maps each known LIVE code to its prematch-equivalent family before the taxonomy lookup,
// purely for this local line/handicap-sign decision -- it never touches canonicalMarketFamily's own
// return value, which other modules may rely on to keep LIVE and prematch markets distinct.
const LIVE_FAMILY_ALIASES = { corners_live: 'total_corners', cards_live: 'total_cards', shots_live: 'total_shots', total_goals_live: 'total_goals', first_half_total_goals_live: 'total_goals', asian_handicap_live: 'asian_handicap' };
function baseFamily(pub = {}) { const raw = text(pub.family || pub.market).toLowerCase(); return marketTaxonomy.canonicalMarketFamily(LIVE_FAMILY_ALIASES[raw] || raw); }
function isLineBearingMarket(pub = {}) { const family = baseFamily(pub); return marketTaxonomy.LINE_REQUIRED_FAMILIES.has(family) || marketTaxonomy.TWO_WAY_HANDICAP_FAMILIES.has(family); }
function isHandicapMarket(pub = {}) { const family = baseFamily(pub); return marketTaxonomy.TWO_WAY_HANDICAP_FAMILIES.has(family) || text(pub.market).toLowerCase().includes('handicap') || text(pub.market).toLowerCase() === 'spreads'; }
function displayLine(value, pub = {}) { const n = number(value); if (n === null) return text(value); if (isHandicapMarket(pub) && n > 0) return `+${n}`; return String(n); }

export function friendlyMarketLabel(value, pub = {}) {
  const sport = detectRapidSport(pub);
  const rapidLabel = sport !== 'FOOTBALL' ? rapidSportMarketLabel(sport, value) : null;
  if (rapidLabel) return rapidLabel;
  const raw = text(value), key = raw.toLowerCase();
  if (MARKET_LABELS[key]) return MARKET_LABELS[key];
  if (/match winner|moneyline|h2h|resultado/.test(key)) return 'Resultado final (1X2)';
  if (/btts|both teams|ambos/.test(key)) return 'Ambos equipos marcan';
  if (/double chance|doble oportunidad/.test(key)) return 'Doble oportunidad';
  if (/draw no bet|dnb/.test(key)) return 'Empate no válido';
  if (/total|over under|goles/.test(key)) return 'Total de goles';
  return raw.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase()) || 'Mercado';
}

export function friendlySelectionLabel(pub = {}) {
  const sport = detectRapidSport(pub);
  const value = text(pub.selection);
  const rapidLabel = sport !== 'FOOTBALL' ? rapidSportSelectionLabel(value) : null;
  if (rapidLabel) return rapidLabel;
  const key = value.toLowerCase();
  let base = SELECTION_LABELS[key] || (key === 'home_team' ? pub.homeTeam : key === 'away_team' ? pub.awayTeam : key === 'home' ? pub.homeTeam : key === 'away' ? pub.awayTeam : value.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase()));
  if (['home', 'home_team'].includes(key) && isLineBearingMarket(pub)) base = pub.homeTeam || base;
  if (['away', 'away_team'].includes(key) && isLineBearingMarket(pub)) base = pub.awayTeam || base;
  return isLineBearingMarket(pub) && pub.line !== null && pub.line !== undefined && text(pub.line) ? `${base} ${displayLine(pub.line, pub)}`.trim() : base;
}

export default { friendlyMarketLabel, friendlySelectionLabel };
