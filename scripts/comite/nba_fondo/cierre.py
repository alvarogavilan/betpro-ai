"""Bloque C: líneas de cierre NBA 2007-26 (tabla de nba_estructural/base_nba.py). Uso: python3 cierre.py <base.parquet> <g.parquet>"""
import sys
import numpy as np, pandas as pd
from comun import Bloque
D = pd.read_parquet(sys.argv[1]).sort_values('t').reset_index(drop=True)
D = D[D.tipo.isin([2, 3, 5])].reset_index(drop=True)
ESTE = {1, 2, 17, 30, 4, 5, 8, 11, 14, 15, 18, 19, 20, 28, 27}
D['hid'], D['aid'] = D.hid.astype(int), D.aid.astype(int)

# ---------- clasificación reconstruida (solo partidos anteriores al día)
def clasif(T):
    out = {}
    R = T[T.tipo == 2]; tot = pd.concat([R.hid, R.aid]).value_counts().to_dict(); W = dict.fromkeys(tot, 0); J = dict.fromkeys(tot, 0)
    corte = 10 if T.temp.iloc[0] >= 2020 else 8
    for f, g in R.groupby('fecha', sort=True):
        mx = {e: W[e] + tot[e] - J[e] for e in tot}; est = {}
        for conf in (True, False):
            E = sorted((e for e in tot if (e in ESTE) == conf), key=lambda e: -W[e])
            if len(E) <= corte: continue
            wc, wf = W[E[corte - 1]], None
            for e in E:
                rem = tot[e] - J[e]; otros = [o for o in E if o != e]
                est[e] = dict(rem=rem, elim=mx[e] < wc, dentro=sum(mx[o] >= W[e] for o in otros) < corte, gb=(wc - W[e]) if W[e] < wc else (W[E[corte]] - W[e]),
                              fijo=all(mx[o] < W[e] or mx[e] < W[o] for o in otros), rank=E.index(e) + 1, w=W[e])
        fondo = sorted(tot, key=lambda e: W[e])[:8]
        for i, h, a in zip(g.index, g.hid, g.aid):
            if h in est and a in est: out[i] = ({**est[h], 'fondo': h in fondo}, {**est[a], 'fondo': a in fondo})
        for h, a, ph, pa in zip(g.hid, g.aid, g.ph, g.pa):
            W[h if ph > pa else a] += 1; J[h] += 1; J[a] += 1
    return out
S = {}
for _, T in D.groupby('temp'):
    if T.temp.iloc[0] != 2019: S.update(clasif(T))
for lado in (0, 1):
    for k in ('rem', 'elim', 'dentro', 'gb', 'fijo', 'fondo'):
        D[('h_' if lado == 0 else 'a_') + k] = [S[i][lado][k] if i in S else np.nan for i in D.index]
B1 = lambda c: D[c].fillna(False).astype(bool).values
D['par'] = [f'{min(h, a)}-{max(h, a)}' for h, a in zip(D.hid, D.aid)]
# ---------- eliminatorias
po = (D.tipo == 3) & D.temp.ne(0)
D['njs'] = np.where(po, D.groupby(['temp', 'par', 'tipo']).cumcount() + 1, 0)
D['wl'] = np.where(D.ph > D.pa, D.hid, D.aid)
sh, sa, prevtot, prevmed = [np.zeros(len(D)) for _ in range(4)]
for _, g in D[po].groupby(['temp', 'par']):
    w = {}; pt = []
    for i in g.index:
        sh[i], sa[i] = w.get(D.hid[i], 0), w.get(D.aid[i], 0); prevtot[i] = pt[-1] if pt else np.nan; prevmed[i] = np.mean(pt) if pt else np.nan
        w[D.wl[i]] = w.get(D.wl[i], 0) + 1; pt.append(D.ph[i] + D.pa[i] if D.nper[i] <= 4 else np.nan)
