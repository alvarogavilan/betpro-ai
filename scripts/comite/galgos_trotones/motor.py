"""Memoria por categoría y sesgo del mismo día en galgos y trotones (ver PROTOCOLO.md).
Uso: python3 -I motor.py <dir parquet galgos> <dir parquet trotones> <dir tiempo> <Greyhounds|Harness> <salida.json> [--ronda=1|2|12] [--ciego]
Sin --ciego los datos desde 10-03-2025 no se cargan."""
import sys, json, glob, gzip, numpy as np, pandas as pd
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'carreras_fondo'))
import base
from base import cargar, est, estw, back_imp, lay_imp, FASES
def com(X): return np.where(X.est.isin(['NSW', 'ACT']), .10, .08)
def rb(f, o, c): return f * (o - 1) * (1 - c) - (1 - f)
def rl(f, o, c):
    r = -f * (o - 1) + (1 - f); return np.where(r > 0, r * (1 - c), r) / (o - 1)
def tiempo(X, DT):
    W = {}
    for f in sorted(glob.glob(f'{DT}/t*.json.gz')): W.update(json.load(gzip.open(f, 'rt')))
    R = X[['est', 'pista', 'fecha', 'prog']].copy(); R['h'] = (R.prog / 3600).fillna(12).astype(int).clip(0, 23)
    u = R[['est', 'pista', 'fecha', 'h']].drop_duplicates(); out = []
    for e, p, d, h in u.itertuples(index=False):
        v = W.get(('NZ' if e in ('NZ', 'NZL') else 'AU') + f'|{e}|{p}')
        a = v['dias'].get(d.strftime('%Y-%m-%d')) if v and v['geo'] else None; b = v['dias'].get((d - pd.Timedelta(days=1)).strftime('%Y-%m-%d')) if a else None
        if not a or not b: out.append((np.nan,) * 4); continue
        ll = [x or 0 for x in b[0][h:] + a[0][:h]]; out.append((sum(ll), a[1][h] if a[1][h] is not None else np.nan, a[2][h] if a[2][h] is not None else np.nan, a[3][h] if a[3][h] is not None else np.nan))
    u[['ll', 'vi', 'di', 'te']] = out; r = R.merge(u, on=['est', 'pista', 'fecha', 'h'], how='left'); return r.ll.values, r.vi.values, r.di.values, r.te.values
