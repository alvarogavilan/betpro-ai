// Dónde se puede hacer cada apuesta. No hay ninguna fuente gratis y permitida que diga qué partidos tiene Bet365 España en cada momento
// (1/01/2027: ESPN solo da DraftKings; Smarkets tenía Canisius–Marist y Bet365 no), así que el aviso lo dice claro en vez de darlo por hecho.
// Los partidos entre equipos pequeños NO se quitan: ganan +7,6 % (927 apuestas a ciegas de 2018-26), como el resto.
import { minBetfair } from './nfl-viento.mjs';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Equipos (número de ESPN) de las 10 conferencias grandes: ACC, Big Ten, Big 12, SEC, Big East, American, A-10, Mountain West, WCC y Pac-12. */
export const GRANDES = new Set(['2','5','8','9','12','21','23','24','25','26','30','36','38','41','45','46','52','57','58','59','61','66','68','77','84','87','96','97','99','103','120','127','130','135','139','142','145','150','151','152','153','154','156','158','164','167','179','183','194','197','201','202','204','213','218','221','222','227','228','235','238','239','242','245','248','249','251','252','254','257','258','259','264','265','269','275','277','278','279','301','305','328','333','344','356','2005','2086','2116','2132','2166','2168','2184','2226','2230','2244','2250','2294','2305','2306','2325','2350','2351','2390','2429','2439','2440','2483','2492','2501','2507','2509','2539','2541','2550','2567','2579','2599','2603','2608','2628','2633','2636','2641','2655','2670','2724','2751','2752']);
/** 'si' = al menos un equipo de conferencia grande: lo normal es que esté. 'duda' = partido pequeño: puede faltar. */
export const enCasaNcaab = (p) => ([p.local?.id, p.visitante?.id].some((i) => GRANDES.has(String(i))) ? 'si' : 'duda');
/** Nombre corto para la lupa: «Marist» y no «Marist Red Foxes». */
const corto = (e) => esc(e?.loc || e?.nom || '¿?');
const DUDA = '🟠 <b>PUEDE QUE NO ESTÉ</b>: partido pequeño. Si en un minuto no lo encuentras, pásala.';
/** Comparar dos casas suma siempre (ola5/mejorcuota: +0,60 € por cada 50 € en la MLB, 5.568 partidos). `mas` = la línea buena es la más baja. */
export const comparar = (mas, antes = 'Bet365') => `🔁 <b>Mira las dos: Bet365 y la casa de Betfair</b> (la de apuestas deportivas)${antes === 'Betfair' ? ', empezando por Betfair' : ''}. Quédate con la línea más ${mas ? 'baja' : 'alta'}; si es la misma, con la cuota mayor.\n`;
/** Deportes universitarios: la casa de Betfair carga más margen (baloncesto 8,5 % frente a 5 %, misma línea 1,845 frente a 1,91; béisbol 8,3 %). */
export const betfairCara = '🔁 La casa de Betfair <b>suele pagar menos en este deporte</b>: primero Bet365, y Betfair solo si llega a la cuota mínima.\n';
export function dondeNcaab(p, ruta, cuotaMin) {
  const ok = enCasaNcaab(p) === 'si';
  return `<b>DÓNDE APOSTAR</b>\n${ok ? '🟢 <b>LO NORMAL ES QUE ESTÉ</b>: juega un equipo de liga grande.' : DUDA}\n🏠 <b>Bet365</b> → ${ruta}\n🔎 O escribe en la lupa <b>${corto(p.local)}</b> o <b>${corto(p.visitante)}</b>\n${betfairCara}🟡 Betfair Exchange no suele tenerlo; si lo ves, a ${minBetfair(cuotaMin)} o más\n`;
}
/** Resto de deportes: `segura` cuando la competición está siempre en la casa. */
export function dondeOtro(ruta, cuotaMin, segura, duda = 'no siempre tiene todos los partidos', dos = '') {
  return `<b>DÓNDE APOSTAR</b>\n${segura ? '🟢 <b>LO NORMAL ES QUE ESTÉ</b> en Bet365.' : `🟠 <b>PUEDE QUE NO ESTÉ</b>: Bet365 ${duda}. Si no lo encuentras, pásala.`}\n🏠 <b>Bet365</b> → ${ruta}\n${dos}🟡 Betfair Exchange, solo si lo tiene: a ${minBetfair(cuotaMin)} o más\n`;
}
