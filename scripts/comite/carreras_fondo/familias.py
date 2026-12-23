"""Familias A, C, D, E, F, G. Uso: python3 -I familias.py <dir parquet> <salida.json> [--ciego]"""
import sys, numpy as np, pandas as pd
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from base import *
D, S = sys.argv[1:3]; CIE = '--ciego' in sys.argv; L = Libro()
BAN = [('<3', 1, 3), ('3-8', 3, 8), ('8-20', 8, 20), ('20+', 20, 1e9)]
NOM = {'Thoroughbreds': 'Caballos', 'Harness': 'Trotones', 'Greyhounds': 'Galgos'}
def ambos(fam, nom, X, m, rb, rl, lb=None, ll=None):
    L.mide(fam, nom + ' · back', X, m, rb, imp=back_imp(X.f, X.bsp, X.bvol, lb)); L.mide(fam, nom + ' · lay', X, m, rl, imp=lay_imp(X.f, X.bsp, X.bvol, ll))
def tab(X, col, t):
    q = X[X.ok & X[col].notna()]; g = q.groupby(['fase', col], observed=True).agg(n=('w', 'size'), g=('f', 'sum'), e=('p', 'sum'), b=('rb', 'mean'), l=('rl', 'mean'))
    g['AE'] = g.g / g.e; g['b'] *= 100; g['l'] *= 100; print(f'\n[{t}] {col}\n' + g[['n', 'AE', 'b', 'l']].round(3).unstack(0).to_string())
