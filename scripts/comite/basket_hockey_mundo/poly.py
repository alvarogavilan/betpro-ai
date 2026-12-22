"""Bloque B del protocolo con precios reales de Polymarket. Uso: python3 poly.py <poly.pkl>"""
import sys, os, pickle, re, collections, time, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from motor import probar, informe, est
from protocolo import CORTES, coste_poly
L = pickle.load(open(sys.argv[1], 'rb'))
DIA = 86400


def pg(m, s, w='cierre'):
    """ganancia por unidad comprando el lado s en la ventana w (nan si no hubo precio comprable; 0,5 = anulado al 50 %)."""
    x = m['p'][w][s]
    if x is None or not m['res'] or m['res'][0] is None: return np.nan
    return m['res'][s] / coste_poly(x[1]) - 1


def pr(m, w='cierre'):
    """probabilidad de mercado del lado 0 (media de los dos precios comprables; si falta uno, el otro)."""
    a, b = m['p'][w]; v = ([a[1]] if a else []) + ([1 - b[1]] if b else [])
    return sum(v) / len(v) if v else np.nan


ML = sorted((m for m in L if m['mt'] in ('moneyline', '-') and m['gi']), key=lambda m: m['gi'])
G = np.array([m['g'] for m in ML]); SR = np.array([m['serie'] for m in ML]); GI = np.array([m['gi'] for m in ML])
F = np.array([0 if m['gi'] < CORTES[m['g']][0] else 1 if m['gi'] < CORTES[m['g']][1] else 2 for m in ML])
p0 = np.array([pr(m) for m in ML]); t0 = np.array([pr(m, 't60') for m in ML]); e0 = np.array([pr(m, 'pronto') for m in ML])
P0, P1 = (np.array([pg(m, s) for m in ML]) for s in (0, 1))
us = np.isin(G, ('ncaam', 'ncaaw')); ahl = SR == 'ahl-2026'
Ph, Pa = np.where(us, P1, P0), np.where(us, P0, P1); Ph[ahl] = np.nan; Pa[ahl] = np.nan
fav0 = p0 >= .5; pf = np.where(fav0, p0, 1 - p0); PF, PN = np.where(fav0, P0, P1), np.where(fav0, P1, P0)
NOM = {'ncaam': 'NCAAB hombres', 'ncaaw': 'NCAAB mujeres', 'hockey': 'hockey del mundo', 'basket': 'baloncesto del mundo'}
for g in NOM:
    x = G == g; print(f'base {NOM[g]:22s} favorito {est(PF[x & ~np.isnan(PF)])[1]:+.1f}% · no favorito {est(PN[x & ~np.isnan(PN)])[1]:+.1f}% · n {np.sum(x & ~np.isnan(p0))}')
B = [(.5, .6), (.6, .7), (.7, .8), (.8, .9), (.9, 1.0)]
for g in NOM:
    x = G == g
    for a, b in B:
        y = x & (pf >= a) & (pf < b); probar(f'B0 calibración · {NOM[g]}', f'favorito {a:.1f}-{b:.1f}', PF, y, F); probar(f'B0 calibración · {NOM[g]}', f'no favorito {1 - b:.1f}-{1 - a:.1f}', PN, y, F)
for s in sorted(set(SR[(G == 'basket') | (G == 'hockey')])):
    x = SR == s
    if np.sum(x & ~np.isnan(p0)) < 150: continue
    probar('B0/B4 por liga', f'{s} favorito', PF, x, F); probar('B0/B4 por liga', f'{s} no favorito', PN, x, F)
    if s != 'ahl-2026': probar('B0/B4 por liga', f'{s} local', Ph, x, F); probar('B0/B4 por liga', f'{s} visitante', Pa, x, F)
for g in ('hockey', 'basket'):
    x = G == g; ph = np.where(us, 1 - p0, p0)
    for lado, P, q in (('local', Ph, ph), ('visitante', Pa, 1 - ph)):
        probar(f'B4 local/visitante · {NOM[g]}', f'{lado} favorito', P, x & (q >= .55), F); probar(f'B4 local/visitante · {NOM[g]}', f'{lado} no favorito', P, x & (q < .45), F); probar(f'B4 local/visitante · {NOM[g]}', f'{lado} igualado', P, x & (q >= .45) & (q < .55), F)
for g in ('ncaam', 'ncaaw'):
    ph = 1 - p0
    for n_, y in (('local no favorito', ph < .45), ('local igualado', (ph >= .45) & (ph < .55)), ('local favorito 0,55-0,8', (ph >= .55) & (ph < .8))): probar(f'B4 local/visitante · {NOM[g]}', n_, Ph, (G == g) & y, F); probar(f'B4 local/visitante · {NOM[g]}', n_.replace('local', 'visitante contra local'), Pa, (G == g) & y, F)
# B1 movimiento pronto → t60, apuesta al cierre
for g in NOM:
    x = G == g; d = t0 - e0
    for u in (.03, .06):
        up = np.where(d >= u, P0, np.where(d <= -u, P1, np.nan)); dn = np.where(d >= u, P1, np.where(d <= -u, P0, np.nan))
        probar(f'B1 movimiento −24 h → −1 h · {NOM[g]}', f'≥{100 * u:.0f} c: seguir', up, x, F); probar(f'B1 movimiento −24 h → −1 h · {NOM[g]}', f'≥{100 * u:.0f} c: contra', dn, x, F)


