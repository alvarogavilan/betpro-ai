// A bank of short, professional closing lines for settlement publications (Telegram + X), varied
// by real outcome so the same sentence never repeats identically pick after pick. Never claims a
// guarantee, never minimizes a real loss as a disguised win -- LOST closings stay honest about the
// result while reaffirming the process. Selection is deterministic (seeded by recordId), not
// random, matching the rest of the codebase's "never random" content policy -- the same settled
// pick always renders the same closing if the settlement message is rebuilt.

// 2026-09-16 (real, repeated CEO report: "las explicaciones y resultados siguen pobres, me
// gustaría más euforia cuando se gana y cuando se pierde frases motivadoras, hay que conseguir que
// la gente no se decepcione" -- the second time this exact complaint landed after the first
// closing bank already shipped). The original bank was honest but flat: zero exclamation marks,
// zero celebratory language, the same five words on rotation (proceso, criterio, disciplina,
// rigor, evidencia). A WON line never sounded happy and a LOST line read like a risk-disclosure
// footnote, not something that comforts a disappointed follower. This rewrite keeps every hard
// constraint intact -- never invents or exaggerates a real number, never claims a guarantee
// (PROHIBITED_CLAIMS), never mentions other bookmakers (MULTIBOOK_LANGUAGE), a LOST line never
// dresses the result up as a win -- while actually sounding like a win and like real encouragement,
// and doubles the bank size (6 -> 12 each for WON/LOST) so the same phrase repeats far less often
// at real pick volume.
const WON_CLOSINGS = Object.freeze([
  '¡Otra ganada al bolsillo! El análisis lo pedía y el marcador lo confirmó — así se construye la racha, pick a pick.',
  '¡Vamos con todo! Este acierto es la prueba de que el método funciona cuando se respeta sin atajos.',
  '¡Sí señor! El criterio sostuvo la decisión y hoy el resultado acompañó — a por la siguiente con la misma hambre.',
  'Otra vez en verde. La disciplina de siempre, hoy con premio — y mañana se exige exactamente lo mismo.',
  '¡Buenísima! Cuando la evidencia manda y el resultado responde, se siente distinto — a celebrar y a seguir.',
  'Sumamos otra al histórico verificable, con la misma vara de siempre. Así se gana con cabeza, no con suerte.',
  '¡Directo al marcador! El trabajo de fondo se nota justo en momentos así — seguimos con el mismo nivel de exigencia.',
  'Acertar reafirma el método, y hoy además sabe bien. A por el siguiente análisis con la misma energía.',
  '¡Otra sonrisa para el grupo! El rigor de siempre, hoy convertido en resultado — que no baje la guardia nadie.',
  'Buen cierre de este pick, de los que dan gusto. La próxima decisión se toma con el mismo nivel, sin relajar nada.',
  '¡Esto es lo que buscamos! Evidencia real, paciencia y hoy premio — la próxima se ataca igual de fuerte.',
  'Ganada con estilo. El método ya valía antes de conocer el resultado — hoy además lo confirma el marcador.'
]);

const LOST_CLOSINGS = Object.freeze([
  'Sabemos que duele ver esta cuota en rojo. El análisis fue sólido; hoy tocó perder, mañana volvemos con el mismo hambre.',
  'No es un mal día para tirar la toalla — es un día más para confiar en el proceso que nos trajo hasta aquí. Seguimos juntos.',
  'Esta vez no salió, y se dice claro, sin excusas. La decisión se sostenía con evidencia real; el marcador no cambia eso.',
  'Un pinchazo duele, pero no borra el trabajo de fondo. Aquí no se maquilla nada: se registra igual y se sigue con la misma cabeza.',
  'Va a haber días así — forman parte del camino. Lo que no cambia es el rigor con el que se elige la siguiente.',
  'Pick perdido, ánimo intacto. Una selección bien fundamentada también puede fallar; el método sigue siendo el mismo.',
  'Hoy no tocaba, y está bien decirlo así de claro. Mañana seguimos con la misma exigencia, sin bajar los brazos.',
  'Resultado adverso, transparencia total: aquí no se borra ni se edita el historial. Vamos a por la próxima con la cabeza alta.',
  'Un fallo no invalida el análisis — confirma que esto se estudia en serio, nunca se controla del todo. Seguimos.',
  'Se siente perder, y no pasa nada por decirlo. La disciplina de siempre sigue intacta para la próxima decisión.',
  'No salió, pero el criterio que hay detrás no se improvisa. Aquí seguimos, con el mismo nivel de exigencia de siempre.',
  'Un día gris no define la racha. Se aprende, se revisa y se vuelve con la misma evidencia real de siempre.'
]);