for tipo in NOM:
    X = cargar(D, tipo, CIE); t = NOM[tipo]; ok = X.ok.values
    X['rb'] = np.where(ok, back(X, X.bsp), np.nan); X['rl'] = np.where(ok, lay(X, X.bsp), np.nan); rb, rl = X.rb.values, X.rl.values
    # precio a la hora programada: solo libro razonable (suma back 1,00-1,06; lay ≥ 0,94)
    lib = ok & X.bkpct.between(.99, 1.06).values & X.lypct.between(.94, 1.01).values & (X.bk > 1).values & (X.ly >= X.bk).values
    pb = np.where(lib, back(X, X.bk), np.nan); pl = np.where(lib, lay(X, X.ly), np.nan)
    print(f'\n######## {t}: {X.mk.nunique()} carreras, válidas {X[X.ok].mk.nunique()}; libro válido {lib.mean():.2f}; apariciones por animal {len(X)/X.sel.nunique():.1f}')
    for f in FASES[:3 if CIE else 2]:
        q = X.fase.values == f; print(f'  {f}: BSP back {np.nanmean(rb[q])*100:+.1f}% lay {np.nanmean(rl[q])*100:+.2f}% | hora programada back {np.nanmean(pb[q])*100:+.1f}% lay {np.nanmean(pl[q])*100:+.2f}%')
    fav = X.rk.eq(1).values; f2 = X.rk.eq(2).values
    # A movimiento: hora programada frente a VWAP; y BSP frente a VWAP
    X['mov'] = np.log(X.mid_prog / X.vwap); X['movb'] = np.log(X.bsp / X.vwap)
    X['b_mov'] = pd.cut(X.mov, [-9, -.2, -.08, .08, .2, 9], labels=['acorta>20%', 'acorta 8-20%', 'quieto', 'alarga 8-20%', 'alarga>20%']); tab(X, 'b_mov', t)
    X['b_movb'] = pd.cut(X.movb, [-9, -.2, -.08, .08, .2, 9], labels=['acorta>20%', 'acorta 8-20%', 'quieto', 'alarga 8-20%', 'alarga>20%']); tab(X, 'b_movb', t)
    for b, lo, hi in BAN[:3]:
        ba = X.bsp.between(lo, hi).values
        ambos('A', f'{t} BSP {b}, acortó >8 % (programada vs VWAP), al BSP', X, ba & (X.mov < -.08).values, rb, rl)
        ambos('A', f'{t} BSP {b}, alargó >8 % (programada vs VWAP), al BSP', X, ba & (X.mov > .08).values, rb, rl)
        ambos('A', f'{t} BSP {b}, el BSP sale >8 % bajo el VWAP', X, ba & (X.movb < -.08).values, rb, rl, None, X.vwap * np.exp(-.08))
        ambos('A', f'{t} BSP {b}, el BSP sale >8 % sobre el VWAP', X, ba & (X.movb > .08).values, rb, rl, X.vwap * np.exp(.08))
    k = X.mk.values; tv = np.bincount(k, X.vol.fillna(0)); X['din'] = np.log((X.vol / X.vwap / 1).clip(lower=1e-6)); s = np.bincount(k, (X.vol.fillna(0) / X.vwap.fillna(1e9)))
    X['din'] = np.log((X.vol / tv[k]).clip(lower=1e-6) / X.p)  # cuota de volumen frente a probabilidad
    X['b_din'] = pd.cut(X.din, [-99, -.7, -.2, .2, .5, 99], labels=['muy poco', 'poco', 'normal', 'mucho', 'muchísimo']); tab(X, 'b_din', t)
    for b, lo, hi in BAN[:3]:
        ba = X.bsp.between(lo, hi).values
        ambos('A', f'{t} BSP {b}, dinero desproporcionado (>+0,2 log), al BSP', X, ba & (X.din > .2).values, rb, rl)
    # D campos y retirados
    for nm, m in [('≤5 corredores', X.n <= 5), ('6-7 corredores', X.n.between(6, 7)), ('≥13 corredores', X.n >= 13), ('≥3 huecos (retirados)', X.gaps >= 3), ('1-2 huecos', X.gaps.between(1, 2))]:
        if tipo == 'Greyhounds' and '13' in nm: continue
        ambos('D', f'{t} {nm}: favorito al BSP', X, m.values & fav, rb, rl); ambos('D', f'{t} {nm}: segundo favorito al BSP', X, m.values & f2, rb, rl)
        ambos('D', f'{t} {nm}: el resto (3.º en adelante, BSP<30)', X, m.values & (X.rk >= 3).values & (X.bsp < 30).values, rb, rl)
    # G jornada
    ho = X.prog / 3600; fs = X.fecha.dt.dayofweek
    for nm, m in [('última carrera', (X.rno == X.nr) & (X.nr >= 6)), ('dos últimas', (X.rno >= X.nr - 1) & (X.nr >= 6)), ('primera carrera', X.rno == 1), ('noche ≥19h', ho >= 19), ('sábado', fs == 5), ('lunes-jueves de día', (fs <= 3) & (ho < 17))]:
        m = m.values
        ambos('G', f'{t} {nm}: favorito', X, m & fav, rb, rl); ambos('G', f'{t} {nm}: BSP 8-20', X, m & X.bsp.between(8, 20).values, rb, rl)
        ambos('G', f'{t} {nm}: BSP ≥20', X, m & (X.bsp >= 20).values, rb, rl)
    # E historial del mismo animal
    g = X.groupby('sel', sort=False)
    for c in ['w', 'bsp', 'imin', 'fecha', 'dist', 'rk', 'pl', 'tab', 'n', 'pista', 'ivol']: X['a_' + c] = g[c].shift()
    X['nprev'] = g.cumcount(); X['dias'] = (X.fecha - X.a_fecha).dt.days
    aw = X.a_w.astype('float').fillna(0).values == 1; tiene = X.nprev.values > 0
    H = [('debutante (primera vez en los datos, desde 2022)', (X.nprev == 0) & (X.fecha >= '2022-01-01')), ('ganó la última', aw), ('ganó la última a BSP ≤3', aw & (X.a_bsp <= 3)), ('ganó la última a BSP ≥10', aw & (X.a_bsp >= 10)),
         ('favorito batido', tiene & ~aw & (X.a_rk == 1)), ('favorito batido y sin colocarse', tiene & ~aw & (X.a_rk == 1) & (X.a_pl.astype('float') == 0)),
         ('vuelve en ≤4 días' if tipo != 'Thoroughbreds' else 'vuelve en ≤7 días', X.dias.between(1, 4 if tipo != 'Thoroughbreds' else 7)), ('descansa 30-60 días', X.dias.between(30, 60)), ('vuelve tras ≥90 días', X.dias >= 90),
         ('sube distancia ≥15 %', X.dist / X.a_dist >= 1.15), ('baja distancia ≥13 %', X.dist / X.a_dist <= .87), ('cambia de pista', tiene & (X.a_pista != X.pista))]
    if tipo != 'Greyhounds':
        H += [('casi gana: ≤1,5 en directo y perdió', tiene & ~aw & (X.a_imin <= 1.5)), ('casi gana: ≤2,0 en directo y perdió', tiene & ~aw & (X.a_imin <= 2.0) & (X.a_bsp > 3)), ('no se acercó: mínimo en directo ≥ BSP', tiene & ~aw & (X.a_imin >= X.a_bsp))]
    else:
        # afinidad por zona de cajones: tasa ganada - esperada en carreras previas, cajones 1-3 (cuerda) y 6-8 (fuera)
        for z, lo, hi in [('cu', 1, 3), ('fu', 6, 8)]:
            i = X.tab.between(lo, hi) & X.ok; X['_d'] = np.where(i, X.f - X.p, 0.0); X['_n'] = i.astype(int)
            X['d_' + z] = X.groupby('sel')._d.cumsum() - X._d; X['n_' + z] = X.groupby('sel')._n.cumsum() - X._n
        dc = X.d_cu / (X.n_cu + 5); df = X.d_fu / (X.n_fu + 5); si = (X.n_cu >= 5) & (X.n_fu >= 5); af = dc - df
        cu, fu = X.tab.between(1, 3), X.tab.between(6, 8)
        H += [('galgo de cuerda en cajón 1-3', si & (af > .10) & cu), ('galgo de cuerda en cajón 6-8', si & (af > .10) & fu), ('galgo de fuera en cajón 6-8', si & (af < -.10) & fu), ('galgo de fuera en cajón 1-3', si & (af < -.10) & cu),
              ('viene de cajón 1-2 y sale del 7-8', X.a_tab.between(1, 2) & X.tab.between(7, 8)), ('viene de cajón 7-8 y sale del 1-2', X.a_tab.between(7, 8) & X.tab.between(1, 2))]
    print(f'\n[{t}] historial: A/E y ROI')
    for nm, m in H:
        m = np.asarray(m, bool); ambos('E', f'{t} {nm}, BSP<30', X, m & (X.bsp < 30).values, rb, rl); ambos('E', f'{t} {nm}, BSP<6', X, m & (X.bsp < 6).values, rb, rl)
        q = m & ok & (X.bsp < 30).values; print(f'  {nm:<45} n {q.sum():>7} A/E {X.f.values[q].sum()/X.p.values[q].sum():.3f}')
    # F directo: back BSP + lay a k×BSP en directo
    if tipo != 'Greyhounds':
        X['ade'] = np.where(tiene & X.imin.notna(), np.log(X.imin.clip(lower=1.01) / X.bsp), np.nan)
        X['ade1'] = g.ade.shift() if 'ade' in g.obj.columns else X.groupby('sel', sort=False).ade.shift()
        X['ade3'] = X.groupby('sel', sort=False).ade.transform(lambda s: s.shift().rolling(3, min_periods=2).mean())
        for kf in (.5, .7):
            tgt = X.bsp * kf; fill = (X.imin < tgt * .995).values
            # stake 1 al BSP y lay de stake 1/kf al precio kf*BSP: si casa, gana (1/kf - 1) pase lo que pase
            r = np.where(fill, (1 / kf - 1) * (1 - COM), -1.0); r = np.where(~fill & X.w.values, back(X, X.bsp), r); r = np.where(ok & (tgt > 1.3).values & X.imin.notna().values, r, np.nan)
            for b, lo, hi in BAN[:3]:
                ba = X.bsp.between(lo, hi).values
                L.mide('F', f'{t} back BSP y lay en directo a {kf}×BSP, BSP {b}, todos', X, ba, r)
                L.mide('F', f'{t} ídem {kf} BSP {b}, delantero (bajó mucho en directo las 3 anteriores)', X, ba & (X.ade3 < -.7).values, r)
                L.mide('F', f'{t} ídem {kf} BSP {b}, distancia corta', X, ba & (X.dist <= (1200 if tipo == 'Thoroughbreds' else 1800)).values, r)
                L.mide('F', f'{t} ídem {kf} BSP {b}, rematador (no bajó en las 3 anteriores)', X, ba & (X.ade3 > -.15).values, r)
        # órdenes en reposo: back en directo a m×BSP; casa solo si se cruzó ESTRICTAMENTE por encima
        for mf in (1.5, 2, 3, 5):
            tgt = X.bsp * mf; fill = (X.imax > tgt * 1.005).values & ok & (X.imax.notna()).values & (tgt < 500).values
            r = np.where(fill, back(X, tgt), np.nan)
            # lay al BSP (riesgo 1) y back en reposo a m×BSP: si casa, gana fijo (1-1/m) por unidad de apuesta contraria
            q = (1 - 1 / mf) * (1 - COM) / (X.bsp.values - 1); r2 = np.where(ok & X.imax.notna().values & (tgt < 500).values, np.where(fill, q, np.where(X.w, -1.0, (1 - COM) / (X.bsp.values - 1))), np.nan)
            for b, lo, hi in BAN[:3]:
                ba = X.bsp.between(lo, hi).values
                for nm, mm in [('todos', True), ('rematador', (X.ade3 > -.25).values), ('delantero', (X.ade3 < -.7).values)]:
                    L.mide('F', f'{t} back en reposo a {mf}×BSP, BSP {b}, {nm}', X, ba & mm, r); L.mide('F', f'{t} lay BSP + back en reposo a {mf}×BSP, BSP {b}, {nm}', X, ba & mm, r2)
    # I BSP con precio límite frente al libro de la hora programada (orden real «al cierre con límite»)
    rat = (X.bsp * X.pprog).values
    X['b_rat'] = pd.cut(rat, [0, .7, .85, .95, 1.05, 1.15, 1.3, 1.6, 99]); tab(X, 'b_rat', t)
    for b, lo, hi in BAN:
        ba = (1 / X.pprog).between(lo, hi).values
        for th in (.05, .10, .20, .35):
            L.mide('I', f'{t} ganador: back al BSP con mínimo +{th:.0%} sobre la hora programada, cuota {b}', X, ba & (rat >= 1 + th), rb, imp=back_imp(X.f, X.bsp, X.bvol, (1 + th) / X.pprog))
            L.mide('I', f'{t} ganador: lay al BSP con máximo −{th:.0%} bajo la hora programada, cuota {b}', X, ba & (rat <= 1 / (1 + th)), rl, imp=lay_imp(X.f, X.bsp, X.bvol, 1 / (1 + th) / X.pprog))
    # C colocado frente a ganador (Henery/Harville con exponente)
    np_ = np.bincount(X.mk, X.pl)[X.mk]; X['K'] = np.where(X.n >= 8, 3, 2)
    v = X.ok & X.n.between(5, 24) & (np_ >= 2) & (np_ <= 4) & (X.pbsp > 1); full = X.groupby('mk').ok.transform('all')
    print(f'\n[{t}] colocados por carrera', pd.Series(np_[(X.rk == 1).values]).value_counts().head(5).to_dict())
    Y = X[v & full & (np_ == np.bincount(X.mk, X.pl)[X.mk])].copy(); Y['K'] = np.bincount(X.mk, X.pl)[Y.mk].astype(int)
    # plazas conocidas ANTES (suma de 1/VWAP de colocado); usar las observadas inflaba la regla con los empates en meta
    Y['Kobs'] = Y.K; sv = (1 / Y.pvwap).groupby(Y.mk).transform('sum').round(); Y = Y[sv.isin([2, 3]) & Y.pvwap.notna().groupby(Y.mk).transform('all')].copy(); Y['K'] = sv[Y.index].astype(int)
    # solo carreras con el nº habitual de plazas (2 si 5-7 al declararse, 3 si 8+; con retirados quedan 3 plazas con 7: se conoce antes de la salida)
    P = np.zeros((Y.mk.max() + 1, 25)); ix = Y.groupby('mk').cumcount().values; P[Y.mk.values, ix] = Y.p.values
    def colocado(P, lam, tau, K):
        a = P ** lam; a /= np.maximum(a.sum(1, keepdims=True), 1e-12); c = P ** tau; c /= np.maximum(c.sum(1, keepdims=True), 1e-12); n = P.shape[1]; out = P.copy()
        for i in range(n):  # i gana, j segundo
            pi = P[:, i:i + 1]; d = 1 - a[:, i:i + 1]; pj = pi * a / np.maximum(d, 1e-9); pj[:, i] = 0; pj[P <= 0] = 0; out += pj
            if K == 3:
                for j in range(n):
                    if j == i: continue
                    den = 1 - c[:, i] - c[:, j]; pk = pj[:, j:j + 1] * c / np.maximum(den[:, None], 1e-9); pk[:, i] = 0; pk[:, j] = 0; pk[P <= 0] = 0; out += pk
        return out
    mejor = None; sub = np.unique(Y.mk[Y.fase == 'ENTRENO']); rs = np.random.default_rng(1).choice(sub, min(8000, len(sub)), replace=False)
    ysub = Y[Y.mk.isin(rs)]; idx = pd.Series(np.arange(len(rs)), index=np.sort(rs)); ps = P[np.sort(rs)]; kk = ysub.mk.map(idx).values; iy = ix[Y.mk.isin(rs).values]
    for lam in (.7, .8, .9, 1.0):
        for tau in (.55, .7, .85, 1.0):
            q2, q3 = colocado(ps, lam, tau, 2), colocado(ps, lam, tau, 3); pp = np.where(ysub.K == 2, q2[kk, iy], q3[kk, iy]).clip(1e-4, .9999)
            ll = -(np.where(ysub.pl, np.log(pp), np.log(1 - pp))).mean()
            if mejor is None or ll < mejor[0]: mejor = (ll, lam, tau)
    lb = 1 / ysub.pbsp.clip(lower=1.001); print('  Henery: verosimilitud', round(mejor[0], 5), 'λ', mejor[1], 'τ', mejor[2], '| la del propio BSP de colocado', round(-(np.where(ysub.pl, np.log(lb), np.log(1 - lb))).mean(), 5))
    pp = np.empty(len(Y)); mks = np.unique(Y.mk)
    for i in range(0, len(mks), 20000):
        q = mks[i:i + 20000]; pq = P[q]; a = Y.mk.isin(q).values; kk = np.searchsorted(q, Y.mk.values[a]); q2, q3 = colocado(pq, *mejor[1:], 2), colocado(pq, *mejor[1:], 3)
        pp[a] = np.where(Y.K.values[a] == 2, q2[kk, ix[a]], q3[kk, ix[a]])
    Y['pp'] = pp; Y['fpl'] = np.where(Y.pl, np.minimum(1, Y.K / Y.Kobs), 0.0); o = Y.pbsp.values
    fp = Y.fpl.values; Yb = fp * (o - 1) * (1 - COM) - (1 - fp); Yl = np.where(fp > 0, -(fp * (o - 1) - (1 - fp)) / (o - 1), (1 - COM) / (o - 1)); ev = Y.pp.values * o - 1; bl = (o < 15) & (Y.PLACE_BSP_VOLUME.values > 20)
    L.mide('C', f'{t} colocado: back a todos (<15)', Y, bl, Yb); L.mide('C', f'{t} colocado: lay a todos (<15)', Y, bl, Yl)
    for th in (.05, .10, .20, .35): L.mide('C', f'{t} colocado: back si ganador dice ventaja >{th:.0%}', Y, bl & (ev > th), Yb, imp=back_imp(Y.fpl, o, Y.PLACE_BSP_VOLUME, (1 + th) / Y.pp))
    for th in (.05, .10, .20, .35): L.mide('C', f'{t} colocado: lay si ganador dice sobreprecio >{th:.0%}', Y, bl & (ev < -th), Yl, imp=lay_imp(Y.fpl, o, Y.PLACE_BSP_VOLUME, (1 - th) / Y.pp))
    # al revés: back/lay al ganador cuando el colocado lo ve mejor/peor
    Yw, Yv = back(Y, Y.bsp), lay(Y, Y.bsp)
    for th in (.10, .20): L.mide('C', f'{t} ganador: back si el colocado va corto >{th:.0%} (BSP<20)', Y, bl & (ev < -th) & (Y.bsp < 20).values, Yw); L.mide('C', f'{t} ganador: lay si el colocado va largo >{th:.0%} (BSP<20)', Y, bl & (ev > th) & (Y.bsp < 20).values, Yv)
    P2 = np.zeros_like(P); P2[Y.mk.values, ix] = Y.pprog.fillna(0).values; pp2 = np.full(len(Y), np.nan)
    for i in range(0, len(mks), 20000):
        q = mks[i:i + 20000]; pq = P2[q]; a = Y.mk.isin(q).values; kk = np.searchsorted(q, Y.mk.values[a]); q2, q3 = colocado(pq, *mejor[1:], 2), colocado(pq, *mejor[1:], 3)
        pp2[a] = np.where(Y.K.values[a] == 2, q2[kk, ix[a]], q3[kk, ix[a]])
    Y['ev2'] = np.where(Y.pprog.notna(), pp2 * o - 1, np.nan); lim = (o < 15)
    for b, lo, hi in [('todas', 1, 15), ('<2', 1, 2), ('2-4', 2, 4), ('4-15', 4, 15)]:
        ba = lim & (1 / np.where(pp2 > 0, pp2, np.nan) >= lo) & (1 / np.where(pp2 > 0, pp2, np.nan) < hi)
        for th in (.05, .10, .20, .35):
            L.mide('I', f'{t} COLOCADO: back al BSP con mínimo +{th:.0%} sobre lo justo (libro de ganador), {b}', Y, ba & (Y.ev2 > th).values, Yb, imp=back_imp(Y.fpl, o, Y.PLACE_BSP_VOLUME, (1 + th) / pp2))
            L.mide('I', f'{t} COLOCADO: lay al BSP con máximo −{th:.0%}, {b}', Y, ba & (Y.ev2 < 1 / (1 + th) - 1).values, Yl, imp=lay_imp(Y.fpl, o, Y.PLACE_BSP_VOLUME, 1 / (1 + th) / pp2))
    if '--guarda' in sys.argv: Y.assign(yb=Yb, yl=Yl, pp2=pp2).drop(columns=[c for c in Y if c.startswith('b_')]).to_parquet(f'{D}/colocado_{tipo}.parquet')
    del X, Y, P
L.imprime(); L.guarda(S)
