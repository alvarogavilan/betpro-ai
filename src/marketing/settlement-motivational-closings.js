// A bank of short, professional closing lines for settlement publications (Telegram + X), varied
// by real outcome so the same sentence never repeats identically pick after pick. Never claims a
// guarantee, never minimizes a real loss as a disguised win -- LOST closings stay honest about the
// result while reaffirming the process. Selection is deterministic (seeded by recordId), not
// random, matching the rest of the codebase's "never random" content policy -- the same settled
// pick always renders the same closing if the settlement message is rebuilt.

const WON_CLOSINGS = Object.freeze([
  'Un acierto más para el registro; lo que se sostiene en el tiempo es el proceso, no un resultado aislado.',
  'Ganada con la misma disciplina de siempre. Vamos con el siguiente análisis exigiendo lo mismo.',
  'El criterio sostuvo la decisión y hoy el resultado acompañó. Se sigue igual, gane o pierda la próxima.',
  'Otra pieza para el histórico verificable. La vara de evidencia no baja porque haya salido bien.',
  'Acertar reafirma el método, pero el método ya valía antes de conocer el resultado.',
  'Buen cierre de este pick. La próxima decisión se toma con el mismo rigor, sin relajar nada.'
]);

const LOST_CLOSINGS = Object.freeze([
  'Pick perdido. Se registra con la misma transparencia y el mismo detalle, sin maquillarlo.',
  'No salió esta vez. La decisión se sostenía con evidencia real; el marcador no cambia eso.',
  'Una selección bien fundamentada también puede perder. Se revisa el proceso, no se abandona.',
  'Resultado adverso. Aquí no se borra ni se edita el historial: queda registrado exactamente igual.',
  'Se pierde esta apuesta. La disciplina para la siguiente decisión no cambia por esto.',
  'Un fallo no invalida el análisis: confirma que el fútbol se estudia, nunca se controla del todo.'
]);

const NEUTRAL_CLOSINGS = Object.freeze([
  'Sin decisión clara del mercado hoy. El siguiente análisis mantiene el mismo estándar de evidencia.',
  'Ni acierto ni fallo en esta ocasión. Seguimos con el mismo rigor en la próxima selección.',
  'El resultado no define esta apuesta en concreto. Vamos con la siguiente exigiendo lo mismo de siempre.'
]);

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

export { WON_CLOSINGS, LOST_CLOSINGS, NEUTRAL_CLOSINGS, DAY_POSITIVE_CLOSINGS, DAY_NEGATIVE_CLOSINGS, DAY_NEUTRAL_CLOSINGS };
export default { motivationalClosing, dailyClosing };
