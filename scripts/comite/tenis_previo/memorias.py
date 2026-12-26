"""Memorias largas por jugador (Sackmann 2009-2026 + marcadores ya acabados de Polymarket). Todo con partidos anteriores al que se predice."""
import re, math, bisect
import numpy as np
from collections import defaultdict
D = 86400.; exp10 = lambda e: 1 / (1 + 10 ** (-e / 400))
def set_p(p, bo5=False):
    lo, hi = 0., 1.
    for _ in range(25):
        s = (lo + hi) / 2; f = s ** 3 * (10 - 15 * s + 6 * s * s) if bo5 else s * s * (3 - 2 * s); lo, hi = (s, hi) if f < p else (lo, s)
    return s
TS = np.array([set_p(i / 1000) for i in range(1001)]); TS5 = np.array([set_p(i / 1000, True) for i in range(1001)])
def marcador(s): return [(int(a), int(b)) for a, b in re.findall(r'(\d+)-(\d+)', re.sub(r'\(.*?\)|\[.*?\]', '', str(s)))]
class Memoria:
    # entrada: (t, gano, p_esperada, set1, p_set1, largo, p_largo, juegos_dif_esperado, cuota_juegos, mano rival, ciudad, bo5, rango propio, elo dif, rival, retirada)
    def __init__(s): s.L = defaultdict(list); s.JG = defaultdict(lambda: [0., 0]); s.pico = {}
    def mete(s, sx, w, l, t, E, sc, bo5, su, c, hw, hl, rw=None, rl=None):
        if 'W/O' in str(sc): return
        ret = bool(re.search('RET|DEF|ABD', str(sc))); g = marcador(sc); pw = exp10(E); n = len(g); ok = not ret and n >= 2
        T_ = TS5 if bo5 else TS; sw = float(T_[int(round(pw * 1000))]); jg = sum(a + b for a, b in g); fav = min(9, int(abs(pw - .5) * 20)); k = (sx, su, bo5, fav); m = s.JG[k]; med = m[0] / m[1] if m[1] > 30 else (38 if bo5 else 22.5)
        if ok: m[0] += jg; m[1] += 1
        gw, gl = sum(a for a, b in g), sum(b for a, b in g); largo = (n == 3) * 1. if ok and not bo5 else None; pl = 2 * sw * (1 - sw)
        s1 = None if not g or (ret and n < 2) else 1. if g[0][0] > g[0][1] else 0.
        for p, o, r, pe, ps, s1_, gm, h, rk, e in ((w, l, 1., pw, sw, s1, gw / max(1, gw + gl), hl, rw, E), (l, w, 0., 1 - pw, 1 - sw, None if s1 is None else 1 - s1, gl / max(1, gw + gl), hw, rl, -E)):
            x = (t, r, pe, s1_, ps, largo, pl, jg - med if ok else None, gm if ok else None, h, c, bo5, rk, e, o, ret and r == 0); L = s.L[(sx, p)]
            if L and L[-1][0] > t: bisect.insort(L, x, key=lambda z: z[0])
            else: L.append(x)
    def antes(s, sx, p, t):
        L = s.L.get((sx, p), []); return L[:bisect.bisect_left(L, t, key=lambda z: z[0])]
    def rasgos(s, sx, p, o, t, c, mano_o):
        L = s.antes(sx, p, t); f = {}
        if len(L) < 5: return None
        R = L[-200:]; en = lambda xs, k, nmin=0: (sum(xs) / (len(xs) + k)) if len(xs) >= nmin else None
        ge = en([x[1] - x[2] for x in R], 20)
        f['arr'] = en([(x[3] - x[4]) - (x[1] - x[2]) * .7 for x in R if x[3] is not None], 30, 30); f['tres'] = en([x[5] - x[6] for x in R if x[5] is not None], 40, 30); f['jue'] = en([x[7] for x in R if x[7] is not None and not x[11]], 40, 30)
        a = [x[1] - x[2] for x in L[-400:] if x[9] == 'L']; b = [x[1] - x[2] for x in L[-400:] if x[9] == 'R']; f['zur'] = en(a, 15) - en(b, 15) if len(a) >= 12 and len(b) >= 30 else None
        ci = [x[1] - x[2] for x in L if x[10] == c and x[0] < t - 120 * D]; f['ciu'] = en(ci, 5) if len(ci) >= 4 else None; f['nciu'] = len(ci)
        cc = [x[1] - x[2] for x in L if x[11]]; f['b5'] = en(cc, 12) - ge if len(cc) >= 10 else None
        u = [x for x in L[-12:] if x[8] is not None and x[0] > t - 120 * D]
        if len(u) >= 7: gm = sum(x[8] for x in u) / len(u); esp = 1 / (1 + math.exp(-(gm - .5) * 21)); f['sue'] = sum(x[1] for x in u) / len(u) - esp
        else: f['sue'] = None
        rk = [x[12] for x in L if x[12] and x[12] == x[12]]; f['pico'] = min(rk) if rk else None; f['rk'] = rk[-1] if rk else None; f['picoviejo'] = min([x[12] for x in L if x[12] and x[12] == x[12] and x[0] < t - 365 * D] or [9999])
        z = [x for x in L[-40:] if x[14] == o and x[0] > t - 60 * D]; f['rev'] = None if not z else z[-1][1]; f['ndias'] = None if not z else (t - z[-1][0]) / D
        y = L[-1]; f['sorp'] = y[1] == 1 and y[13] <= -200 and t - y[0] < 10 * D; f['dec'] = y[1] == 0 and y[13] >= 200 and t - y[0] < 21 * D
        return f
class Cinta:
    """va metiendo partidos por orden: Sackmann entra 16 días después de empezar el torneo (nunca ve el partido que se predice); si el mismo partido está en Polymarket con marcador, se usa ese"""
    def __init__(s, F, pares):
        s.M = Memoria(); t = F.f.values.astype('datetime64[s]').astype(float); B5 = F.bo.astype(str).str.startswith('5').values; s.Q = []; s.i = 0
        for sx, w, l, E, sc, su, c, hw, hl, rw, rl, o, tt, b in zip(F.sx, F.w, F.l, F.E, F.score, F.su, F.c, F.wh, F.lh, F.rw, F.rl, F.o, t, B5):
            if any(-2 * D < x - tt < 16 * D for x in pares.get((sx, frozenset((w, l))), ())): continue
            s.Q.append((tt + 16 * D + o * 3600, sx, w, l, E, sc, b, su, c, hw, hl, rw, rl))
        s.Q.sort(key=lambda z: z[0]); s.P = []
    def hasta(s, t):
        while True:
            a = s.Q[s.i][0] if s.i < len(s.Q) else 9e12; b = s.P[0][0] if s.P else 9e12
            if min(a, b) > t: return
            if a <= b: x = s.Q[s.i]; s.i += 1
            else: x = s.P.pop(0)
            s.M.mete(x[1], x[2], x[3], *((x[0],) + x[4:]))
    def pon(s, x): bisect.insort(s.P, x, key=lambda z: z[0])