D['sh'], D['sa'], D['prevmed'] = sh, sa, prevmed
# líneas anteriores de la serie
D['to1'] = D[po].groupby(['temp', 'par']).to_c.transform('first')
# ---------- resultados
pts = (D.ph + D.pa).values; mar = (D.ph - D.pa).values; lin, sp = D.to_c.values, D.sp_c.values
am = lambda q: np.where(np.isnan(q) | (np.abs(q) < 100), 100 / 110, np.where(q > 0, q / 100, 100 / np.maximum(np.abs(q), 1)))
qo, qu = am(D.q_o.values.astype(float)), am(D.q_u.values.astype(float))
def r(x, q): return np.where(np.isnan(x), np.nan, np.where(x > 0, q, np.where(x < 0, -1., 0.)))
MAS, MENOS = r(pts - lin, qo), r(lin - pts, qu); LOC, VIS = r(mar + sp, 10 / 11), r(-mar - sp, 10 / 11)
f = D.fecha.values; ok = ~np.isnan(lin); o = np.sort(f[ok]); c1, c2 = o[len(o) // 2], o[3 * len(o) // 4]
et = np.where(f < c1, 0, np.where(f < c2, 1, 2)); G = D.id.values
print('partidos', len(D), 'con línea', ok.sum(), 'cortes', str(c1)[:10], str(c2)[:10])
B = Bloque('C · líneas de cierre NBA 2007-26')
def tot(fam, nom, m):
    m = np.asarray(m, bool)
    for l, y in (('Más', MAS), ('Menos', MENOS)): B.var(fam, f'{nom} → {l}', np.where(m, y, np.nan), G, et)
def lado(fam, nom, mh, ma, contra=True):
    """apuesta a favor del foco (mh: el foco es el local; ma: visitante) y en contra"""
    mh, ma = np.asarray(mh, bool), np.asarray(ma, bool); x = mh ^ ma
    fav = np.where(x & mh, LOC, np.where(x & ma, VIS, np.nan)); B.var(fam, nom + ' → a favor', fav, G, et)
    if contra: B.var(fam, nom + ' → en contra', np.where(x & mh, VIS, np.where(x & ma, LOC, np.nan)), G, et)
he, ae, hf, af = B1('h_elim'), B1('a_elim'), B1('h_fijo'), B1('a_fijo'); hr, ar = D.h_rem.values, D.a_rem.values
hl = ~he & ~B1('h_dentro') & (D.h_gb.abs() <= 2).values & (hr <= 12); al = ~ae & ~B1('a_dentro') & (D.a_gb.abs() <= 2).values & (ar <= 12)
F = 'C1 Final de temporada: incentivos'
tot(F, 'los dos eliminados', he & ae); tot(F, 'uno eliminado', he ^ ae); tot(F, 'los dos con puesto cerrado o eliminados', (he | hf) & (ae | af) & (hr <= 10))
tot(F, 'los dos luchan por el corte', hl & al); tot(F, 'alguno lucha por el corte (≤12 por jugar)', hl | al)
lado(F, 'eliminado', he, ae); lado(F, 'lucha por el corte contra uno que no', hl, al); lado(F, 'lucha contra eliminado', hl & ae, al & he)
lado(F, 'puesto cerrado (≤10 por jugar)', hf & ~he & (hr <= 10), af & ~ae & (ar <= 10)); lado(F, 'eliminado y entre los 8 peores (tanking)', he & B1('h_fondo'), ae & B1('a_fondo'))
tot(F, 'último partido de la temporada regular', (hr == 1) & (ar == 1)); lado(F, 'eliminado en casa', he & ~ae, np.zeros(len(D), bool)); lado(F, 'eliminado fuera', np.zeros(len(D), bool), ae & ~he)
F = 'C2 Eliminatorias por nº de partido'; n = D.njs.values; p = po.values
for k in (1, 2, 5, 6, 7): tot(F, f'partido {k}', p & (n == k))
tot(F, 'partido 5-7', p & (n >= 5)); eh, ea = p & (D.sa == 3).values, p & (D.sh == 3).values
tot(F, 'hay equipo al borde de la eliminación', eh | ea); lado(F, 'al borde de la eliminación (solo él)', eh & ~ea, ea & ~eh); lado(F, 'partido 7: local', p & (n == 7), np.zeros(len(D), bool))
lado(F, 'pierde 0-2 y vuelve a casa', p & (D.sa == 2).values & (D.sh == 0).values & (n == 3), np.zeros(len(D), bool))
F = 'C3 Total frente a lo anotado en la serie'; d = lin - D.prevmed.values; dl = lin - D.to1.values
for u in (4, 8, 12): tot(F, f'línea ≥{u} por encima de la media de la serie', p & (d >= u)); tot(F, f'línea ≥{u} por debajo de la media de la serie', p & (d <= -u))
tot(F, 'línea ≥5 por debajo de la del partido 1', p & (n > 1) & (dl <= -5)); tot(F, 'línea ≥5 por encima de la del partido 1', p & (n > 1) & (dl >= 5))
F = 'C4 Mismo rival en pocos días (liga regular)'; reg = (D.tipo == 2).values
pf = D[D.tipo == 2].groupby(['temp', 'par']).fecha.shift(1).reindex(D.index); dd = (D.fecha - pf).dt.days.values
pw = D[D.tipo == 2].groupby(['temp', 'par']).wl.shift(1).reindex(D.index).values
for u in (3, 7): tot(F, f'≤{u} días', reg & (dd <= u)); lado(F, f'≤{u} días, el que perdió', reg & (dd <= u) & (pw == D.aid.values), reg & (dd <= u) & (pw == D.hid.values), False)
F = 'C5 Ciudades de ocio con noche libre'
CIU = {'Los Angeles', 'Miami', 'New York', 'Brooklyn', 'Las Vegas', 'New Orleans', 'Atlanta'}
for nom, cs in (('LA/Miami', {'Los Angeles', 'Miami'}), ('LA/Miami/NY', {'Los Angeles', 'Miami', 'New York', 'Brooklyn'}), ('todas', CIU)):
    m = D.ciu.isin(cs).values & (D.a_descanso >= 1).values & reg; z = np.zeros(len(D), bool)
    lado(F, f'visitante en {nom} con noche libre', z, m); lado(F, f'visitante en {nom} con noche libre y partido ≤16 h', z, m & (D.h_h_local <= 16).values)
    lado(F, f'visitante en {nom}, 2.ª parada seguida allí', z, m & (D.a_km <= 60).values, False)
F = 'C6 Fiestas'; mo, dy, wd = D.fecha.dt.month.values, D.fecha.dt.day.values, D.fecha.dt.weekday.values
fi = {'1 de enero': (mo == 1) & (dy == 1), '31 de diciembre': (mo == 12) & (dy == 31), 'Navidad': (mo == 12) & (dy == 25), '26 de diciembre': (mo == 12) & (dy == 26), '23 de diciembre': (mo == 12) & (dy == 23),
      'víspera de Acción de Gracias': (mo == 11) & (wd == 2) & (dy >= 21) & (dy <= 27), 'viernes tras Acción de Gracias': (mo == 11) & (wd == 4) & (dy >= 23) & (dy <= 29), 'MLK': (mo == 1) & (wd == 0) & (dy >= 15) & (dy <= 21)}
for k, m in fi.items(): tot(F, k, m & reg); lado(F, k + ': local', m & reg, np.zeros(len(D), bool))
F = 'C7 Antes del All-Star y cambio de hora'
par = np.zeros(len(D), bool); dst = np.zeros(len(D), bool)
for _, g in D[(D.tipo == 2) & D.fecha.dt.month.isin([2, 3])].groupby('temp'):
    fs = np.sort(g.fecha.unique()); fs = fs[pd.to_datetime(fs).month == 2]
    if len(fs) > 2:
        i = np.argmax(np.diff(fs)); ult = fs[i]; par |= (D.fecha <= ult).values & (D.fecha >= ult - np.timedelta64(1, 'D')).values & reg & (D.temp == g.temp.iloc[0]).values
for y in range(2007, 2027):
    m2 = [x for x in pd.date_range(f'{y}-03-08', f'{y}-03-14') if x.weekday() == 6][0]; dst |= D.fecha.isin([m2, m2 + pd.Timedelta(1, 'D')]).values
tot(F, 'los 2 últimos días antes del parón', par); lado(F, 'antes del parón: visitante', np.zeros(len(D), bool), par); fav = sp < 0
lado(F, 'antes del parón: favorito', par & fav, par & (sp > 0)); tot(F, 'domingo/lunes del cambio de hora', dst); lado(F, 'cambio de hora: local', dst, np.zeros(len(D), bool))
F = 'C8 Total según el hándicap (paliza / igualdad)'; a = np.abs(sp)
for u in (10, 13, 15): tot(F, f'hándicap ≥{u}', a >= u)
tot(F, 'hándicap ≤2', a <= 2)
for u in (228, 235): tot(F, f'hándicap ≥10 y total ≥{u}', (a >= 10) & (lin >= u))
tot(F, 'hándicap ≤3 y total en el 20 % bajo del mes', (a <= 3) & (lin <= D.groupby(D.fecha.dt.to_period('M')).to_c.transform(lambda s: s.quantile(.2)).values))
F = 'C9 Sede neutral e internacional'; neu = D.neutral.values & reg
tot(F, 'sede neutral', neu); lado(F, 'sede neutral: favorito', neu & fav, neu & (sp > 0))
B.resumen()

# ---------- Copa NBA (solo desde 2023): fases por temporada 2023-25 / 2025-26 / 2026-27, fijadas antes de mirar
g = pd.read_parquet(sys.argv[2]); no = g.drop_duplicates('id').set_index('id').notas; D['nota'] = D.id.astype(int).map(no).fillna(''); et = np.where(D.temp <= 2024, 0, np.where(D.temp == 2025, 1, 2)); et = np.where(D.temp >= 2023, et, 0)
cup = D.nota.str.contains('Cup|In-Season').values & (D.temp >= 2023).values; gr = cup & D.nota.str.contains('Group').values; ko = cup & ~gr; print('\nCopa NBA: grupos', gr.sum(), 'eliminatoria', ko.sum())
B = Bloque('C10 · Copa NBA', 20)
for n, m_ in (('grupos', gr), ('grupos, hándicap ≥8', gr & (np.abs(sp) >= 8)), ('grupos, nov-dic último partido del equipo', gr & (D.fecha.dt.month == 12).values)): tot('Copa', n, m_); lado('Copa', n + ': favorito', m_ & (sp < 0), m_ & (sp > 0)); lado('Copa', n + ': local', m_, np.zeros(len(D), bool), False)
tot('Copa', 'eliminatoria', ko); lado('Copa', 'eliminatoria: favorito', ko & (sp < 0), ko & (sp > 0))
sig = np.zeros(len(D), bool); f_ = D.fecha
for i in np.flatnonzero(gr):
    for e in (D.hid[i], D.aid[i]):
        j = np.flatnonzero(((D.hid == e) | (D.aid == e)).values & (f_ > f_[i]).values)[:1]; sig[j] = True
tot('Copa', 'partido siguiente a uno de grupos', sig)
B.resumen()
