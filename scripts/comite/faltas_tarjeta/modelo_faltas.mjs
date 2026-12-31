// P(ver tarjeta de aquí al final y antes de ser cambiado) de un jugador de campo que sigue en el campo SIN tarjeta.
// e: {m minuto (con descuento: 90+3 = 93), k faltas hechas, k10 faltas en los últimos 10 min, dif goles a favor de su equipo, tm/tr tarjetas ya vistas por su equipo/rival,
//     tit 1 si fue titular, jug minutos que lleva jugados, jf 1 si ACABA de hacer una falta sin tarjeta, am amarillas de liga esta temporada, puesto cen|lat|med|ban|del}
// fichas (opcionales): J [titularidades, tarjetas, faltas, tarjetas que tocaban], E su equipo y R el rival [partidos, tarjetas, faltas recibidas], A árbitro [partidos, tarjetas], L liga [partidos, tarjetas, faltas]
export function pTarjeta(M, e, { J = [0, 0, 0, 0], E = [0, 0, 0], R = [0, 0, 0], A = [0, 0], L = [0, 0, 0] } = {}) {
  const fl = (L[2] + 240) / (L[0] + 10) / 22, yl = (L[1] + 42) / (L[0] + 10) / 22, ln = Math.log, t = Math.max(1, 95 - e.m) / 50, k = e.k, k4 = Math.min(k, 4), s = b => (b ? 1 : 0);
  const su = ln((J[1] + 2) / (J[3] + 2)), ar = ln((A[1] + 15 * yl * 22) / (A[0] + 15) / (yl * 22)), tit = e.tit ?? 1, jf = e.jf ?? 0, gan = s(e.dif > 0), per = s(e.dif < 0);
  const x = { lt: ln(t), t, sup: 1 - tit, sj: (1 - tit) * Math.min(e.jug ?? 0, 45) / 45, ly: ln((J[1] + 15 * yl) / (J[0] + 15) / yl), lf: ln((J[2] + 5 * fl) / (J[0] + 5) / fl), ar, lg: ln(yl / 0.19),
    ey: ln((E[1] + 5 * yl * 11) / (E[0] + 5) / (yl * 11)), rs: ln((R[2] + 5 * fl * 11) / (R[0] + 5) / (fl * 11)), k1: s(k >= 1), k2: s(k >= 2), k3: s(k >= 3), k4: s(k >= 4), kt: k4 * ln(t), k10: Math.min(e.k10 ?? 0, 3), jf, jft: jf * ln(t),
    su, ksu: su * k4, kar: ar * k4, gan, per, d2: s(Math.abs(e.dif) >= 2), gt: gan * s(e.m >= 70), pt: per * s(e.m >= 70), tm: Math.min(e.tm ?? 0, 5), tr: Math.min(e.tr ?? 0, 5), ape: s((e.am ?? 0) % 5 === 4) };
  for (const g of ['cen', 'lat', 'med', 'ban', 'del']) x['p_' + g] = s(e.puesto === g);
  let z = M.b0; for (const [c, [b, mu, sd]] of Object.entries(M.x)) z += b * (x[c] - mu) / sd;
  return 1 / (1 + Math.exp(-z));
}
export const cuotaMinima = p => 1.03 / p;
if (process.argv[3]) { const fs = await import('node:fs'), M = JSON.parse(fs.readFileSync(process.argv[2])), c = JSON.parse(fs.readFileSync(process.argv[3])); let d = 0; for (const q of c) d = Math.max(d, Math.abs(pTarjeta(M, q.e, q) - q.p)); console.log('casos', c.length, 'diferencia máxima', d.toFixed(5)); }
