const DAYS = Object.freeze([
  {
    day: 1,
    theme: 'TRANSPARENCY',
    x: 'BetPro AI no busca acertar por intuición. Cruza datos deportivos, mercado, contexto y un comité con vetos reales. La mayoría de señales se descartan antes de llegar a revisión humana.',
    telegram: 'Día 1 · Transparencia\n\nBetPro AI trabaja con datos deportivos, mercado, contexto y un comité con vetos reales. La mayoría de señales se descartan. Solo los candidatos con evidencia suficiente llegan a revisión humana.'
  },
  {
    day: 2,
    theme: 'BET365',
    x: 'Una cuota no basta. En BetPro AI, Bet365 debe estar verificada y la oportunidad necesita respaldo histórico, deportivo y de mercado antes de avanzar.',
    telegram: 'Día 2 · Mercado real\n\nBet365 es obligatoria. No usamos cuotas inventadas ni referencias ambiguas. Cada candidato debe conservar evidencia histórica, deportiva y de mercado.'
  },
  {
    day: 3,
    theme: 'LIVE_INTELLIGENCE',
    x: 'En directo, una señal sin estadísticas frescas no es inteligencia. BetPro AI bloquea datos caducados, tesis débiles y relaciones estadísticas incoherentes.',
    telegram: 'Día 3 · Live Intelligence\n\nLas estadísticas live son obligatorias y deben ser recientes. Si faltan, están caducadas o no sostienen una tesis deportiva clara, la señal se bloquea.'
  },
  {
    day: 4,
    theme: 'HUMAN_REVIEW',
    x: 'La IA propone; la persona decide. Ningún candidato de BetPro AI puede publicarse, enviarse o ejecutarse sin revisión humana.',
    telegram: 'Día 4 · Control humano\n\nLos candidatos válidos quedan en PENDING_HUMAN_REVIEW. No hay apuestas automáticas, publicaciones automáticas ni envíos automáticos.'
  },
  {
    day: 5,
    theme: 'KNOWLEDGE_LIBRARY',
    x: 'Mejorar picks también significa conocer mejor equipos, jugadores, entrenadores y competiciones. La biblioteca prioriza datos desactualizados o con pocas fuentes.',
    telegram: 'Día 5 · Biblioteca deportiva\n\nPriorizamos equipos, jugadores, entrenadores y competiciones con huecos de cobertura, pocas fuentes o información antigua. La procedencia siempre es obligatoria.'
  },
  {
    day: 6,
    theme: 'COMMITTEE',
    x: 'Un comité útil no confirma todo: veta. BetPro AI exige aprobación explícita y conserva riesgos, evidencia ausente y motivos de rechazo.',
    telegram: 'Día 6 · Comité con vetos reales\n\nEl comité puede rechazar una oportunidad por evidencia insuficiente, riesgo, mercado o tesis deportiva. Aprobar no es automático.'
  },
  {
    day: 7,
    theme: 'FREE_CHANNEL',
    x: 'Estamos construyendo BetPro AI con una regla sencilla: primero calidad y trazabilidad; después crecimiento. El canal gratuito será el lugar para seguir los candidatos revisados.',
    telegram: 'Día 7 · Canal gratuito\n\nEl objetivo es compartir contenido útil y candidatos revisados, nunca ruido. El canal gratuito será el punto de entrada, con publicación manual y control humano.'
  }
]);

export function buildSevenDayLaunchBatch(now = new Date().toISOString()) {
  const items = DAYS.flatMap((entry) => ([
    {
      id: `DAY-${entry.day}-X`,
      day: entry.day,
      theme: entry.theme,
      channel: 'X',
      content: entry.x,
      sourcePackId: `launch-day-${entry.day}`,
      state: 'PENDING_HUMAN_REVIEW',
      humanReviewRequired: true,
      humanReviewApproved: false,
      externalEffectsExecuted: false,
      createdAt: now
    },
    {
      id: `DAY-${entry.day}-TELEGRAM-FREE`,
      day: entry.day,
      theme: entry.theme,
      channel: 'TELEGRAM_FREE',
      content: entry.telegram,
      sourcePackId: `launch-day-${entry.day}`,
      state: 'PENDING_HUMAN_REVIEW',
      humanReviewRequired: true,
      humanReviewApproved: false,
      externalEffectsExecuted: false,
      createdAt: now
    }
  ]));

  return {
    ok: true,
    state: 'SEVEN_DAY_LAUNCH_BATCH_READY_FOR_HUMAN_REVIEW',
    items,
    safety: {
      draftOnly: true,
      xAutomaticPublishing: false,
      telegramAutomaticSending: false,
      externalEffectsAllowed: false,
      humanReviewRequired: true
    }
  };
}

export { DAYS };
export default { buildSevenDayLaunchBatch, DAYS };
