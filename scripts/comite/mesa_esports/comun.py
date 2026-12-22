"""Precios comprables (operaciones reales de Polymarket) y evaluación ENTRENO/ELEGIR/CIEGO con el protocolo de protocolo.py."""
import os, re, pickle, math, collections, unicodedata
import numpy as np, pandas as pd
from protocolo import CORTE, N_MIN, coste
DAT = os.environ.get('MESA_DATOS', '/home/user/datos_mesa')


def nn(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', str(s).lower()) if unicodedata.category(c) != 'Mn'); return re.sub(r'\b(team|esports?|gaming|club|gg|e-sports)\b|[^a-z0-9]', '', s) or re.sub(r'[^a-z0-9]', '', s)


class Ops:
    """Cada operación de un tomador es una observación del precio de VENTA de un lado: compra de s a p -> s a p; venta de s a p -> (1-s) a 1-p."""
    def __init__(self):
        D = pd.read_parquet(f'{DAT}/ops.parquet')
        b = D.b.values; lado = D.lado.values.astype(np.int64); self.s = np.where(b, lado, 1 - lado)
        p = np.where(b, D.p.values, 1 - D.p.values).astype(np.float64); m = D.m.values.astype(np.int64); t = D.t.values.astype(np.int64)
        self.base = t.min() - 1
        k = ((m * 2 + self.s) << 28) + (t - self.base); o = np.argsort(k, kind='stable')
        self.k, self.p, self.usd = k[o], p[o], (D.n.values * p)[o]

    def _k(self, m, s, t): return ((np.asarray(m, np.int64) * 2 + np.asarray(s, np.int64)) << 28) + np.clip(np.asarray(t, np.int64) - self.base, 0, (1 << 28) - 1)

    def antes(self, m, s, t, desde):
        """última operación comprable del lado s en [desde, t)  -> precio, instante (nan si no hay)"""
        i = np.searchsorted(self.k, self._k(m, s, t)) - 1; ok = (i >= 0) & (self.k[np.maximum(i, 0)] >= self._k(m, s, desde))
        i = np.maximum(i, 0); return np.where(ok, self.p[i], np.nan), np.where(ok, (self.k[i] & ((1 << 28) - 1)) + self.base, 0)

    def despues(self, m, s, t, hasta):
        """primera operación comprable del lado s en [t, hasta]"""
        i = np.searchsorted(self.k, self._k(m, s, t)); j = np.minimum(i, len(self.k) - 1); ok = (i < len(self.k)) & (self.k[j] <= self._k(m, s, hasta))
        return np.where(ok, self.p[j], np.nan), np.where(ok, (self.k[j] & ((1 << 28) - 1)) + self.base, 0)

    def serie(self, m, s):
        a, b = np.searchsorted(self.k, [((m * 2 + s) << 28), ((m * 2 + s + 1) << 28)]); return (self.k[a:b] & ((1 << 28) - 1)) + self.base, self.p[a:b]


def catalogo(cual):
    TT, ES, H = pickle.load(open(f'{DAT}/cat.pkl', 'rb'))
    return [e for e in (TT if cual == 'tt' else ES) if e['partido'] and (e['ini'] or 0) < CORTE and e['ini']]


def st(x, g=None):
    """ROI medio por apuesta (unidad fija) y z agrupado por partido g"""
    n = len(x)
    if n < 2: return n, float('nan'), 0.0
    mu = x.mean(); d = x - mu
    if g is not None: d = pd.Series(d).groupby(np.asarray(g)).sum().values
    se = math.sqrt((d ** 2).sum()) / n
    return n, mu, mu / se if se > 0 else 0.0


class Comite:
    """Acumula variantes: cada una es un DataFrame con t (inicio), g (partido), p (precio pagado), y (cobro 0/0.5/1). El CIEGO solo se abre al final."""
    def __init__(self, cortes, nombre, coste=coste, nmin=N_MIN):
        self.c, self.nom, self.R, self.coste, self.nmin = cortes, nombre, [], coste, nmin

    def add(self, fam, var, t, g, p, y):
        d = pd.DataFrame(dict(t=np.asarray(t), g=np.asarray(g), p=np.asarray(p, float), y=np.asarray(y, float)))
        d = d[np.isfinite(d.p) & (d.p > 0.03) & (d.p < 0.97) & np.isfinite(d.y)].sort_values('t', kind='stable').drop_duplicates('g')
        c = self.coste(d.p.values); d['r'] = d.y / c - 1 if self.coste is coste else c * d.y - 1
        f = np.where(d.t < self.c[0], 0, np.where(d.t < self.c[1], 1, 2)); self.R.append(dict(fam=fam, var=var, d=d, f=f, e=[st(d.r.values[f == i], d.g.values[f == i]) for i in (0, 1)]))

    def informe(self, ver=12):
        ok = lambda r: r['e'][0][0] >= self.nmin and r['e'][1][0] >= self.nmin // 2
        ev = [r for r in self.R if ok(r)]; pas = [r for r in ev if all(r['e'][i][1] > 0 and r['e'][i][2] > 1 for i in (0, 1))]
        print(f'\n=== {self.nom}: {len(self.R)} variantes, {len(ev)} evaluables; pasan ENTRENO+ELEGIR {len(pas)} (azar ≈ {len(ev) * 0.1587 ** 2:.1f} si el margen fuese 0)')
        F = collections.OrderedDict()
        for r in self.R: F.setdefault(r['fam'], []).append(r)
        for f, L in F.items():
            L = sorted(L, key=lambda r: -min(r['e'][0][2], r['e'][1][2]) if ok(r) else 9)
            print(f'  [{f}] {len(L)} var. · {sum(ok(r) for r in L)} evaluables')
            for r in L[:ver if ver < 4 else 3]: print('      ' + r['var'][:78].ljust(78), ' | '.join(f'{100 * e[1]:+6.1f}% n{e[0]:5d} z{e[2]:+5.2f}' for e in r['e']))
        k = max(len(pas), 1); from_n = lambda z: 0.5 * math.erfc(z / math.sqrt(2)); ap = []
        for r in pas:
            n, m, z = st(r['d'].r.values[r['f'] == 2], r['d'].g.values[r['f'] == 2]); a = m > 0 and z > 1.65 and n >= self.nmin; b = a and from_n(z) < 0.05 / k
            r['ciego'] = (n, m, z); ap += [r] if b else []
            print('  CIEGO', r['fam'], '·', r['var'], '·', ' | '.join(f'{100 * e[1]:+.1f}% n{e[0]} z{e[2]:+.2f}' for e in r['e'] + [(n, m, z)]), f'· p media {r["d"].p.mean():.2f}', 'APRUEBA' if b else 'pasa sin corrección' if a else 'NO')
        print(f'  → aprueban {len(ap)} (azar ≈ {len(ev) * 0.1587 ** 2 * 0.05:.2f} sin corrección)')
        return ev, pas, ap
