import fs from 'node:fs';

const now = new Date();
const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).formatToParts(now);
const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
const hour = Number(values.hour);
const minute = Number(values.minute);
const localStamp = `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute} Europe/Madrid`;

const slots = {
  8: {
    id: 'MORNING',
    xCopy: 'Un dato aislado no explica un partido. BetPro AI cruza histórico, forma, contexto deportivo y mercado antes de elevar una oportunidad a revisión humana. #BetProAI #Futbol #IA',
    reason: 'Franja educativa de mañana: construir autoridad y explicar cómo trabaja el sistema.'
  },
  13: {
    id: 'MIDDAY',
    xCopy: '¿Qué pesa más para ti al analizar un partido: forma reciente, táctica, bajas o movimiento de cuotas? En BetPro AI medimos las cuatro antes de decidir. #BetProAI #Futbol',
    reason: 'Franja de interacción del mediodía: provocar respuestas y conocer mejor a la audiencia.'
  },
  19: {
    id: 'EVENING',
    xCopy: 'Estamos construyendo BetPro AI con una regla sencilla: si faltan datos fiables, no hay pick. Hoy siguen avanzando el motor live, la biblioteca mundial y el comité con vetos reales. #BetProAI #Futbol #SportsTech',
    reason: 'Franja de tarde-noche: máxima atención deportiva y contenido de construcción pública.'
  }
};

const slot = slots[hour];
if (!slot || minute < 35 || minute > 59) {
  console.log(JSON.stringify({ ok: true, due: false, localStamp }));
  process.exit(0);
}

const payload = {
  due: true,
  slot: slot.id,
  recommendedAt: localStamp,
  xCopy: slot.xCopy,
  hashtags: [],
  reason: slot.reason,
  humanReviewRequired: true,
  xPublishingEnabled: false,
  telegramDestination: 'CEO_PRIVATE_ONLY'
};
fs.writeFileSync('ceo-marketing-dispatch.json', JSON.stringify(payload, null, 2));
console.log(JSON.stringify({ ok: true, due: true, slot: slot.id, localStamp }));
