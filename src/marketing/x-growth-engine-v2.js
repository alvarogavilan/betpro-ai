import { enqueueMarketingPost } from './x-marketing-os.js';

const SLOTS = Object.freeze([9, 13, 18, 21]);
const text = (value) => String(value ?? '').trim();

function enabled(value) {
  return value === true || text(value).toLowerCase() === 'true';
}

function madridParts(value) {
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour'))
  };
}

function dayIndex(date) {
  return new Date(`${date}T12:00:00.000Z`).getUTCDay();
}

function cycleIndex(date, length) {
  const days = Math.floor(Date.parse(`${date}T00:00:00.000Z`) / 86400000);
  return Math.abs(days) % length;
}

const CONTENT = Object.freeze({
  9: Object.freeze([
    {
      content: '⚽ PREGUNTA DEL DÍA\n\n¿Qué pesa más para ti antes de entrar: la lectura del partido o el movimiento de cuota?\n\nEn BetPro AI exigimos que ambas cuenten la misma historia. Responde y te leemos. #BetProAI',
      evidenceReference: 'betpro-growth:community-question:market-vs-sport:v2'
    },
    {
      content: '🧠 APRENDER A NO APOSTAR también es ventaja.\n\nHoy vigilamos precio, contexto y noticias. Si falta una pieza, no forzamos entrada.\n\nSigue la cuenta: aquí explicamos también por qué descartamos partidos. #ApuestasResponsables',
      evidenceReference: 'betpro-growth:no-bet-discipline:v2'
    }
  ]),
  13: Object.freeze([
    {
      content: '🔎 RADAR BETPRO AI\n\nAntes de señalar un partido revisamos:\n• Bet365 verificable\n• contraste con más mercados\n• bajas y alineaciones\n• tesis deportiva\n• precio mínimo\n\nSíguenos para ver el proceso, no solo el resultado. #Futbol',
      evidenceReference: 'betpro-growth:radar-checklist:v2'
    },
    {
      content: '📊 Una cuota no es una predicción.\n\nLa cuota refleja precio; el análisis estima probabilidad. El valor aparece solo cuando la diferencia compensa el riesgo.\n\n¿Quieres más explicaciones así? Sigue a BetPro AI. #BetProAI',
      evidenceReference: 'betpro-growth:education:price-vs-probability:v2'
    }
  ]),
  18: Object.freeze([
    {
      content: '🚨 ALERTA LIVE\n\nUn movimiento de cuota puede informar, pero nunca sustituye la lectura deportiva. Ritmo, ocasiones, cambios y precio deben coincidir.\n\nSeguimos el directo y avisamos solo si aparece valor real. #FutbolEnDirecto',
      evidenceReference: 'betpro-growth:live-alert:multi-signal:v2'
    },
    {
      content: '⚡ EN DIRECTO NO PERSEGUIMOS CUOTAS\n\nQue el precio suba no convierte una entrada en buena. Primero comprobamos si cambió el partido; después, si el nuevo precio compensa.\n\nSigue BetPro AI para análisis LIVE con criterio. #LiveBetting',
      evidenceReference: 'betpro-growth:live:no-price-chasing:v2'
    }
  ]),
  21: Object.freeze([
    {
      content: '✅ TRANSPARENCIA BETPRO AI\n\nCada decisión debe dejar rastro: cuota tomada, precio mínimo, riesgos, invalidaciones y resultado.\n\nNo borramos el proceso cuando el marcador no acompaña. Sigue la cuenta para ver el historial real. #BetProAI',
      evidenceReference: 'betpro-growth:transparency:ledger:v2'
    },
    {
      content: '📌 CIERRE DEL DÍA\n\nUna buena decisión puede perder y una mala puede ganar. Nuestro estándar es que cada entrada sea defendible con la información disponible.\n\nSigue BetPro AI si prefieres método antes que promesas. #Futbol',
      evidenceReference: 'betpro-growth:decision-quality:v2'
    }
  ])
});

function buildTemplate(now, slot, env = {}) {
  const local = madridParts(now);
  const variants = CONTENT[slot] || [];
  if (!variants.length) return null;
  const variant = variants[(cycleIndex(local.date, variants.length) + dayIndex(local.date)) % variants.length];
  const telegram = text(env.BETPRO_FREE_TELEGRAM_URL);
  const suffix = telegram ? `\n\nCanal gratis: ${telegram}` : '';
  const content = `${variant.content}${suffix}`;
  return content.length <= 280 ? { ...variant, content, date: local.date, slot } : variant;
}

export async function scheduleFollowerGrowthPost(env = {}, options = {}) {
  if (!enabled(env.BETPRO_X_AUTOMATIC_PUBLISHING_ENABLED)) {
    return { ok: true, scheduled: false, skipped: 'x_automatic_policy_disabled' };
  }

  const now = text(options.now) || new Date().toISOString();
  const local = madridParts(now);
  const slot = [...SLOTS].reverse().find((hour) => hour <= local.hour);
  if (slot === undefined) return { ok: true, scheduled: false, skipped: 'no_due_growth_slot' };

  const template = buildTemplate(now, slot, env);
  if (!template) return { ok: false, scheduled: false, blockers: ['X_GROWTH_TEMPLATE_REQUIRED'] };

  const result = await enqueueMarketingPost(env, {
    id: `x-growth-v2-${local.date}-${String(slot).padStart(2, '0')}`,
    kind: 'INSIGHT',
    content: template.content,
    evidenceReference: template.evidenceReference,
    automaticPolicyRequested: true,
    scheduledFor: now
  }, { ...options, now });

  return {
    ...result,
    scheduled: result.ok === true,
    strategy: 'FOLLOWER_GROWTH_V2',
    date: local.date,
    slot
  };
}

export { CONTENT, buildTemplate, madridParts };
export default { scheduleFollowerGrowthPost };
