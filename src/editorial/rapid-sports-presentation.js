// 2026-09-15 (real CEO report: "Ha llegado un pick de tenis de mesa, pero aparece con símbolo de
// un balón de fútbol, y está muy mal redactado, debe tener otro formato al de fútbol"). Every
// public-facing pick message (qualified-prematch-auto-publication.js for PREMATCH,
// private-telegram-pick-admin.js for LIVE-after-human-approval) was written assuming football:
// hardcoded ⚽, and a market/selection vocabulary built only for goals/corners/cards/shots. A real
// table-tennis record looks nothing like that -- e.g. market:"Totals", selection:"Under 85.5"
// (the direction and the line already combined into one string, unlike football's separate
// selection="under"+line=2.5) -- so it fell through every football-shaped branch and rendered
// close to verbatim English. rapid-sports-private-review.js's sourceEvidence() already stamps the
// real sport onto every rapid-sports record at evidence.sporting.sport ('table_tennis'/'esports'),
// so this reads that authoritative field first rather than re-guessing from free text.
const text = v => String(v ?? '').trim();

function detectRapidSport(pub = {}) {
  const sport = text(pub?.evidence?.sporting?.sport || pub?.sport).toLowerCase();
  if (sport === 'table_tennis' || sport === 'table-tennis') return 'TABLE_TENNIS';
  if (sport === 'esports') return 'ESPORTS';
  const raw = `${text(pub?.competition)} ${text(pub?.category)}`.toLowerCase();
  if (/table\s*tennis|tenis\s*de\s*mesa|ping\s*pong|\btt\b/.test(raw)) return 'TABLE_TENNIS';
  if (/esport|counter.?strike|cs2|league of legends|\bdota\b|valorant|\blol\b/.test(raw)) return 'ESPORTS';
  return 'FOOTBALL';
}

const SPORT_EMOJI = { FOOTBALL: '⚽', TABLE_TENNIS: '🏓', ESPORTS: '🎮' };
function rapidSportEmoji(sport) { return SPORT_EMOJI[sport] || '⚽'; }

// odds-api.io names these markets in plain English regardless of sport ("Totals", "Spread"); the
// same literal market name means something different per sport (goals vs. points vs. maps), so
// each sport gets its own dictionary rather than reusing football's.
const RAPID_MARKET_LABELS = {
  TABLE_TENNIS: { totals: 'Total de puntos', total: 'Total de puntos', spread: 'Hándicap de puntos', spreads: 'Hándicap de puntos', handicap: 'Hándicap de puntos' },
  ESPORTS: { totals: 'Total de mapas/puntos', total: 'Total de mapas/puntos', spread: 'Hándicap', spreads: 'Hándicap', handicap: 'Hándicap' }
};
function rapidSportMarketLabel(sport, marketValue) {
  const dict = RAPID_MARKET_LABELS[sport];
  if (!dict) return null;
  return dict[text(marketValue).toLowerCase()] || null;
}

// Rapid-sports "Totals" selections arrive as ONE combined string ("Under 85.5", "Over 52.5") --
// unlike football, where selection ("under") and line (2.5) are two separate fields -- so the
// football selection dictionary's exact-match lookups never fire and this fell through to a raw,
// untranslated English string. A "Spread"/handicap selection is a real player's name (already
// correct as-is) and never matches this pattern, so it's left alone.
const UNDER_OVER_PATTERN = /^(under|over|m[áa]s de|menos de)\s+([\d.]+)$/i;
function rapidSportSelectionLabel(selectionValue) {
  const raw = text(selectionValue), match = raw.match(UNDER_OVER_PATTERN);
  if (!match) return null;
  const direction = match[1].toLowerCase();
  const label = direction.startsWith('under') || direction.startsWith('menos') ? 'Menos de' : 'Más de';
  return `${label} ${match[2]}`;
}

export { detectRapidSport, rapidSportEmoji, rapidSportMarketLabel, rapidSportSelectionLabel };
export default { detectRapidSport, rapidSportEmoji, rapidSportMarketLabel, rapidSportSelectionLabel };
