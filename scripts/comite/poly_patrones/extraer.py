"""Operaciones (release poly-operaciones, solo lectura) -> fotos por mercado y punto de control, flujo por precio y serie horaria.
Uso: extraer.py mercados <catalogo.jsonl.gz> <salida.parquet>
     extraer.py mes <mercados.parquet> <AAAA-MM> <dir_ops> <dir_salida>
"""
import sys, os, glob, gzip, json
import numpy as np, polars as pl
from numba import njit

PRE = [-1440, -720, -360, -180, -60, -30, -10]
VIVO = list(range(10, 181, 10)) + [200, 220, 240, 270, 300]
CP = np.array(PRE + VIVO, dtype=np.int64)
FASES = np.array([-1440, -360, -60, 0, 30, 60, 90, 120, 180], dtype=np.int64) * 60
COLS = ('lp age b0 a0 p10 p60 p360 p1440 popen pgi utot ntot up10 dn10 up60 dn60 nup60 ndn60 big60 sma60 big360 max60 racha hi60 lo60 '
        'e0 d0 v0 u0 l0 e1 d1 v1 u1 l1').split()
NC = len(COLS)


def mercados(cat, out):
    filas, esq = [], dict(mid=pl.Int32, ev=pl.Int32, dep=pl.String, serie=pl.String, partido=pl.Boolean, t=pl.String, slug=pl.String, q=pl.String, g=pl.String,
                          mt=pl.String, l=pl.Float32, s0=pl.String, s1=pl.String, r0=pl.Float32, r1=pl.Float32, v=pl.Float64, fee=pl.Float32, neg=pl.Boolean, gi=pl.Int64, fin=pl.Int64)
    partes = []
    for l in gzip.open(cat, 'rt'):
        e = json.loads(l)
        for m in e['m']:
            if m['v'] <= 0: continue
            gi = m['gi'] or (e['ini'] if e['partido'] else None)
            filas.append((m['id'], e['ev'], e['dep'], e['serie'], e['partido'], e['t'], e['slug'], m['q'], m['g'], m['mt'], m['l'], str(m['lados'][0]), str(m['lados'][1]),
                          m['res'][0], m['res'][1], float(m['v']), (m['fee'] or [0])[0], m['neg'], gi, e['fin']))
        if len(filas) > 300000: partes.append(pl.DataFrame(filas, schema=esq, orient='row')); filas = []
    partes.append(pl.DataFrame(filas, schema=esq, orient='row'))
    d = pl.concat(partes).unique('mid').sort('mid'); d.write_parquet(out, compression='zstd'); print(d.shape)


