const SAFE = Object.freeze({
  draftOnly: true,
  canPublish: false,
  canSendTelegram: false,
  canPostX: false,
  humanReviewRequired: true
});

const THEMES = Object.freeze([
  'BUILDING_IN_PUBLIC',
  'FOOTBALL_DATA_EDUCATION',
  'RESPONSIBLE_BETTING',
  'MATCH_ANALYSIS',
  'COMMUNITY_QUESTION'
]);

function text(value) {
  return String(value ?? '').trim();
}

function clampX(content) {
  return content.length <= 280 ? content : `${content.slice(0, 276)}…`;
}

function buildCopy(theme, context = {}) {
  const match = text(context.match || context.fixture);
  const insight = text(context.insight);

  switch (theme) {
    case 'BUILDING_IN_PUBLIC':
      return 'Estamos construyendo BetPro AI para analizar fútbol con datos verificables, cuotas reales y revisión humana. Hoy seguimos mejorando el motor live, la biblioteca mundial y la trazabilidad de cada decisión.';
    case 'FOOTBALL_DATA_EDUCATION':
      return insight || 'Un dato aislado no crea una buena predicción. Forma, contexto táctico, bajas, mercado y calidad de la fuente deben analizarse juntos.';
    case 'RESPONSIBLE_BETTING':
      return 'La gestión de banca importa más que acertar una apuesta concreta. Ningún pronóstico es seguro y nunca se debe apostar dinero necesario para gastos personales.';
    case 'MATCH_ANALYSIS':
      return match ? `Analizamos ${match}: ritmo, forma, bajas, mercado y señales tácticas antes de considerar cualquier oportunidad.` : 'Analizamos partidos con evidencia histórica, deportiva y de mercado antes de considerar cualquier oportunidad.';
    case 'COMMUNITY_QUESTION':
      return '¿Qué valoras más en un análisis de fútbol: estadísticas históricas, lectura táctica, cuotas o información de alineaciones?';
    default:
      return '';
  }
}

export function buildCommunityDraftQueue(input = {}) {
  const date = text(input.date) || new Date().toISOString().slice(0, 10);
  const themes = Array.isArray(input.themes) && input.themes.length ? input.themes : THEMES;
  const drafts = [];
  const blockers = [];

  for (const theme of themes) {
    if (!THEMES.includes(theme)) {
      blockers.push(`UNSUPPORTED_THEME:${theme}`);
      continue;
    }

    const base = buildCopy(theme, input.context || {});
    if (!base) continue;

    drafts.push({
      id: `${date}:${theme}`,
      date,
      theme,
      status: 'DRAFT_PENDING_HUMAN_REVIEW',
      channels: {
        x: { enabled: false, content: clampX(`${base} #BetProAI`) },
        telegramFree: { enabled: false, content: `⚽ BETPRO AI\n\n${base}\n\n🔒 Contenido pendiente de revisión humana.` }
      }
    });
  }

  if (input.publish === true || input.xPublish === true || input.telegramSend === true) {
    blockers.push('PUBLISHING_DISABLED');
  }

  return {
    ok: blockers.length === 0 && drafts.length > 0,
    date,
    drafts: blockers.length ? [] : drafts,
    blockers,
    safety: SAFE
  };
}

export { THEMES };
export default { buildCommunityDraftQueue, THEMES };