# --- calendario por equipo: descanso (todas las competiciones del catálogo juntas; nombres normalizados)
def nz(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower(); s = re.sub(r'\(w\)|\b(bc|kk|bk|hc|basket|basketball|club|baloncesto|istanbul|piraeus|athens|beko|fc|sk|as|ss)\b', ' ', s)
    return re.sub(r'\W+', ' ', s).strip()


hist = collections.defaultdict(list); dsc = np.full((len(ML), 2), np.nan); n4 = np.zeros((len(ML), 2)); prevS = np.empty((len(ML), 2), object); fuera = np.zeros((len(ML), 2)); prevL = np.empty((len(ML), 2), object)
for i, m in enumerate(ML):
    g = m['g']
    for s in (0, 1):
        k = (g, nz(m['lados'][s])); h = hist[k]
        if h:
            j, sj = h[-1]; dsc[i, s] = (GI[i] - GI[j]) / DIA; prevS[i, s] = SR[j]; n4[i, s] = sum(GI[i] - GI[a] < 3.6 * DIA for a, _ in h[-4:])
            c = 0
            for a, b in reversed(h):
                if (b == 1) != (g[:4] == 'ncaa'): c += 1
                else: break
            fuera[i, s] = c
    for s in (0, 1): hist[(g, nz(m['lados'][s]))].append((i, s))
hk = G == 'hockey'; b2b = dsc < 1.35


def contra(m0, m1): return np.where(m0 & ~m1, P1, np.where(m1 & ~m0, P0, np.nan)), np.where(m0 & ~m1, P0, np.where(m1 & ~m0, P1, np.nan))


for et, y in (('todas', hk), ('AHL', ahl), ('KHL', SR == 'khl-2026'), ('Europa central y norte', hk & ~ahl & (SR != 'khl-2026'))):
    a, b = contra(b2b[:, 0], b2b[:, 1]); probar('B2 hockey, cansancio', f'{et}: uno jugó ayer y el otro no → el descansado', a, y, F); probar('B2 hockey, cansancio', f'{et}: … → el que jugó ayer', b, y, F)
a, b = contra(n4[:, 0] >= 2, n4[:, 1] >= 2); probar('B2 hockey, cansancio', '3.er partido en 4 días frente a no → el descansado', a, hk, F); probar('B2 hockey, cansancio', '3.er partido en 4 días → el cansado', b, hk, F)
a, b = contra((dsc[:, 0] - dsc[:, 1] <= -2) & (dsc[:, 0] < 10), (dsc[:, 1] - dsc[:, 0] <= -2) & (dsc[:, 1] < 10)); probar('B2 hockey, cansancio', '≥2 días menos de descanso → el descansado', a, hk, F); probar('B2 hockey, cansancio', '≥2 días menos de descanso → el otro', b, hk, F)
khl = SR == 'khl-2026'; LEJ = ('admiral', 'amur', 'shanghai', 'vladivostok', 'khabarovsk'); lej = np.array([[any(k in nz(x) for k in LEJ) for x in m['lados']] for m in ML])
probar('B2 KHL, viaje largo', 'visitante de fuera en Extremo Oriente → local', Ph, khl & lej[:, 0] & ~lej[:, 1], F); probar('B2 KHL, viaje largo', '… → visitante', Pa, khl & lej[:, 0] & ~lej[:, 1], F)
probar('B2 KHL, viaje largo', 'equipo de Extremo Oriente de gira → local', Ph, khl & ~lej[:, 0] & lej[:, 1], F); probar('B2 KHL, viaje largo', '… → visitante de Extremo Oriente', Pa, khl & ~lej[:, 0] & lej[:, 1], F)
eu = hk & ~ahl
probar('B2 local que vuelve de gira', 'local tras ≥3 fuera → visitante', Pa, eu & (fuera[:, 0] >= 3), F); probar('B2 local que vuelve de gira', 'local tras ≥3 fuera → local', Ph, eu & (fuera[:, 0] >= 3), F)
probar('B2 local que vuelve de gira', 'visitante en su ≥3.er partido fuera → local', Ph, eu & (fuera[:, 1] >= 2), F)
bk = G == 'basket'; EUR = ('euroleague-basketball', 'bkeurocup-games', 'basketball-champions-league'); isE = np.isin(SR, EUR); NAC = np.isin(SR, ('liga-endesa', 'basketball-series-a', 'bkbbl', 'pro-a', 'bkbsl', 'bkplk-games', 'bklkl-games', 'bkisrsl-games'))
vE = np.array([[(prevS[i, s] in EUR) and dsc[i, s] <= 3.2 for s in (0, 1)] for i in range(len(ML))])
a, b = contra(vE[:, 0], vE[:, 1]); probar('B3 doble jornada Europa y liga', 'liga nacional: solo uno jugó en Europa ≤3 días antes → el otro', a, NAC, F); probar('B3 doble jornada Europa y liga', '… → el que viene de Europa', b, NAC, F)
probar('B3 doble jornada Europa y liga', 'liga nacional: viene de Europa y es favorito ≥0,7 → no favorito', PN, NAC & (pf >= .7) & np.where(fav0, vE[:, 0], vE[:, 1]), F)
sh = dsc <= 2.6; a, b = contra(sh[:, 0], sh[:, 1]); probar('B3 doble jornada Europa y liga', 'Europa: solo uno jugó ≤2 días antes → el descansado', a, isE, F); probar('B3 doble jornada Europa y liga', '… → el que jugó', b, isE, F)
probar('B3 doble jornada Europa y liga', 'Euroliga: visitante con ≤2 días y local descansado → local', Ph, isE & sh[:, 1] & ~sh[:, 0], F)
asi = np.isin(SR, ('cba', 'kbl', 'nbl')); b = dsc < 1.6; x1, x2 = contra(b[:, 0], b[:, 1]); probar('B3 Asia y Australia', 'CBA/KBL/NBL: uno jugó ayer → el descansado', x1, asi, F); probar('B3 Asia y Australia', '… → el que jugó ayer', x2, asi, F)
GTS = ('panathinaikos', 'olympiacos', 'olympiakos', 'fenerbahce', 'efes', 'crvena', 'red star', 'partizan', 'zvezda', 'paok', 'aris', 'galatasaray', 'besiktas', 'maccabi', 'hapoel'); cal = np.array([any(k in nz(m['lados'][0]) for k in GTS) for m in ML])
probar('B4 pistas calientes', 'local Grecia/Turquía/Serbia/Israel en Europa → local', Ph, isE & cal, F); probar('B4 pistas calientes', '… → visitante', Pa, isE & cal, F); probar('B4 pistas calientes', '… local no favorito → local', Ph, isE & cal & (p0 < .5), F)
w = G == 'ncaaw'; mm = np.array([time.gmtime(t).tm_mon for t in GI]); dd = np.array([time.gmtime(t).tm_mday for t in GI]); xm = ((mm == 12) & (dd >= 18)) | ((mm == 1) & (dd <= 4))
probar('B4 pistas calientes', 'NCAAB mujeres favorito ≥0,8 en Navidad → no favorito', PN, w & xm & (pf >= .8), F)
# --- B6 totales, hándicap y escalera
for g in ('ncaam', 'basket'):
    for mt, (n0, n1) in (('totals', ('más', 'menos')), ('spreads', ('el que da puntos', 'el que recibe puntos'))):
        X = [m for m in L if m['g'] == g and m['mt'] == mt and any(m['p']['cierre'])]
        ev = collections.defaultdict(list)
        for m in X: ev[m['ev']].append(m)
        for et, sel in (('línea principal', lambda v: min(v, key=lambda m: abs(pr(m) - .5))),):
            Y = [sel(v) for v in ev.values()]; Y = [m for m in Y if .4 <= pr(m) <= .6]
            f = np.array([0 if m['gi'] < CORTES[g][0] else 1 if m['gi'] < CORTES[g][1] else 2 for m in Y])
            for s, n_ in ((0, n0), (1, n1)): probar(f'B6 {mt} · {NOM[g]}', f'{et} → {n_}', np.array([pg(m, s) for m in Y]), np.ones(len(Y), bool), f)
        if g == 'ncaam':
            for a, b in ((.03, .2), (.2, .35), (.65, .8), (.8, .97)):
                for s, n_ in ((0, n0), (1, n1)):   # una línea por partido: la primera del catálogo que cae en el tramo (sin mirar el resultado)
                    Y = []
                    for v in ev.values():
                        z = [m for m in v if m['p']['cierre'][s] and a <= m['p']['cierre'][s][1] < b]
                        if z: Y.append(min(z, key=lambda m: abs(m['p']['cierre'][s][1] - (a + b) / 2)))
                    f = np.array([0 if m['gi'] < CORTES[g][0] else 1 if m['gi'] < CORTES[g][1] else 2 for m in Y])
                    probar(f'B6 escalera {mt} · {NOM[g]}', f'{n_} a {a:.2f}-{b:.2f}', np.array([pg(m, s) for m in Y]), np.ones(len(Y), bool), f)
# --- NCAAB hombres: Bloque A aplicado a Polymarket no se repite; descanso en mujeres
bw = dsc < 1.35; a, b = contra(bw[:, 0], bw[:, 1]); probar('B2 NCAAB mujeres, cansancio', 'una jugó ayer → la descansada', a, w, F)
informe('Polymarket, baloncesto y hockey del mundo')
pickle.dump(dict(serie=SR, g=G, gi=GI, p0=p0, t0=t0, e0=e0, r0=np.array([m['res'][0] if m['res'] else np.nan for m in ML], float), us=us, dos=np.array([(m['p']['cierre'][0][1] + m['p']['cierre'][1][1] - 1) if all(m['p']['cierre']) else np.nan for m in ML]), vpre=np.array([m['vpre'] for m in ML])), open(os.path.join(os.path.dirname(sys.argv[1]), 'ml.pkl'), 'wb'))
