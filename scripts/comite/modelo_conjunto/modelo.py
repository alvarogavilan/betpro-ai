"""Modelo conjunto (23/12/2026): junta todo lo que se sostiene y calcula qué hace falta para ganar 1.000 €/mes de media.
La ventaja de cada pieza es INCIERTA: cada simulación sortea una ventaja real (media y desviación de la evidencia) y la mantiene 12 meses.
Importes en unidades (1 u = importe normal). Uso: python3 modelo.py"""
import numpy as np
rng = np.random.default_rng(7); N = 20000
# meses de enero (0) a diciembre (11)
sep_ene = [4, 0, 0, 0, 0, 0, 0, 0, 12, 13, 13, 13]
liga = lambda x: [x, x, x, x, x, x*.2, x*.2, x*.8, x, x, x, x]
# nombre: (apuestas por mes, tipo, cuota, ventaja media, desviación de la ventaja, comentario)
P = {
 'viento':  (sep_ene, 'bin', 1.91, .045, .035),        # previsión a 1-2 días +4,4/+4,7 %; 2006-26 +4,2/+5,7 % según margen
 'pago':    (liga(18), 'promo', 3.0, .025, .015),      # 5 % de comisión y un salto peor: 18/mes, EV teórico +3 %; se resta por precio
}
Q = {
 'ncaaw':   ([0, 0, 90, 0, 0, 0, 0, 0, 0, 0, 0, 0], 'bin', 1.91, .04, .04),   # +10 % sin aprobar (ELEGIR z 0,62): encogida a menos de la mitad
 'hockey':  ([4, 4, 4, 0, 0, 0, 0, 0, 0, 4, 4, 4], 'bin', 1.95, .06, .08),    # +26 % con n 150: muy encogida
 'nrl_afl': ([0, 0, 28, 4, 4, 4, 4, 3, 2, 0, 0, 0], 'bin', 1.94, .04, .06),   # +16 % sin aprobar
}
def simula(piezas):
    G = np.zeros((N, 12))
    for n_mes, tipo, q, mu, sd in piezas.values():
        e = rng.normal(mu, sd, N)
        for m, n in enumerate(n_mes):
            n = int(round(n))
            if not n: continue
            if tipo == 'bin':
                p = np.clip((1 + e) / q, .01, .99); w = rng.binomial(n, p); G[:, m] += w * (q - 1) - (n - w)
            else:                                      # pago anticipado: pérdida pequeña fija; premio de q con prob. 1,7 %
                p = .0171; ql = e - p * q; G[:, m] += n * ql + rng.binomial(n, p, N) * q
    return G
def bache(G):
    c = np.cumsum(G, 1); mx = np.maximum.accumulate(np.maximum(c, 0), 1); return (mx - c).max(1)
for nom, pz in (('SEGURO: viento + pago anticipado', P), ('TODO: más las 3 pistas, si aprueban', {**P, **Q})):
    G = simula(pz); A = G.sum(1); b = bache(G); n = sum(sum(x[0]) for x in pz.values())
    media = A.mean() / 12; print(f'\n== {nom}: {n:.0f} apuestas/año · {media:.2f} unidades/mes de media')
    for u in (50, 100, 200, 300, 500, 1000 / media):
        print(f'  importe {u:6.0f} €: media {media*u:+6.0f} €/mes · año malo (1 de 10) {np.quantile(A,.1)*u:+7.0f} · normal {np.median(A)*u:+7.0f} · bueno {np.quantile(A,.9)*u:+7.0f} · años en verde {100*(A>0).mean():.0f}% · meses en verde {100*(G[G!=0]>0).mean():.0f}% · peor bache 1 de 10 años {np.quantile(b,.9)*u:.0f} · 1 de 100 {np.quantile(b,.99)*u:.0f} · llega a 1.000/mes {100*(A*u>=12000).mean():.0f}%')
