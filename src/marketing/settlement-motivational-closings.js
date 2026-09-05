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

export { WON_CLOSINGS, LOST_CLOSINGS, NEUTRAL_CLOSINGS };
export default { motivationalClosing };