def prepara(tipo, DG, DH, DT, ciego):
    X = cargar(DG if tipo == 'Greyhounds' else DH, tipo, ciego); k = X.mk.values; X['pl'] = X.pl.fillna(False).astype(bool); X['w'] = X.w.fillna(False).astype(bool)
    X['ll'], X['vi'], X['di'], X['te'] = tiempo(X, DT); X['c'] = com(X); X['fase2'] = np.where(X.fecha < '2021-01-01', 'MEM', X.fase)
    X['e'] = np.where(X.ok, X.f - X.p, 0.0); X['pp'] = np.where(X.ok, X.p, 0.0)
    # colocado: plazas = suma redondeada de 1/VWAP colocado (se conoce antes de la salida)
    q = 1 / X.pvwap.where(X.pvwap > 1); sv = np.bincount(k, np.nan_to_num(q))[k]; K = np.round(sv); tod = np.bincount(k, q.isna())[k] == 0
    qb = 1 / X.pbsp.where(X.pbsp > 1); sb = np.bincount(k, np.nan_to_num(qb))[k]; todb = np.bincount(k, qb.isna())[k] == 0
    Ko = np.bincount(k, X.pl)[k]; X['okp'] = X.ok & tod & todb & np.isin(K, [2, 3]) & (np.abs(sb / np.maximum(K, 1) - 1) < .2) & (Ko >= 2) & (Ko <= 4)
    X['fp'] = np.where(X.pl, np.minimum(1, K / np.maximum(Ko, 1)), 0.0); X['ppl'] = np.where(X.okp, np.minimum(qb * K / np.maximum(sb, 1e-9), .99), 0.0); X['epl'] = np.where(X.okp, X.fp - X.ppl, 0.0)
    X['dia'] = (X.fecha - pd.Timestamp('2020-01-01')).dt.days; X['d10'] = X.dist.round(-1).fillna(0).astype(int)
    g = X.groupby('sel', sort=False)
    for c in ['pista', 'dist', 'fecha', 'WIN_MARKET_NAME']: X['a_' + c] = g[c].shift()
    X['np'] = g.cumcount(); X['npis'] = X.groupby(['sel', 'pista'], sort=False).cumcount(); X['dias'] = (X.fecha - X.a_fecha).dt.days
    X['nuevo'] = (X.npis == 0) & (X.np >= 5) & (X.fecha >= '2021-01-01'); X['mojado'] = np.where(np.isnan(X.ll), 'x', np.where(X.ll >= 2, 'm', 's'))
    X['cuad'] = np.where(np.isnan(X.vi), -1, np.where(X.vi < 15, 4, ((X.di + 45) % 360 // 90))).astype(int)
    X['ban'] = pd.cut(X.bsp, [1, 2, 3, 5, 8, 15, 30, 1e9], labels=False); X['rk3'] = X.rk.clip(upper=4)
    return X
def cats(X, tipo):
    """nombre -> (lista de claves, máscara)"""
    T = np.ones(len(X), bool); C = {}
    rel = X.groupby('mk').tab
    if tipo == 'Greyhounds':
        b18 = X.tab.between(1, 8).values
        a1, a_1 = rel.shift(-1), rel.shift(1); X['hd'] = ((a1 != X.tab + 1) & (X.tab < 8)).astype(int); X['hi'] = ((a_1 != X.tab - 1) & (X.tab > 1)).astype(int)
        pd1, pi1 = X.groupby('mk').p.shift(-1), X.groupby('mk').p.shift(1)
        niv = lambda q, h: np.where(h == 1, 9, np.where(np.isnan(q), 8, np.where(q > .25, 2, np.where(q < .08, 0, 1))))
        X['vd'] = niv(pd1.values, X.hd.values); X['vi2'] = niv(pi1.values, X.hi.values)
        cd = np.where(X.dist / X.a_dist >= 1.12, 'sube', np.where(X.dist / X.a_dist <= .89, 'baja', 'igual')); X['cd'] = cd
        X['desc'] = pd.cut(X.dias, [-1, 3, 10, 30, 60, 120, 9999], labels=False).fillna(-1)
        C = {'g1 cajón×pista×dist': (['tab', 'pista', 'd10'], b18), 'g2 cajón×pista×dist×mojado': (['tab', 'pista', 'd10', 'mojado'], b18 & (X.mojado != 'x').values),
             'g3 cajón×pista×dist×viento': (['tab', 'pista', 'd10', 'cuad'], b18 & (X.cuad >= 0).values), 'g4 cajón×pista×vecino vacío': (['tab', 'pista', 'hi', 'hd'], b18 & ((X.hi + X.hd) > 0).values),
             'g5 cajón×fuerza vecinos': (['tab', 'vi2', 'vd'], b18), 'g6 cajón×pista×rango': (['tab', 'pista', 'rk3'], b18), 'g7 reserva×pista': (['tab', 'pista'], X.tab.between(9, 10).values),
             'g8 nuevo en pista×cajón': (['tab', 'pista'], b18 & X.nuevo.values), 'g9 pista×banda': (['pista', 'ban'], T), 'g10 cajón×pista×corredores': (['tab', 'pista', 'n'], b18),
             'g11 pista×cambio dist': (['pista', 'cd'], (X.np > 0).values), 'g12 pista×descanso': (['pista', 'desc'], (X.np > 0).values)}
    else:
        X['sal'] = X.WIN_MARKET_NAME.str.split().str[-1].str.upper(); ms = X.sal.isin(['M', 'S']).values; X['paso'] = X.WIN_MARKET_NAME.str.split().str[-2].fillna('')
        a_sal = X.a_WIN_MARKET_NAME.str.split().str[-1].str.upper().fillna(''); a_pa = X.a_WIN_MARKET_NAME.str.split().str[-2].fillna(''); X['camb'] = a_sal + X.sal + a_pa + X.paso
        X['dz'] = pd.cut(X.dist, [0, 1800, 2100, 2400, 2800, 9999], labels=False); X['tb'] = X.tab.clip(upper=13); den = X.groupby('mk').cumcount(); X['ret'] = (X.tab - 1 - den).clip(0, 3); X['fila'] = (X.tab >= 8).astype(int)
        X['desc'] = pd.cut(X.dias, [-1, 4, 10, 30, 60, 120, 9999], labels=False).fillna(-1)
        C = {'t1 número×pista×salida×dist': (['tb', 'pista', 'sal', 'd10'], ms), 't2 ídem×mojado': (['tb', 'pista', 'sal', 'dz', 'mojado'], ms & (X.mojado != 'x').values), 't3 número×pista×viento': (['tb', 'pista', 'cuad'], (X.cuad >= 0).values),
             't4 número×retirados dentro×pista': (['tb', 'pista', 'ret'], (X.ret > 0).values), 't5 fila×salida×pista×rango': (['fila', 'sal', 'pista', 'rk3'], ms), 't6 pista×banda': (['pista', 'ban'], T),
             't7 nuevo en pista×número': (['tb', 'pista'], X.nuevo.values), 't8 pista×descanso': (['pista', 'desc'], (X.np > 0).values), 't9 parada: número×dist': (['tb', 'dz', 'est'], (X.sal == 'S').values), 't10 cambio de salida/paso': (['camb', 'est'], (X.np > 0).values & ms)}
    return C
def memoria(X, cl, m, e, p, ven=None):
    """Σe y Σp de la categoría en días estrictamente anteriores (y ≥ d-ven si hay ventana)."""
    i = np.flatnonzero(m); c = X.iloc[i].groupby(cl, sort=False, observed=True, dropna=False).ngroup().values; d = X.dia.values[i]; o = np.lexsort((d, c)); co, do = c[o], d[o]; E, P = np.r_[0, np.cumsum(e[i][o])], np.r_[0, np.cumsum(p[i][o])]
    key = co.astype('int64') * 100000 + do; lo = np.searchsorted(key, co.astype('int64') * 100000 + ((do - ven).clip(0) if ven else 0)); hi = np.searchsorted(key, key)
    se, sp, gr = (np.full(len(X), np.nan) for _ in range(3)); se[i[o]] = E[hi] - E[lo]; sp[i[o]] = P[hi] - P[lo]; gr[i] = c; return se, sp, gr
class Reg:
    def __init__(s, X, ciego): s.X, s.v, s.ci = X, [], ciego; s.jor = pd.factorize(X.jor)[0]
    def pon(s, nom, m, lado, merc='gan', jor=False, det=None):
        X = s.X; o, f, vol, ok = (X.bsp, X.f, X.bvol, X.ok) if merc == 'gan' else (X.pbsp, X.fp, X.PLACE_BSP_VOLUME, X.okp)
        m = np.asarray(m, bool) & ok.values & (o.values < 30) & (o.values > 1.01) & (X.fase2.values != 'MEM')
        o, f, c = o.values.astype(float), f.values, X.c.values; fn = rb if lado == 'back' else rl; r = {}; k = s.jor if jor else X.mk.values
        for F in FASES[:3 if s.ci else 2]:
            q = m & (X.fase.values == F)
            if q.sum() < 20: r[F] = dict(n=int(q.sum()), roi=np.nan, z=np.nan); continue
            r[F] = est(fn(f[q], o[q], c[q]), k[q]); r[F]['roi5'] = float(fn(f[q], o[q], .05).mean() * 100); r[F]['roi0'] = float(fn(f[q], o[q], 0.).mean() * 100)
        pa = all(r[F]['n'] >= 300 and r[F]['roi'] > 0 and r[F]['z'] > 1 for F in FASES[:2]); s.v.append(dict(nombre=f'{nom} · {merc} · {lado}', pasa=pa, **r)); return m
def cats2(X, tipo):
    T = np.ones(len(X), bool); np_ = X.np.values; X['pref'] = X.SELECTION_NAME.str.upper().str.replace(r'^\d+\.\s*', '', regex=True).str.split().str[0].fillna('')
    X['zona'] = np.where(X.tab <= (2 if tipo == 'Greyhounds' else 3), 0, np.where(X.tab <= (6 if tipo == 'Greyhounds' else 7), 1, 2)); X['dow'] = X.fecha.dt.dayofweek; X['esf'] = (X.rk == 1).astype(int); X['rn2'] = X.rno.clip(upper=12)
    X['tb4'] = pd.cut(X.te, [-99, 10, 20, 30, 99], labels=False); X['dz2'] = pd.cut(X.dist, [0, 350, 430, 500, 580, 9999] if tipo == 'Greyhounds' else [0, 1800, 2100, 2400, 9999], labels=False); a = (1, 3); b = (20, 60)
    return {'a1 animal': (['sel'], np_ > 0, a), 'a2 animal×pista×dist': (['sel', 'pista', 'd10'], np_ > 0, a), 'a3 animal×mojado': (['sel', 'mojado'], (np_ > 0) & (X.mojado != 'x').values, a), 'a4 animal×zona': (['sel', 'zona'], np_ > 0, a),
            'c1 criadero': (['pref'], T, b), 'c2 criadero×pista': (['pref', 'pista'], T, b), 'c3 criadero, ≤5 carreras': (['pref'], (np_ <= 5) & (X.fecha >= '2020-07-01').values, b), 'p1 pista×clase×banda': (['pista', 'clase', 'ban'], T, b),
            'p2 pista×día×banda': (['pista', 'dow', 'ban'], T, b), 'p3 pista×nº carrera×fav': (['pista', 'rn2', 'esf'], T, b), 'p4 temperatura×dist×banda×estado': (['tb4', 'dz2', 'ban', 'est'], X.te.notna().values, b),
            'p5 debutante×pista×banda': (['pista', 'ban'], (np_ == 0) & (X.fecha >= '2020-07-01').values, b)}
def rejilla(X, C, R):
    for nom, v in C.items():
        cl, mk = v[:2]
        for merc, e, p in [('gan', X.e.values, X.pp.values), ('col', X.epl.values, X.ppl.values)]:
            for ven in (None, 120):
                se, sp, _ = memoria(X, cl, np.asarray(mk), e, p, ven)
                for K in (v[2] if len(v) > 2 else (20, 60)):
                    with np.errstate(invalid='ignore'):
                        mm = se / (sp + K)
                        for u in (.10, .20):
                            nm = f"{nom} K{K} {'todo' if not ven else '120d'}"; R.pon(f'{nm} ≥+{u}', mm >= u, 'back', merc); R.pon(f'{nm} ≤−{u}', mm <= -u, 'lay', merc)
def dia_y_causas(X, tipo, R):
    # mismo día
    gr = {'cajones 1-2': X.tab <= 2, 'cajones 7-8': X.tab.between(7, 8), 'favorito': X.rk == 1} if tipo == 'Greyhounds' else {'números 1-3': X.tab <= 3, 'segunda fila': X.tab >= 8, 'favorito': X.rk == 1}
    orden = X.groupby('jor').mk.transform(lambda s: pd.factorize(s)[0]).values; j = R.jor; nj = j.max() + 1; no = orden.max() + 1
    for nm, g in gr.items():
        g = g.values
        for merc, e, p in [('gan', X.e.values, X.pp.values), ('col', X.epl.values, X.ppl.values)]:
            E, P = np.zeros((nj, no + 2)), np.zeros((nj, no + 2)); np.add.at(E, (j[g], orden[g] + 2), e[g]); np.add.at(P, (j[g], orden[g] + 2), p[g])
            E, P = E.cumsum(1), P.cumsum(1); s = E[j, orden] / (P[j, orden] + 2)  # suma de carreras ≤ orden-2
            for u in (.3, .6):
                b = g & (orden >= 5); R.pon(f'S hoy {nm} s≥{u}', b & (s >= u), 'back', merc, True); R.pon(f'S hoy {nm} s≤−{u}', b & (s <= -u), 'lay', merc, True)
                R.pon(f'S hoy {nm} s≥{u} contra (vuelve a la media)', b & (s >= u), 'lay', merc, True); R.pon(f'S hoy {nm} s≤−{u} a favor (vuelve a la media)', b & (s <= -u), 'back', merc, True)
    # causas sueltas
    ret = (X.real - X.prog) / 60; ret = ret.where(ret.between(-5, 120)); fav = X.rk.eq(1).values; b330 = X.bsp.between(8, 30).values; b38 = X.bsp.between(3, 8).values
    for u in (3, 6):
        for nm, g in [('favorito', fav), ('BSP 3-8', b38), ('BSP 8-30', b330)]:
            for l in ('back', 'lay'): R.pon(f'U retraso≥{u} min {nm}', (ret >= u).values & g, l)
    F = X[['pista', 'dia']].drop_duplicates().sort_values(['pista', 'dia']); F['ini'] = F.groupby('pista').dia.transform('min'); F['pau'] = F.groupby('pista').dia.diff()
    F['nr'] = F.groupby('pista').cumcount(); F['u'] = F.nr.where(F.pau >= 30); F['u'] = F.groupby('pista').u.ffill(); F['des'] = F.nr - F.u
    M = X[['pista', 'dia']].merge(F, on=['pista', 'dia'], how='left'); nueva = ((M.ini > 60) & (M.dia - M.ini < 60)).values; reab = (M.des < 3).values
    for nm0, z in [('pista nueva (60 días)', nueva), ('pista reabierta (3 jornadas)', reab)]:
        for nm, g in list(gr.items())[:2] + [('favorito', fav), ('BSP 8-30', b330)]:
            for l in ('back', 'lay'): R.pon(f'U {nm0} {nm}', z & np.asarray(g), l)
    tv = np.bincount(X.mk, X.bvol.fillna(0))[X.mk]; y = X.fecha.dt.year.values; bajo = np.zeros(len(X), bool)
    u33 = {a: np.quantile(tv[(y == a)], .33) for a in np.unique(y)}; bajo = tv <= np.array([u33.get(a - 1, np.nan) for a in y])  # tercil del año anterior
    for nm, g in [('favorito', fav), ('BSP 3-8', b38), ('BSP 8-30', b330)]:
        for l in ('back', 'lay'): R.pon(f'U poco dinero {nm}', bajo & g, l)
def imprime(V, solo=None):
    for v in V:
        if solo and not solo(v): continue
        print(f"{v['nombre']:<72}" + ''.join(f"| {F[:3]} n{v[F]['n']:>7} {v[F]['roi']:+6.2f}% z{v[F]['z']:+5.2f} (5%: {v[F].get('roi5', np.nan):+5.2f}; sin com {v[F].get('roi0', np.nan):+5.2f}) " for F in FASES if F in v) + ('| PASA' if v['pasa'] else ''))
def variantes(X, tipo, R, ronda):
    if '1' in ronda: rejilla(X, cats(X, tipo), R); dia_y_causas(X, tipo, R)
    if '2' in ronda: rejilla(X, cats2(X, tipo), R)
if __name__ == '__main__':
    DG, DH, DT, tipo, SAL = sys.argv[1:6]; ci = '--ciego' in sys.argv
    RO = next((a.split('=')[1] for a in sys.argv if a.startswith('--ronda=')), '12'); X = prepara(tipo, DG, DH, DT, ci); print(tipo, len(X), 'colocado válido', round(X.okp.mean(), 2), 'con tiempo', round(1 - np.isnan(X.ll).mean(), 2), flush=True)
    R = Reg(X, ci); variantes(X, tipo, R, RO); json.dump(R.v, open(SAL, 'w'), ensure_ascii=False)
    print('variantes', len(R.v), 'pasan', sum(v['pasa'] for v in R.v)); a = sorted(R.v, key=lambda v: -np.nan_to_num(min(v['ENTRENO']['z'], v['ELEGIR']['z']), nan=-99))
    imprime(a[:45])
