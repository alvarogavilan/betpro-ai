const SUPPORTED_CHANNELS = Object.freeze(['X', 'TELEGRAM_FREE', 'SHORT_VIDEO']);

function text(value) {
  return String(value || '').trim();
}

function unique(values = []) {
  return [...new Set(values.map(text).filter(Boolean))];
}

function normalizeHashtag(value) {
  const clean = text(value).replace(/^#+/, '').replace(/\s+/g, '');
  return clean ? `#${clean}` : null;
}

function rightsBlockers(input = {}) {
  const blockers = [];
  const people = Array.isArray(input.realPeople) ? input.realPeople.map(text).filter(Boolean) : [];
  const usesLikeness = input.usesRealPersonLikeness === true;
  const usesClonedVoice = input.usesClonedVoice === true;
  const hasLicense = input.hasCommercialRightsLicense === true;

  if ((usesLikeness || usesClonedVoice) && people.length && !hasLicense) {
    blockers.push('COMMERCIAL_LIKENESS_OR_VOICE_LICENSE_REQUIRED');
  }
  if (input.usesBroadcastFootage === true && input.hasBroadcastFootageLicense !== true) {
    blockers.push('BROADCAST_FOOTAGE_LICENSE_REQUIRED');
  }
  return blockers;
}

export function buildTrendCampaignPackage(input = {}) {
  const trend = text(input.trend);
  const brand = text(input.brand || 'BetPro AI');
  const objective = text(input.objective || 'REACH').toUpperCase();
  const audience = text(input.audience || 'football fans');
  const evidence = Array.isArray(input.evidence) ? input.evidence.filter(Boolean) : [];
  const blockers = [];

  if (!trend) blockers.push('TREND_REQUIRED');
  if (!evidence.length) blockers.push('TREND_EVIDENCE_REQUIRED');
  blockers.push(...rightsBlockers(input));

  const hashtags = unique([
    ...(input.hashtags || []),
    brand.replace(/\s+/g, ''),
    'Football',
    'AI'
  ]).map(normalizeHashtag).filter(Boolean).slice(0, 4);

  const hook = text(input.hook || `El fútbol cambia en segundos. La forma de analizarlo también.`);
  const insight = text(input.insight || `Convertimos datos, contexto y mercado en una lectura clara del momento.`);
  const cta = text(input.callToAction || `Sigue a ${brand} y entra en el canal gratuito para ver cómo construimos inteligencia futbolística en tiempo real.`);
  const shortLink = text(input.shortLink || '[ENLACE_CANAL]');

  const xVariants = [
    `${hook}\n\n${insight}\n\n${cta}\n${shortLink}\n\n${hashtags.join(' ')}`,
    `La gran cita no se entiende solo mirando el marcador.\n\n${brand} cruza historia, forma, contexto y mercado para explicar qué está cambiando.\n\n${cta}\n${shortLink}\n\n${hashtags.join(' ')}`,
    `¿Qué dato puede cambiar por completo la lectura de ${trend}?\n\nEn ${brand} no buscamos ruido: buscamos evidencia.\n\n${cta}\n${shortLink}\n\n${hashtags.join(' ')}`
  ].map((value) => value.slice(0, 280));

  const telegram = `⚽ ${trend}\n\n${hook}\n\n${insight}\n\n🧠 En ${brand} estamos construyendo una forma distinta de analizar el fútbol: datos, contexto, mercado y explicación en una sola lectura.\n\n${cta}\n${shortLink}`;

  const video = {
    format: 'VERTICAL_9_16',
    durationSeconds: 20,
    concept: `Pizarra táctica futurista de ${brand} sobre ${trend}, sin usar imagen, voz o metraje protegido salvo licencia verificada.`,
    scenes: [
      { seconds: '0-3', visual: 'Marcador abstracto y estadio estilizado', onScreenText: trend, voiceover: hook },
      { seconds: '3-8', visual: 'Pizarra con flechas, mapa de calor y datos animados', onScreenText: 'Historia + forma + contexto', voiceover: insight },
      { seconds: '8-14', visual: 'Cuotas y señales de mercado representadas de forma genérica', onScreenText: 'La lectura cambia', voiceover: `No es adivinar. Es cruzar evidencia.` },
      { seconds: '14-20', visual: `Logo y sala de inteligencia ${brand}`, onScreenText: `Únete al canal gratuito`, voiceover: cta }
    ],
    endCard: `${brand} · Inteligencia futbolística`,
    musicBrief: 'Tensión deportiva moderna, sin material protegido',
    captionsRequired: true
  };

  return {
    ok: blockers.length === 0,
    state: blockers.length ? 'BLOCKED' : 'READY_FOR_HUMAN_REVIEW',
    blockers,
    package: blockers.length ? null : {
      trend,
      objective,
      audience,
      channels: SUPPORTED_CHANNELS,
      recommendedWindow: input.recommendedWindow || null,
      timingSource: input.timingSource || 'FIRST_PARTY_ACCOUNT_OBSERVATION_REQUIRED',
      xVariants,
      telegram,
      video,
      hashtags,
      callToAction: cta,
      evidence,
      humanReviewRequired: true,
      publishingEnabled: false,
      externalEffectsAllowed: false
    }
  };
}

export { SUPPORTED_CHANNELS };
export default { buildTrendCampaignPackage, SUPPORTED_CHANNELS };
