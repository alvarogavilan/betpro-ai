# Busca "filones" tipo fútbol en tenis: estado (prepartido o tras el 1er set) + histórico propio del jugador > lo que implica el mercado.
# Mercado estimado: la casa usa la cuota prepartido (B365 sin margen) y una tabla calibrada con años ANTERIORES
# (tour x tramo de probabilidad del favorito [x superficie] [x quién ganó el 1er set]) y aplica margen.
# Selección de la regla solo con años anteriores; prueba a ciegas en el año siguiente (2023, 2024, 2025, 2026).
# Uso: python3 -I tenis_mercados.py   (requiere tenis_td.parquet de tenis_load.py)
import pandas as pd, numpy as np, os, json, itertools, collections
HERE = os.path.dirname(os.path.abspath(__file__))
d = pd.read_parquet(os.path.join(HERE, 'tenis_td.parquet'))
d = d[d.Date.dt.year >= 2020].reset_index(drop=True)
# modelo de Markov simple a nivel de set (sets iid): P(partido) = s^2(3-2s)
def s_from_p(p):
    lo = np.zeros_like(p); hi = np.ones_like(p)
    for _ in range(50):
        m = (lo + hi) / 2; f = m * m * (3 - 2 * m)
        lo = np.where(f < p, m, lo); hi = np.where(f >= p, m, hi)
    return (lo + hi) / 2