@njit(cache=True)
def procesa(mid, t, p, sh, dr, gis, CP, FASES, NC, horas, hsel):
    """Un barrido por mercado (filas ordenadas por mercado y hora). p = precio del lado 0; dr=+1 compra el lado 0, -1 compra el lado 1."""
    n = len(t); out = []; key = []; flu = []; fk = []; hor = []; hk = []
    ncp = len(CP); F = np.zeros((10, 2, 20, 3, 4))
    i = 0
    while i < n:
        j = i
        while j < n and mid[j] == mid[i]: j += 1
        gi = gis[i]
        F[:] = 0
        # flujo
        for k in range(i, j):
            pe = p[k] if dr[k] > 0 else 1 - p[k]; usd = pe * sh[k]; rel = t[k] - gi
            f = 0
            while f < 9 and rel >= FASES[f]: f += 1
            b = int(pe * 20); b = 19 if b > 19 else (0 if b < 0 else b)
            z = 0 if usd < 50 else (1 if usd < 500 else 2)
            s = 0 if dr[k] > 0 else 1
            F[f, s, b, z, 0] += 1; F[f, s, b, z, 1] += usd; F[f, s, b, z, 2] += sh[k]; F[f, s, b, z, 3] += pe
        for f in range(10):
            for s in range(2):
                for b in range(20):
                    for z in range(3):
                        if F[f, s, b, z, 0] > 0: fk.append((mid[i], f, s, b, z)); flu.append((F[f, s, b, z, 0], F[f, s, b, z, 1], F[f, s, b, z, 2], F[f, s, b, z, 3]))
        if hsel[i]:
            uh = -10**9; ult = np.nan; a = np.nan; bb = np.nan; hay = False
            for k in range(i, j):
                h = (t[k] - gi) // 3600
                if h >= 0: break
                if h != uh and hay and uh >= -horas: hk.append((mid[i], uh)); hor.append((ult, a, bb))
                uh = h; hay = True; ult = p[k]
                if dr[k] > 0: a = p[k]
                else: bb = p[k]
            if hay and uh >= -horas: hk.append((mid[i], uh)); hor.append((ult, a, bb))
        # fotos
        for c in range(ncp):
            T = gi + CP[c] * 60; viv = CP[c] > 0
            lat = 60 if viv else 30; W = 600 if viv else (540 if CP[c] == -10 else (1140 if CP[c] == -30 else (1740 if CP[c] == -60 else 3600)))
            a = i + np.searchsorted(t[i:j], T, side='right')      # [i,a) = pasado
            if a == i: continue
            z1 = i + np.searchsorted(t[i:j], T + lat, side='right')
            r = np.full(NC, np.nan)
            k = z1; ns = 0
            uu = [0.0, 0.0]; vv = [0.0, 0.0]; full = [0.0, 0.0]
            while k < j and t[k] <= T + lat + W:
                s = 0 if dr[k] > 0 else 1; pe = p[k] if s == 0 else 1 - p[k]; usd = pe * sh[k]; o = 25 + 5 * s
                if usd >= 5 and np.isnan(r[o]): r[o] = pe; r[o + 1] = t[k] - T
                if usd >= 5 and np.isnan(r[o + 4]) and t[k] > T + lat + 120: r[o + 4] = pe
                if uu[s] < 100:
                    x = min(usd, 100 - uu[s]); uu[s] += x; vv[s] += x / pe if pe > 0 else 0
                full[s] += usd
                k += 1
            # sin operación posterior la foto se guarda igual (estado): si no, los rasgos «entre mercados» mirarían al futuro
            if np.isnan(r[25]) and np.isnan(r[30]) and (T - t[a - 1] > 21600 or p[a - 1] < 0.02 or p[a - 1] > 0.98): continue
            for s in range(2):
                r[27 + 5 * s] = uu[s] / vv[s] if vv[s] > 0 else np.nan; r[28 + 5 * s] = full[s]
            r[0] = p[a - 1]; r[1] = T - t[a - 1]
            for q in range(4):
                b = i + np.searchsorted(t[i:j], T - (600, 3600, 21600, 86400)[q], side='right')
                if b > i: r[4 + q] = p[b - 1]
            r[8] = p[i]
            if viv:
                b = i + np.searchsorted(t[i:j], gi, side='right')
                if b > i: r[9] = p[b - 1]
            ut = 0.0
            for k in range(i, a): ut += (p[k] if dr[k] > 0 else 1 - p[k]) * sh[k]
            r[10] = ut; r[11] = a - i
            for q in range(12, 21): r[q] = 0
            r[21] = 0; hi = p[a - 1]; lo = p[a - 1]
            k = a - 1; viv_r = True; racha = 0
            while k >= i and t[k] > T - 21600:
                pe = p[k] if dr[k] > 0 else 1 - p[k]; usd = pe * sh[k]; g = dr[k]
                if viv_r:
                    if racha == 0 or (racha > 0) == (g > 0): racha += g
                    else: viv_r = False
                if t[k] > T - 3600:
                    if g > 0: r[14] += usd; r[16] += 1
                    else: r[15] += usd; r[17] += 1
                    if usd >= 500: r[18] += g * usd
                    if usd < 50: r[19] += g * usd
                    if usd > abs(r[21]): r[21] = g * usd
                    if p[k] > hi: hi = p[k]
                    if p[k] < lo: lo = p[k]
                    if t[k] > T - 600:
                        if g > 0: r[12] += usd
                        else: r[13] += usd
                if usd >= 500: r[20] += g * usd
                k -= 1
            r[22] = racha; r[23] = hi; r[24] = lo
            for k in range(a - 1, i - 1, -1):
                if np.isnan(r[3]) and dr[k] > 0: r[3] = p[k]
                if np.isnan(r[2]) and dr[k] < 0: r[2] = p[k]
                if not np.isnan(r[2]) and not np.isnan(r[3]): break
                if a - k > 200: break
            key.append((mid[i], CP[c])); out.append(r)
        i = j
    return key, out, fk, flu, hk, hor


