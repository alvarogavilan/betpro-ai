const FORMATS = Object.freeze(['X_POST_SET', 'TELEGRAM_POST', 'SHORT_VIDEO', 'STICKER_PACK', 'EMOJI_SET', 'VISUAL_BRIEF']);

function text(value) {
  return String(value ?? '').trim();
}

function clip(value, max) {
  const normalized = text(value);
  return normalized.length <= max ? normalized : `${normalized.slice(0, Math.max(0, max - 1))}…`;
}

function buildXVariants(topic, hook, proof, cta) {
  const variants = [
    `${hook}\n\n${proof}\n\n${cta}`,
    `⚽ ${topic}\n\nNo buscamos publicar más. Buscamos entender mejor cada partido.\n\n${cta}`,
    `🧠 BetPro AI está construyendo una forma distinta de analizar fútbol: datos, contexto, mercado y revisión humana.\n\n${cta}`
  ];
  return variants.map((content, index) => ({ id: `X-${index + 1}`, content: clip(content, 280), enabled: false }));
}

function buildVideo(topic, hook, proof, cta) {
  return {
    format: 'VERTICAL_9_16',
    durationSeconds: 20,
    enabled: false,
    script: [
      { from: 0, to: 3, visual: 'Fast football data montage', voiceover: hook, onScreen: clip(hook, 54) },
      { from: 3, to: 10, visual: 'Animated match dashboard and odds movement', voiceover: proof, onScreen: clip(topic, 42) },
      { from: 10, to: 16, visual: 'Committee cards rejecting weak opportunities', voiceover: 'La mayoría se descartan. Solo avanzan las oportunidades con evidencia suficiente.', onScreen: 'DATOS + CONTEXTO + MERCADO' },
      { from: 16, to: 20, visual: 'BetPro AI logo and free-channel call to action', voiceover: cta, onScreen: clip(cta, 48) }
    ],
    productionBrief: {
      pace: 'FAST_CLEAN_PREMIUM',
      captionsRequired: true,
      music: 'ENERGETIC_NO_COPYRIGHT',
      logoSafeArea: true
    }
  };
}

function buildStickerPack() {
  return [
    { id: 'BETPRO-VALUE', text: 'VALUE DETECTADO', expression: 'focused', enabled: false },
    { id: 'BETPRO-WATCH', text: 'PARTIDO EN RADAR', expression: 'alert', enabled: false },
    { id: 'BETPRO-NOBET', text: 'SIN APUESTA', expression: 'strict', enabled: false },
    { id: 'BETPRO-LIVE', text: 'LIVE EN ANÁLISIS', expression: 'intense', enabled: false },
    { id: 'BETPRO-COMMITTEE', text: 'COMITÉ DECIDE', expression: 'serious', enabled: false }
  ];
}

export function buildCreativeAssetPack(input = {}) {
  const blockers = [];
  const topic = text(input.topic);
  const hook = text(input.hook);
  const proof = text(input.proof);
  const cta = text(input.cta || 'Únete al canal gratuito y sigue el desarrollo desde dentro.');

  if (!topic) blockers.push('TOPIC_REQUIRED');
  if (hook.length < 12) blockers.push('STRONG_HOOK_REQUIRED');
  if (proof.length < 30) blockers.push('EVIDENCE_OR_VALUE_PROPOSITION_REQUIRED');
  if (input.publish === true || input.xPublish === true || input.telegramSend === true) blockers.push('PUBLISHING_DISABLED');

  const ok = blockers.length === 0;
  return {
    ok,
    state: ok ? 'CREATIVE_PACK_READY_FOR_HUMAN_REVIEW' : 'BLOCKED',
    formats: FORMATS,
    assets: ok ? {
      xPosts: buildXVariants(topic, hook, proof, cta),
      telegram: { enabled: false, content: `⚽ ${topic}\n\n${hook}\n\n${proof}\n\n${cta}` },
      shortVideo: buildVideo(topic, hook, proof, cta),
      stickers: buildStickerPack(),
      emojis: ['⚽', '🧠', '📊', '📈', '🔍', '🚨', '✅', '❌', '🔥', '🛡️'],
      visualBrief: {
        enabled: false,
        headline: clip(hook, 48),
        subheadline: clip(proof, 90),
        layout: 'FOOTBALL_DATA_EDITORIAL',
        requiredElements: ['BetPro AI logo', 'clear CTA', 'source-safe visuals', 'mobile readability']
      }
    } : null,
    blockers,
    safety: {
      draftOnly: true,
      canPublish: false,
      canPostX: false,
      canSendTelegram: false,
      canGeneratePaidCampaign: false,
      humanReviewRequired: true
    }
  };
}

export { FORMATS };
export default { buildCreativeAssetPack, FORMATS };
