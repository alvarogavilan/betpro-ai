"""2) Búsqueda masiva con control del azar de TODO el proceso (ver PROTOCOLO.md).
Uso: buscar.py <dir_datos> <dir_res> [repeticiones=200] [muestra_meses=]"""
import sys, os, glob, math, time, itertools, json, numpy as np, polars as pl
from numba import njit, prange
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
D, RES = sys.argv[1], sys.argv[2]; NP = int(sys.argv[3]) if len(sys.argv) > 3 else 200; MUE = sys.argv[4] if len(sys.argv) > 4 else ''
MINE = np.array([100, 50, 50]); T0 = time.time()
log = lambda *a: print(f'[{time.time()-T0:6.0f}s]', *a, flush=True)

M = mercados(D)
fs = [f for f in sorted(glob.glob(f'{D}/foto_*.parquet')) if not MUE or any(m in f for m in MUE.split('+'))]
partes = []
for f in fs:
    F = pl.read_parquet(f)
    B = largas(F, M).filter((pl.col('e') >= 0.05) & (pl.col('e') < 0.95))
    F = F.filter((pl.col('age') < 21600) & pl.col('lp').is_between(0.02, 0.98))   # estado pasado, haya o no operación después
    # --- relación con los demás mercados del partido (misma foto) ---
    X = F.select('mid', 'cp', 'lp', 'p60', 'utot').join(M.select('mid', 'kid', 'mt', 'l'), on='mid')
    fam = X.with_columns(w=pl.col('utot').clip(1, 1e5), d=(pl.col('lp') - pl.col('p60')).fill_null(0)).with_columns(sw=pl.col('w').sum().over('kid', 'cp', 'mt'), sd=(pl.col('w') * pl.col('d')).sum().over('kid', 'cp', 'mt'), nf=pl.len().over('kid', 'cp', 'mt'))
    fam = fam.with_columns(dfam=pl.when(pl.col('nf') > 1).then((pl.col('sd') - pl.col('w') * pl.col('d')) / (pl.col('sw') - pl.col('w'))))
    # escalera: logit(p) ≈ a + b·línea con los OTROS peldaños (mínimos cuadrados dejando uno fuera)
    esc = X.filter(pl.col('l').is_not_null() & (pl.col('lp') > 0.03) & (pl.col('lp') < 0.97) & pl.col('mt').str.contains('total|over_under')).with_columns(y=(pl.col('lp') / (1 - pl.col('lp'))).log(), x=pl.col('l').cast(pl.Float64))
    g = ['kid', 'cp', 'mt']
    esc = esc.with_columns(n=pl.len().over(g), sx=pl.col('x').sum().over(g), sy=pl.col('y').sum().over(g), sxx=(pl.col('x') ** 2).sum().over(g), sxy=(pl.col('x') * pl.col('y')).sum().over(g)).filter(pl.col('n') >= 3)
    esc = esc.with_columns(n1=pl.col('n') - 1, sx1=pl.col('sx') - pl.col('x'), sy1=pl.col('sy') - pl.col('y'), sxx1=pl.col('sxx') - pl.col('x') ** 2, sxy1=pl.col('sxy') - pl.col('x') * pl.col('y')).with_columns(
        b=(pl.col('n1') * pl.col('sxy1') - pl.col('sx1') * pl.col('sy1')) / (pl.col('n1') * pl.col('sxx1') - pl.col('sx1') ** 2)).with_columns(yh=(pl.col('sy1') - pl.col('b') * pl.col('sx1')) / pl.col('n1') + pl.col('b') * pl.col('x'))
    esc = esc.filter(pl.col('b').is_finite() & (pl.col('b') < 0)).select('mid', 'cp', desc=(pl.col('lp') - 1 / (1 + (-pl.col('yh')).exp())).cast(pl.Float32))
    # 1X2: suma de los tres precios
    s3 = X.filter(pl.col('mt') == 'moneyline').group_by('kid', 'cp').agg(s3=pl.col('lp').sum(), n3=pl.len()).filter(pl.col('n3') == 3).select('kid', 'cp', 's3')
    # movimiento del ganador del mismo partido (en valor absoluto) en la última hora
    ml = X.filter(pl.col('mt') == 'moneyline').group_by('kid', 'cp').agg(mml=(pl.col('lp') - pl.col('p60')).abs().max())
    B = B.join(fam.select('mid', 'cp', 'dfam'), on=['mid', 'cp'], how='left').join(esc, on=['mid', 'cp'], how='left').join(s3, on=['kid', 'cp'], how='left').join(ml, on=['kid', 'cp'], how='left')
    sg = pl.when(pl.col('s') == 0).then(1).otherwise(-1)
    mv = lambda a: pl.when((pl.col('lp') - pl.col(a)).is_null()).then(0).otherwise(1 + (pl.col('lp') - pl.col(a)).cut([-0.10, -0.03, 0.03, 0.10], labels=list('01234')).cast(pl.String).cast(pl.Int8))
    niv = lambda ex, cs: ex.cut(cs, labels=[str(i) for i in range(len(cs) + 1)]).cast(pl.String).cast(pl.Int8)
    des = lambda a, b: pl.when(pl.col(a) + pl.col(b) < 20).then(0).otherwise(1 + niv(pl.col(a) / (pl.col(a) + pl.col(b)), [0.2, 0.4, 0.6, 0.8]))
    sig = lambda ex, u: pl.when(ex > u).then(2).when(ex < -u).then(0).otherwise(1)
    t = pl.from_epoch(pl.col('gi'), time_unit='s')
    B = B.select('mid', 'kid', 'dep', 'mt', 'lado', 'serie', 'cp', 'gi', 'run', 'e', 'c', 'pago', 'vw', 'tarde',
        c_hora=(t.dt.hour() // 4).cast(pl.Int8), c_dia=t.dt.weekday().cast(pl.Int8), c_mov10=mv('p10').cast(pl.Int8), c_mov60=mv('p60').cast(pl.Int8), c_mov360=mv('p360').cast(pl.Int8), c_mov24=mv('p1440').cast(pl.Int8),
        c_movap=mv('popen').cast(pl.Int8), c_movini=mv('pgi').cast(pl.Int8), c_flu10=des('in10', 'out10').cast(pl.Int8), c_flu60=des('in60', 'out60').cast(pl.Int8),
        c_gran=(sig(pl.col('big60'), 250) * 3 + sig(pl.col('sma60'), 20)).cast(pl.Int8), c_g360=sig(pl.col('big360'), 1000).cast(pl.Int8), c_max=niv(pl.col('max60'), [-5000, -500, 500, 5000]),
        c_racha=niv(pl.col('racha'), [-6, -2, 2, 6]), c_vol=niv(pl.col('utot'), [100, 1000, 1e4, 1e5]), c_rango=niv(pl.col('hi60') - pl.col('lo60'), [0.02, 0.06, 0.15, 0.30]), c_edad=niv(pl.col('age'), [30, 300, 3600, 21600]),
        c_salto=niv(pl.col('e') - pl.col('lp'), [-0.05, -0.015, 0.015, 0.05]),
        c_fam=pl.when(pl.col('dfam').is_null()).then(0).otherwise(1 + niv(sg * pl.col('dfam').fill_null(0), [-0.08, -0.02, 0.02, 0.08])).cast(pl.Int8),
        c_esc=pl.when(pl.col('desc').is_null()).then(0).otherwise(1 + niv(sg * pl.col('desc').fill_null(0), [-0.06, -0.02, 0.02, 0.06])).cast(pl.Int8),
        c_s3=pl.when(pl.col('s3').is_null()).then(0).otherwise(1 + niv(pl.col('s3').fill_null(1), [0.97, 0.995, 1.015, 1.04])).cast(pl.Int8),
        c_mml=pl.when(pl.col('mml').is_null()).then(0).otherwise(1 + niv(pl.col('mml').fill_null(0), [0.02, 0.06, 0.15])).cast(pl.Int8))
    partes.append(B); log(os.path.basename(f), B.height)
B = pl.concat(partes); del partes
# fases por deporte (cuantiles de partidos)
ks = B.group_by('kid').agg(pl.col('dep').first(), pl.col('gi').min()).sort('dep', 'gi', 'kid').with_columns(q=(pl.int_range(pl.len()) / pl.len()).over('dep')).with_columns(fase=pl.when(pl.col('q') < 0.5).then(0).when(pl.col('q') < 0.75).then(1).otherwise(2).cast(pl.Int8))
log('cortes por deporte (inicio de ELEGIR y de CIEGO):')
for r in ks.group_by('dep').agg(pl.len(), a=pl.col('gi').filter(pl.col('fase') == 1).min(), b=pl.col('gi').filter(pl.col('fase') == 2).min(), z=pl.col('gi').max()).sort('len', descending=True).rows():
    print('   ', r[0], r[1], *[time.strftime('%Y-%m-%d', time.gmtime(x)) if x else '-' for x in r[2:]])
B = B.join(ks.select('kid', 'fase'), on='kid')
kid = B['kid'].to_numpy().astype(np.int64); fase = B['fase'].to_numpy().astype(np.int64); n = len(kid)
e = B['e'].to_numpy(); c = B['c'].to_numpy(); pago = B['pago'].to_numpy(); cp = B['cp'].to_numpy()
ret = (pago / c - 1).astype(np.float32)
# nulo: calibración conjunta de todos los deportes por previo/directo y tramo de 0,05
b20 = (e * 20).astype(int) + 20 * (cp > 0); q = e + (np.bincount(b20, pago - e, 40) / np.maximum(np.bincount(b20, minlength=40), 1))[b20]
N0 = (q / c - 1).astype(np.float32); R0 = ((pago - q) / c).astype(np.float32); V0 = (np.clip(q * (1 - q), 1e-3, 1) / c ** 2).astype(np.float32)
log('apuestas (foto × lado):', n, '· partidos', len(np.unique(kid)), '· ROI de comprar todo', round(100 * float(ret.mean()), 2), '%')
rng = np.random.default_rng(20261222); K = int(kid.max()) + 1
GW = np.where(rng.random((K, NP)) < (math.sqrt(5) + 1) / (2 * math.sqrt(5)), -(math.sqrt(5) - 1) / 2, (math.sqrt(5) + 1) / 2).astype(np.float32)


def cod(col):
    u = B[col].unique().sort(); return B[col].replace_strict(u, pl.Series(range(len(u))), return_dtype=pl.Int64).to_numpy(), u.to_list()


dep, DEP = cod('dep'); mt, MT = cod('mt'); lado, LAD = cod('lado'); liga, LIG = cod('serie')
band9 = np.floor((e - 0.05) / 0.1 + 1e-6).astype(np.int64); band3 = np.floor((e - 0.05) / 0.3 + 1e-6).astype(np.int64).clip(0, 2)
cps = np.unique(cp); cpi = np.searchsorted(cps, cp).astype(np.int64); cpg = np.digitize(cp, [-200, 0, 55, 105, 190]).astype(np.int64)
CPG = ['24h-6h antes', '3h-10min antes', "10-50'", "60-100'", "110-180'", "200'+"]
CON = [x for x in B.columns if x.startswith('c_')]; COD = {x: B[x].to_numpy().astype(np.int64) for x in CON}; COD['liga'] = liga; NL = {x: int(COD[x].max()) + 1 for x in COD}
base_dm = dep * len(MT) * len(LAD) + mt * len(LAD) + lado
GRAN = {'fino': (base_dm, band9, 9, cpg, 6), 'ancho': (base_dm, band3, 3, cpg, 6), 'minuto': (base_dm, band9, 9, cpi, len(cps)), 'todos_dep': (lado, band9, 9, cpg, 6)}
del B; log('listo')


@njit(parallel=True, cache=True)
def nucleo(ini, fin, kid, fase, ret, N0, R0, V0, ordn, GW, MINE):
    """Por celda: estadísticos reales y nº de pases/aprobadas y z máximo por repetición."""
    nc = len(ini); NP = GW.shape[1]; S = np.full((nc, 3, 4), np.nan, np.float64); P = np.zeros((nc, NP), np.int8); ZM = np.zeros((nc, NP), np.float32)
    for c in prange(nc):
        a, b = ini[c], fin[c]; ng = np.zeros(3, np.int64); u = -1; uf = -1
        for j in range(a, b):
            i = ordn[j]
            if kid[i] != u or fase[i] != uf: ng[fase[i]] += 1; u = kid[i]; uf = fase[i]
        if ng[0] < MINE[0] or ng[1] < MINE[1] or ng[2] < MINE[2]: continue
        sn = np.zeros(3); sn2 = np.zeros(3); s = np.zeros(3); s2 = np.zeros(3); sx = np.zeros(3); sv = np.zeros(3)   # sv: varianza mínima teórica (evita z inflados sin pérdidas)
        ps = np.zeros((3, NP)); ps2 = np.zeros((3, NP)); px = np.zeros((3, NP)); j = a
        while j < b:
            i = ordn[j]; k0 = kid[i]; f = fase[i]; m = 0.0; A = 0.0; A0 = 0.0; A1 = 0.0
            while j < b and kid[ordn[j]] == k0 and fase[ordn[j]] == f:
                i = ordn[j]; m += 1; A += ret[i]; A0 += N0[i]; A1 += R0[i]; sv[f] += V0[i]; j += 1
            sn[f] += m; sn2[f] += m * m; s[f] += A; s2[f] += A * A; sx[f] += A * m
            g = GW[k0]
            for r in range(NP):
                v = A0 + g[r] * A1; ps[f, r] += v; ps2[f, r] += v * v; px[f, r] += v * m
        for f in range(3):
            mu = s[f] / sn[f]; va = max(s2[f] - 2 * mu * sx[f] + mu * mu * sn2[f], 1e-12) * ng[f] / (ng[f] - 1); va = max(va, sv[f])
            S[c, f, 0] = sn[f]; S[c, f, 1] = ng[f]; S[c, f, 2] = mu; S[c, f, 3] = s[f] / math.sqrt(va)
        for r in range(NP):
            z = np.zeros(3)
            for f in range(3):
                mu = ps[f, r] / sn[f]; va = max(ps2[f, r] - 2 * mu * px[f, r] + mu * mu * sn2[f], 1e-12) * ng[f] / (ng[f] - 1); va = max(va, sv[f]); z[f] = ps[f, r] / math.sqrt(va)
            if z[0] > 1 and z[1] > 1:
                P[c, r] = 2 if z[2] > 1.65 else 1; ZM[c, r] = z[2]
    return S, P, ZM


pas = np.zeros(NP, np.int64); apr = np.zeros(NP, np.int64); zmax = np.full(NP, -9.0); probadas = 0; examinadas = 0; cand = []
sel_real = 0; hist = {}
plant = [(g, ()) for g in GRAN] + [(g, (x,)) for g in GRAN for x in COD] + [(g, t) for g in ('fino', 'ancho', 'todos_dep') for t in itertools.combinations(COD, 2) if 'liga' not in t or g != 'todos_dep']
log('plantillas', len(plant), '· repeticiones', NP)
for ip, (g, conds) in enumerate(plant):
    b, bd, nb, tc, nt = GRAN[g]
    key = (b * nb + bd) * nt + tc; rad = [nb, nt]
    for x in conds: key = key * NL[x] + COD[x]
    df = pl.DataFrame(dict(key=key, i=np.arange(n, dtype=np.uint32))); 
    cu = df.group_by('key').len(); examinadas += cu.height
    df = df.join(cu.filter(pl.col('len') >= 200).select('key'), on='key', how='semi')
    if df.height == 0: continue
    ii = df['i'].to_numpy(); kk = df['key'].to_numpy()
    o = pl.DataFrame(dict(key=kk, f=fase[ii].astype(np.int8), k=kid[ii].astype(np.int32), i=ii)).sort('key', 'f', 'k'); kk = o['key'].to_numpy(); ordn = o['i'].to_numpy().astype(np.int64)
    cor = np.flatnonzero(np.diff(kk)) + 1; ini = np.r_[0, cor]; fin = np.r_[cor, len(kk)]
    S, P, ZM = nucleo(ini, fin, kid, fase, ret, N0, R0, V0, ordn, GW, MINE)
    ok = ~np.isnan(S[:, 0, 0]); probadas += int(ok.sum())
    pas += (P > 0).sum(0); apr += (P == 2).sum(0); zmax = np.maximum(zmax, np.where(P > 0, ZM, -9).max(0))
    sel = np.flatnonzero(ok & (S[:, 0, 3] > 1) & (S[:, 1, 3] > 1)); sel_real += len(sel)
    for ci in sel:
        k = int(kk[ini[ci]]); d = {}
        for x in reversed(conds): k, r = divmod(k, NL[x]); d[x] = LIG[r] if x == 'liga' else int(r)
        k, tt = divmod(k, nt); k, bb = divmod(k, nb)
        if g == 'todos_dep': base = ('todos', 'todos', LAD[k])
        else: k, la = divmod(k, len(LAD)); de, mm = divmod(k, len(MT)); base = (DEP[de], MT[mm], LAD[la])
        idx = ordn[ini[ci]:fin[ci]]
        cand.append(dict(g=g, dep=base[0], mt=base[1], lado=base[2], precio=f'{0.05+bb*(0.1 if nb==9 else 0.3):.2f}', t=int(cps[tt]) if nt > 6 else CPG[tt], **{'cond': json.dumps(d, ensure_ascii=False)},
                         **{f'{nm}{f}': float(S[ci, f, j]) for f in range(3) for j, nm in enumerate(('n', 'g', 'roi', 'z'))}, huella=int(np.bitwise_xor.reduce(idx * 2654435761 % (1 << 61))), 
                         kids=len(np.unique(kid[idx])), meses=float((np.ptp(np.array([0.0])))), i0=int(ini[ci])))
    if ip % 20 == 0 or ip == len(plant) - 1: log(ip + 1, g, conds, 'probadas', probadas, 'pasan', sel_real, '(azar', round(pas.mean(), 1), ') aprueban', sum(1 for x in cand if x['z2'] > 1.65), '(azar', round(apr.mean(), 1), ')')
C = pl.DataFrame(cand).drop('meses', 'i0'); C.write_parquet(f'{RES}/candidatas.parquet')
np.savez(f'{RES}/azar.npz', pas=pas, apr=apr, zmax=zmax)
print('\n===== RESUMEN =====')
print(f'combinaciones existentes examinadas {examinadas:,} · celdas con muestra suficiente {probadas:,} · estadísticos calculados (con repeticiones) {probadas*3*(NP+1):,}')
ap = C.filter(pl.col('z2') > 1.65); cu = lambda v: f'media {v.mean():.0f} · p5 {np.quantile(v, .05):.0f} · p95 {np.quantile(v, .95):.0f}'
print(f'pasan ENTRENO+ELEGIR: {C.height} (azar: {cu(pas)}; p = {np.mean(pas >= C.height):.3f})')
print(f'aprueban además CIEGO z>1,65: {ap.height} (azar: {cu(apr)}; p = {np.mean(apr >= ap.height):.3f}) · tasa CIEGO real {ap.height/max(C.height,1):.3f} · azar {np.mean(apr/np.maximum(pas,1)):.3f}')
print(f'z máximo del CIEGO: real {C["z2"].max():.2f} · azar mediana {np.median(zmax):.2f} p95 {np.quantile(zmax, .95):.2f}')
from scipy.stats import norm
C = C.with_columns(p=pl.Series(norm.sf(C['z2'].to_numpy()))).sort('p'); m = C.height; bh = C['p'].to_numpy() <= 0.10 * np.arange(1, m + 1) / m; nbh = int(np.flatnonzero(bh)[-1] + 1) if bh.any() else 0
print(f'BH 10 % sobre {m} candidatas: {nbh}')
C = C.unique('huella', keep='first', maintain_order=True)
pl.Config.set_tbl_rows(80)
for r in C.head(80).iter_rows(named=True):
    print(f"z {r['z2']:5.2f} | {r['dep']:9s} {r['mt'][:24]:24s} {r['lado']:10s} {r['precio']} {r['g']:9s} {str(r['t']):14s} {r['cond'][:60]:60s} | " + ' | '.join(f"n {r[f'n{f}']:.0f}/{r[f'g{f}']:.0f} ROI {100*r[f'roi{f}']:+.1f} z {r[f'z{f}']:+.1f}" for f in range(3)))
log('fin')