const NEUTRAL_CLOSINGS = Object.freeze([
  'Sin decisión clara del mercado hoy. El siguiente análisis mantiene el mismo estándar de evidencia.',
  'Ni acierto ni fallo en esta ocasión. Seguimos con el mismo rigor en la próxima selección.',
  'El resultado no define esta apuesta en concreto. Vamos con la siguiente exigiendo lo mismo de siempre.'
]);

// 2026-09-16 (same real CEO report): the closing used to sit under one neutral 📊 icon regardless
// of outcome, which flattened any chance of the message itself feeling different when we win vs
// when we lose. A dedicated icon per outcome costs nothing and reads instantly, before a single
// word is parsed.
function motivationalIcon(outcome, seed) {
  const key = text(outcome).toUpperCase();
  if (key === 'WON') return stableIndex(seed, 2) === 0 ? '🎉' : '🔥';
  if (key === 'LOST') return stableIndex(seed, 2) === 0 ? '💪' : '🤝';
  return '📊';
}

// 2026-09-15 (real CEO report: "al final de cada día... una frase motivadora o de psicología
// enorme"). Per-pick closings above talk about a single result; this bank instead speaks to the
// whole day's net result (profit/loss/break-even in units) so the daily digest can close on a
// distinct, bigger register than any individual pick's closing line.
const DAY_POSITIVE_CLOSINGS = Object.freeze([
  'El día cierra en positivo, pero la fuerza real está en repetir el mismo proceso mañana, gane o pierda el mercado.',
  'Un buen cierre no cambia el estándar de exigencia: la evidencia manda mañana exactamente igual que hoy.',
  'Se suma una jornada más al histórico. La disciplina que lo hizo posible es lo único que se repite sin excusas.',
  'Día ganador, pero la victoria pertenece al método, no a la suerte. Mañana se exige lo mismo, sin relajarse.'
]);
const DAY_NEGATIVE_CLOSINGS = Object.freeze([
  'El día cierra en negativo. Se registra sin maquillaje: una racha no reescribe un proceso construido con evidencia real.',
  'Jornada perdida en el marcador, no en el criterio. Mañana se sigue exigiendo la misma evidencia, sin desesperar ni forzar nada.',
  'Un día rojo no invalida el trabajo de fondo. La constancia se mide en meses, nunca en una sola jornada.',
  'Se pierde hoy. La fortaleza real no es no fallar nunca, sino sostener el mismo rigor justo después de un mal día.'
]);
const DAY_NEUTRAL_CLOSINGS = Object.freeze([
  'Día parejo, sin sobresaltos. El mismo estándar de evidencia sigue mandando mañana.',
  'Jornada de transición. Ni euforia ni desánimo: el proceso es lo único que se sostiene en el tiempo.',
  'Un día neutro también enseña: paciencia y criterio, no la urgencia del resultado inmediato.'
]);

function text(value) { return String(value ?? '').trim(); }

function stableIndex(seed, length) {
  const value = text(seed);
  if (length <= 0) return 0;
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  return hash % length;
}

function closingBankFor(outcome) {
  const key = text(outcome).toUpperCase();
  if (key === 'WON') return WON_CLOSINGS;
  if (key === 'LOST') return LOST_CLOSINGS;
  return NEUTRAL_CLOSINGS;
}

// `seed` should be something stable per settled pick (e.g. the record id) so the same pick always
// renders the same closing across retries/rebuilds, while different picks spread across the bank.
export function motivationalClosing(outcome, seed) {
  const bank = closingBankFor(outcome);
  return bank[stableIndex(seed, bank.length)];
}

// `netUnits` is the day's net result (positive/negative/zero); `seed` should be stable per day
// (e.g. the Madrid date key) so the same day always renders the same closing.
export function dailyClosing(netUnits, seed) {
  const value = Number(netUnits);
  const bank = value > 0 ? DAY_POSITIVE_CLOSINGS : value < 0 ? DAY_NEGATIVE_CLOSINGS : DAY_NEUTRAL_CLOSINGS;
  return bank[stableIndex(seed, bank.length)];
}

export { WON_CLOSINGS, LOST_CLOSINGS, NEUTRAL_CLOSINGS, DAY_POSITIVE_CLOSINGS, DAY_NEGATIVE_CLOSINGS, DAY_NEUTRAL_CLOSINGS, motivationalIcon };
export default { motivationalClosing, dailyClosing, motivationalIcon };