def mes(fm, m, dops, dout):
    M = pl.read_parquet(fm, columns=['mid', 'gi', 'partido', 'dep', 'mt', 'l']).filter(pl.col('partido') & pl.col('gi').is_not_null())
    M = M.with_columns(hsel=(pl.col('dep').is_in(['futbol', 'otros'])) & (((pl.col('mt') == 'moneyline')) | ((pl.col('mt') == 'totals') & (pl.col('l') == 2.5))).fill_null(False))
    partes = []; corr = []
    for f in sorted(glob.glob(f'{dops}/ops_{m}_r*.tsv.gz')):
        run = int(f.split('_r')[-1].split('_')[0])
        d = pl.read_csv(f, separator='\t', has_header=False, new_columns=['t', 'mid', 'o', 'op', 'p', 's', 'w', 'rol'],
                        schema_overrides=dict(t=pl.Int64, mid=pl.Int32, o=pl.Int8, op=pl.String, p=pl.Float64, s=pl.Float64, w=pl.String, rol=pl.String), ignore_errors=True).drop('w')
        tot = d.height
        d = d.filter((pl.col('rol') == 'T') & pl.col('o').is_in([0, 1]) & (pl.col('p') > 0) & (pl.col('p') < 1) & (pl.col('p') * pl.col('s') >= 1)).select(
            't', 'mid', p=pl.when(pl.col('o') == 0).then(pl.col('p')).otherwise(1 - pl.col('p')), s=pl.col('s'),
            d=pl.when((pl.col('o') == 0) == (pl.col('op') == 'B')).then(1).otherwise(-1).cast(pl.Int8))
        corr.append(d.select('mid').unique().with_columns(run=pl.lit(run, dtype=pl.Int16)))
        print(m, os.path.basename(f), tot, d.height, flush=True); partes.append(d)
    if not partes: return
    d = pl.concat(partes).join(M.select('mid', 'gi', 'hsel'), on='mid').sort(['mid', 't'], maintain_order=True); del partes
    print(m, 'operaciones de tomador en partidos', d.height, flush=True)
    if d.height == 0: return
    key, out, fk, flu, hk, hor = procesa(d['mid'].to_numpy(), d['t'].to_numpy(), d['p'].to_numpy(), d['s'].to_numpy(), d['d'].to_numpy().astype(np.int64), d['gi'].to_numpy(),
                                         CP, FASES, NC, 120, d['hsel'].to_numpy())
    R = pl.concat(corr).group_by('mid').agg(pl.col('run').min())
    if out:
        O = np.array(out, dtype=np.float32); K = np.array(key)
        S = pl.DataFrame(dict(mid=K[:, 0].astype(np.int32), cp=K[:, 1].astype(np.int16)) | {c: O[:, i] for i, c in enumerate(COLS)}).with_columns(pl.col(COLS).fill_nan(None)).join(R, on='mid', how='left')
        S.write_parquet(f'{dout}/foto_{m}.parquet', compression='zstd'); print(m, 'fotos', S.shape, flush=True)
    K = np.array(fk); O = np.array(flu, dtype=np.float64)
    pl.DataFrame(dict(mid=K[:, 0].astype(np.int32), fase=K[:, 1].astype(np.int8), lado=K[:, 2].astype(np.int8), pb=K[:, 3].astype(np.int8), tam=K[:, 4].astype(np.int8),
                      n=O[:, 0].astype(np.int32), usd=O[:, 1].astype(np.float32), acc=O[:, 2].astype(np.float32), sp=O[:, 3].astype(np.float32))).join(R, on='mid', how='left').write_parquet(f'{dout}/flujo_{m}.parquet', compression='zstd')
    if hk:
        K = np.array(hk); O = np.array(hor, dtype=np.float32)
        pl.DataFrame(dict(mid=K[:, 0].astype(np.int32), h=K[:, 1].astype(np.int16), p=O[:, 0], a=O[:, 1], b=O[:, 2])).with_columns(pl.col('p', 'a', 'b').fill_nan(None)).write_parquet(f'{dout}/hora_{m}.parquet', compression='zstd')


if sys.argv[1] == 'mercados': mercados(*sys.argv[2:])
else: mes(*sys.argv[2:])