d['sfav'] = s_from_p(d.pfav.values)
d['p3_iid'] = 2 * d.sfav * (1 - d.sfav)
d['pbin'] = np.minimum((d.pfav - 0.5) // 0.05, 8).astype(int)
d['tbin'] = d.tour + '|' + d.Surface.fillna('?')
# ---- señales walk-forward por jugador (solo partidos con fecha estrictamente anterior) ----
# r3: 1[3 sets] - p3_iid ; rtb: 1[TB] - media tour/superficie acumulada ; rs1: 1[gana set1] - s propio
# rcb: (si perdió set1) 1[gana partido] - s^2 ; rhold: (si ganó set1) 1[gana partido] - (1-(1-s)^2)
hist = collections.defaultdict(lambda: collections.defaultdict(list))
tbacc = collections.defaultdict(lambda: [0, 0])
cols = {k: np.full(len(d), np.nan) for k in ['f_r3','d_r3','f_n','d_n','f_rtb','d_rtb','f_rs1','d_rs1','f_rcb','d_rcb','f_rhold','d_rhold','f_ncb','d_ncb','f_nh','d_nh','f_raw3','d_raw3']}
def mean(l): return np.mean(l) if l else np.nan
pending = []; cur = None
rows = d[['Date','fav','dog','three','tb','fav_set1','fav_win','sfav','p3_iid','tbin']].itertuples(index=True)
def commit(items):
    for i, r in items:
        tb_base = tbacc[r.tbin][0] / tbacc[r.tbin][1] if tbacc[r.tbin][1] >= 50 else 0.3
        for who, s in ((r.fav, r.sfav), (r.dog, 1 - r.sfav)):
            h = hist[who]; won1 = r.fav_set1 if who == r.fav else (not r.fav_set1)
            wonm = r.fav_win if who == r.fav else (not r.fav_win)
            h['r3'].append(r.three - r.p3_iid); h['raw3'].append(float(r.three))
            h['rtb'].append(r.tb - tb_base); h['rs1'].append(won1 - s)
            if won1: h['rhold'].append(wonm - (1 - (1 - s) ** 2))
            else: h['rcb'].append(wonm - s * s)
        tbacc[r.tbin][0] += r.tb; tbacc[r.tbin][1] += 1
for r in rows:
    if cur is not None and r.Date != cur:
        commit(pending); pending = []
    cur = r.Date
    for p, who in (('f_', r.fav), ('d_', r.dog)):
        h = hist[who]
        cols[p+'n'][r.Index] = len(h['r3'])
        cols[p+'r3'][r.Index] = mean(h['r3']); cols[p+'raw3'][r.Index] = mean(h['raw3'])
        cols[p+'rtb'][r.Index] = mean(h['rtb']); cols[p+'rs1'][r.Index] = mean(h['rs1'])
        cols[p+'rcb'][r.Index] = mean(h['rcb']); cols[p+'ncb'][r.Index] = len(h['rcb'])
        cols[p+'rhold'][r.Index] = mean(h['rhold']); cols[p+'nh'][r.Index] = len(h['rhold'])
    pending.append((r.Index, r))
for k, v in cols.items(): d[k] = v
d['nmin'] = np.minimum(d.f_n, d.d_n)
d.to_parquet(os.path.join(HERE, 'tenis_senales.parquet'))
# ---- mercados ----
# (nombre, subconjunto, y, claves de calibración, señal, nmin_col, margen)
M = {
 '+2.5 sets (prepartido)':   (lambda x: x.index == x.index, 'three', ['tour','pbin'], lambda x: x.f_r3 + x.d_r3, 'nmin', 0.06),
 '-2.5 sets (prepartido)':   (lambda x: x.index == x.index, 'nothree', ['tour','pbin'], lambda x: -(x.f_r3 + x.d_r3), 'nmin', 0.06),
 'Hay tie-break (prepartido)': (lambda x: x.index == x.index, 'tb', ['tbin','pbin'], lambda x: x.f_rtb + x.d_rtb, 'nmin', 0.06),
 'No hay tie-break (prepartido)': (lambda x: x.index == x.index, 'notb', ['tbin','pbin'], lambda x: -(x.f_rtb + x.d_rtb), 'nmin', 0.06),
 'Favorito gana 1er set':    (lambda x: x.index == x.index, 'fav_set1', ['tour','pbin'], lambda x: x.f_rs1 - x.d_rs1, 'nmin', 0.06),
 'Tapado gana 1er set':      (lambda x: x.index == x.index, 'dog_set1', ['tour','pbin'], lambda x: x.d_rs1 - x.f_rs1, 'nmin', 0.06),
 'DIRECTO fav perdió set1 -> fav gana partido': (lambda x: ~x.fav_set1, 'fav_win', ['tour','pbin'], lambda x: x.f_rcb - x.d_rhold, 'ncbmin', 0.07),
 'DIRECTO fav perdió set1 -> va a 3 sets':      (lambda x: ~x.fav_set1, 'three', ['tour','pbin'], lambda x: x.f_rcb - x.d_rhold, 'ncbmin', 0.07),
 'DIRECTO fav perdió set1 -> tapado gana (2-0)': (lambda x: ~x.fav_set1, 'nothree', ['tour','pbin'], lambda x: x.d_rhold - x.f_rcb, 'ncbmin', 0.07),
 'DIRECTO fav ganó set1 -> tapado remonta': (lambda x: x.fav_set1, 'dog_win', ['tour','pbin'], lambda x: x.d_rcb - x.f_rhold, 'ncbmin2', 0.07),
 'DIRECTO fav ganó set1 -> va a 3 sets':   (lambda x: x.fav_set1, 'three', ['tour','pbin'], lambda x: x.d_rcb - x.f_rhold, 'ncbmin2', 0.07),
 'DIRECTO fav ganó set1 -> fav gana 2-0':  (lambda x: x.fav_set1, 'nothree', ['tour','pbin'], lambda x: x.f_rhold - x.d_rcb, 'ncbmin2', 0.07),
}
d['nothree'] = ~d.three; d['notb'] = ~d.tb; d['dog_set1'] = ~d.fav_set1; d['dog_win'] = ~d.fav_win
d['ncbmin'] = np.minimum(d.f_ncb, d.d_nh); d['ncbmin2'] = np.minimum(d.d_ncb, d.f_nh)
TEST = [2023, 2024, 2025, 2026]
PB = {'todos': (0.5, 1.01), 'parejo <0.60': (0.5, 0.60), 'medio 0.60-0.75': (0.60, 0.75), 'claro >0.75': (0.75, 1.01)}
NMIN = [8, 15, 25]
QS = [0.5, 0.7, 0.8, 0.9]
def calib(train, y, keys):
    g = train.groupby(keys)[y].agg(['sum', 'count'])
    glob_ = train.groupby(keys[0])[y].mean()
    return g, glob_
def qbook(df, y, keys, train):
    g, gl = calib(train, y, keys)
    q = df[keys].merge(((g['sum'] + 5 * gl.reindex(g.index.get_level_values(0)).values) / (g['count'] + 5)).rename('q').reset_index(), on=keys, how='left')['q'].values
    q = np.where(np.isnan(q), df[keys[0]].map(gl).values, q)
    return q
def evalset(df, y, keys, base_train, marg):
    if len(df) == 0: return None
    q = qbook(df, y, keys, base_train); q = np.clip(q, 0.02, 0.98)
    odds = 1 / (q * (1 + marg))
    w = df[y].values.astype(float)
    ok = odds >= 1.10
    w, odds, q = w[ok], odds[ok], q[ok]
    if len(w) == 0: return None
    return dict(n=int(len(w)), acierto=round(100 * w.mean(), 1), q=round(100 * q.mean(), 1), puntos=round(100 * (w.mean() - q.mean()), 1),
                cuota=round(float(odds.mean()), 2), cuota_min=round(1 / w.mean(), 2) if w.mean() > 0 else None,
                roi=round(100 * float((w * odds - 1).mean()), 1))
def rule_mask(x, m, pb, nm, thr):
    sub, y, keys, sig, ncol, marg = M[m]
    lo, hi = PB[pb]
    s = sig(x)
    return sub(x) & (x.pfav >= lo) & (x.pfav < hi) & (x[ncol] >= nm) & (s >= thr)
out = {'metodo': 'walk-forward por año; regla elegida con años previos; casa estimada = tabla calibrada años previos + margen 6% (prepartido) / 7% (directo)', 'mercados': {}, 'seleccion': []}
results = []
for m, (sub, y, keys, sig, ncol, marg) in M.items():
    for pb in PB:
        for nm in NMIN:
            for qq in QS:
                rec = {'mercado': m, 'tramo': pb, 'hist_min': nm, 'cuantil': qq, 'años': {}}
                for Y in [2022] + TEST:
                    tr = d[(d.year < Y) & (d.year >= 2021)]; te = d[d.year == Y]
                    base = d[(d.year < Y) & sub(d)]  # calibración en el MISMO estado (corrige fuga: antes usaba todos los partidos)
                    # umbral = cuantil de la señal en datos previos (sin mirar el año de prueba)
                    trs = tr[sub(tr) & (tr[ncol] >= nm)]
                    if len(trs) < 50: continue
                    thr = np.nanquantile(sig(trs), qq)
                    r = evalset(te[rule_mask(te, m, pb, nm, thr)], y, keys, base, marg)
                    if r: r['umbral'] = round(float(thr), 4); rec['años'][Y] = r
                results.append(rec)
    # referencia de calibración del mercado completo (sin señal)
    sub_all = d[sub(d)]
    out['mercados'][m] = {str(Y): evalset(sub_all[sub_all.year == Y], y, keys, sub_all[sub_all.year < Y], marg) for Y in TEST}
    out['mercados'][m]['iid_vs_real_3sets'] = None
# selección ciega: para cada año de prueba Y, la mejor regla según años previos (2022..Y-1) con >=300 apuestas acumuladas
def agg(rec, years):
    rs = [rec['años'][y] for y in years if y in rec['años']]
    if len(rs) < len(years): return None
    n = sum(r['n'] for r in rs); roi = sum(r['roi'] * r['n'] for r in rs) / n
    return n, roi, min(r['roi'] for r in rs)
for Y in TEST:
    prev = [y for y in [2022] + TEST if y < Y]
    cands = []
    for rec in results:
        a = agg(rec, prev)
        if a and a[0] >= 300: cands.append((a[1], a[2], rec))
    cands.sort(key=lambda t: -t[0])
    top = cands[:5]
    out['seleccion'].append({'prueba': Y, 'elegidas_con': prev, 'top': [{'regla': {k: c[2][k] for k in ['mercado','tramo','hist_min','cuantil']}, 'roi_previo': round(c[0], 1), 'peor_año_previo': c[1], 'resultado_prueba': c[2]['años'].get(Y)} for c in top]})
# reglas que son robustas: positivas en TODOS los años 2022-2026 con n>=100 cada año
rob = []
for rec in results:
    ys = rec['años']
    if all(y in ys and ys[y]['n'] >= 100 for y in [2022] + TEST):
        rob.append((min(ys[y]['roi'] for y in [2022] + TEST), rec))
rob.sort(key=lambda t: -t[0])
out['mas_robustas_todos_los_años'] = [{'regla': {k: r[k] for k in ['mercado','tramo','hist_min','cuantil']}, 'peor_roi': mn, 'años': r['años']} for mn, r in rob[:10]]
# calibración del modelo iid de sets vs real
out['iid_3sets'] = {str(Y): {'real': round(100 * d[d.year == Y].three.mean(), 1), 'iid': round(100 * d[d.year == Y].p3_iid.mean(), 1)} for Y in range(2021, 2027)}
json.dump(out, open(os.path.join(HERE, 'tenis_mercados.json'), 'w'), ensure_ascii=False, indent=1, default=str)
print(json.dumps(out['iid_3sets']))
for m, v in out['mercados'].items(): print('BASE', m, {k: (x['n'], x['acierto'], x['q'], x['roi']) for k, x in v.items() if x})
for s in out['seleccion']:
    print('== prueba', s['prueba'])
    for t in s['top']: print('  ', t['regla'], 'previo', t['roi_previo'], t['peor_año_previo'], '->', t['resultado_prueba'])
print('== robustas')
for r in out['mas_robustas_todos_los_años']:
    print(r['regla'], r['peor_roi'], {y: (v['n'], v['acierto'], v['puntos'], v['roi']) for y, v in r['años'].items()})
