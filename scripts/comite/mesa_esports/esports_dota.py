"""Dota 2 (y parches de CS2): E1 parche, E2 suplente, E3 servidor, E4 Radiant/primer pick, E7 ventaja de oro. OpenDota + operaciones de Polymarket.
CORRECCIÓN (tras una 1.ª pasada en la que «aprobaban» 15 variantes de oro con +15/+50 %, z hasta 10): el start_time de OpenDota es el de la sala,
ANTES del draft. En partidas igualadas al final (<3.000 de oro) el fin que ve el mercado llega 15,4 min (mediana; p75 17,5) después de
start_time + duración: draft + pausas + retraso de la emisión. Comprar en start_time + minuto era comprar ~15 min antes de la señal: fuga.
Ahora la señal de oro = la MÁS TARDÍA de (start_time + 17,5 min + minuto) y (fin visto − lo que quedaba), + retraso."""
import gzip, json, collections, difflib, sys
import numpy as np, pandas as pd
from comun import *; from protocolo import ESPORTS
X = sys.argv[1] if len(sys.argv) > 1 else f'{DAT}/act'
G = pd.DataFrame([json.loads(l) for l in gzip.open(f'{X}/dota_partidas.jsonl.gz', 'rt')]).drop_duplicates('match_id'); AL = {}
for l in gzip.open(f'{X}/dota_alineaciones.jsonl.gz', 'rt'): m, v = json.loads(l); AL[m] = v
G = G[G.radiant_win.notna() & G.rname.notna() & G.dname.notna()].sort_values('start_time').reset_index(drop=True); G['nr'], G['nd'] = G.rname.map(nn), G.dname.map(nn)
G['par'] = [tuple(sorted((a, b))) for a, b in zip(G.nr, G.nd)]; G['sid'] = np.where(G.series_id.fillna(0) > 0, G.series_id.fillna(0).astype(np.int64), -G.match_id); G['k'] = G.groupby(['sid', 'par']).cumcount() + 1
print('partidas', len(G), 'con oro', G.radiant_gold_adv.notna().mean().round(3), 'con 1.er pick', G.pb0.notna().mean().round(3), '· Radiant gana', G.radiant_win.mean().round(3))
fp = G.pb0.map(lambda z: (z if isinstance(z, dict) else json.loads(z)).get('team') if isinstance(z, (dict, str)) else np.nan); G['fpr'] = fp.map({0: True, 1: False})     # el equipo que banea primero es el que elige primero
# rasgos previos por equipo (solo partidas anteriores)
hl = collections.defaultdict(list); hc = collections.defaultdict(list); sup, raro = [], []
for r in G.itertuples():
    s, c = [], []
    for q, n in enumerate((r.nr, r.nd)):
        a = AL.get(r.match_id, [[], []])[q]; h = [z for z in hl[n] if z[0] > r.start_time - 60 * 86400 and z[2] != r.sid][-15:]
        cn = collections.Counter(p for z in h for p in z[1]); s.append(sum(cn[p] <= .2 * len(h) for p in a) if len(h) >= 6 and len(a) == 5 else np.nan)
        z = hc[n][-40:]; c.append(z.count(r.cluster) / len(z) if len(z) >= 10 else np.nan)
        if len(a) == 5: hl[n].append((r.start_time, a, r.sid))
    for n in (r.nr, r.nd): hc[n].append(r.cluster)
    sup.append(s); raro.append(c)
G[['sr', 'sd']] = np.array(sup, float); G[['cr', 'cd']] = np.array(raro, float)
D = pd.read_pickle(f'{DAT}/esports.pkl'); CS = D[D.j == 'cs2'].reset_index(drop=True); D = D[D.j == 'dota2'].reset_index(drop=True); O = Ops()
sim = lambda x, y: 1. if x == y else .9 if len(min(x, y, key=len)) >= 3 and (x in y or y in x) else difflib.SequenceMatcher(None, x, y).ratio()
P1 = G[G.k == 1]; rec = []; T1 = P1.start_time.values
for r in D.itertuples():
    c = P1.iloc[np.searchsorted(T1, r.ini - 3600):np.searchsorted(T1, r.ini + 4 * 3600)]; best = (0, None)
    for z in c.itertuples():
        q = max(min(sim(r.na, z.nr), sim(r.nb, z.nd)), min(sim(r.na, z.nd), sim(r.nb, z.nr))) - abs(z.start_time - r.ini) / 3e5
        if q > best[0]: best = (q, z)
    if best[0] >= .72: rec.append((r.Index, best[1].sid, best[1].par))
Z = pd.DataFrame(rec, columns=['i', 'sid', 'par']).drop_duplicates(['sid', 'par'], keep='first'); R = Z.merge(G, on=['sid', 'par']).merge(D.assign(i=D.index), on='i', suffixes=('_g', ''))
R['ra'] = [sim(a, r) + sim(b, d) >= sim(a, d) + sim(b, r) for a, b, r, d in zip(R.na, R.nb, R.nr, R.nd)]; R['gana_a'] = R.radiant_win.astype(bool) == R.ra
for k in (1, 2): x = R[(R.k == k) & R[f'y{k}'].isin([0, 1])]; print(f'cruce mapa {k}: {len(x)} · ganador coincide {(x.gana_a == (x[f"y{k}"] == 1)).mean():.4f} · inicio real − programado, mediana {((x.start_time - x.ini) / 60).median():.0f} min')
print('series cruzadas', len(Z), 'de', len(D)); C = Comite(ESPORTS, 'Dota 2 y parches de CS2')
P = []
for k in range(1, 6):
    if f'm{k}' not in R: break
    x = R[(R.k == k) & R[f'm{k}'].notna()].copy(); x['mid'] = x[f'm{k}'].astype('int64'); x['s'] = x[f's{k}'].astype(int); x['yy'] = x[f'y{k}']; x['fin'] = x[f'f{k}'] if f'f{k}' in x else np.nan; P.append(x)
P = pd.concat(P, ignore_index=True); mid, s = P.mid.values, P.s.values; ra = P.ra.values.astype(bool); yy = P.yy.values.astype(float); t0 = P.start_time.values.astype(np.int64)
P['qa'], _ = O.despues(mid, s, t0 + 600, t0 + 1020); P['qb'], _ = O.despues(mid, 1 - s, t0 + 600, t0 + 1020)
def lado(fam, var, ca, cb, qa, qb, t=t0): i = np.r_[np.where(ca)[0], np.where(cb)[0]]; C.add(fam, var, t[i], P.ev.values[i], np.r_[qa[ca], qb[cb]], np.r_[yy[ca], 1 - yy[cb]])
qa, qb = P.qa.values, P.qb.values; no = lambda z: np.asarray(z, bool)
fpr = P.fpr.map({True: 1., False: 0.}).values.astype(float); fpa = np.where(ra, fpr, 1 - fpr)
for n, ca, cb in (('Radiant', ra, ~ra), ('Dire', ~ra, ra), ('primer pick', fpa == 1, fpa == 0), ('segundo pick', fpa == 0, fpa == 1), ('Radiant + primer pick', ra & (fpa == 1), ~ra & (fpa == 0)), ('Dire + segundo pick', ~ra & (fpa == 0), ra & (fpa == 1)), ('Radiant + segundo pick', ra & (fpa == 0), ~ra & (fpa == 1)), ('Dire + primer pick', ~ra & (fpa == 1), ra & (fpa == 0))):
    lado('E4 lado/pick', n, no(ca), no(cb), qa, qb)
cl = P.cr.values, P.cd.values; ca_, cb_ = np.where(ra, *cl), np.where(ra, cl[1], cl[0]); sa_, sb_ = np.where(ra, P.sr, P.sd), np.where(ra, P.sd, P.sr)
for lo, hi in ((.05, .3), (.1, .4), (.02, .5)): a, b = (ca_ <= lo) & (cb_ >= hi), (cb_ <= lo) & (ca_ >= hi); lado('E3 servidor', f'servidor raro (≤{lo:.0%}) y habitual del rival (≥{hi:.0%}) → en contra', b, a, qa, qb); lado('E3 servidor', f'servidor raro (≤{lo:.0%}) y habitual del rival (≥{hi:.0%}) → a favor', a, b, qa, qb)
for n, u in (('≥1 suplente', 1), ('≥2 suplentes', 2)): a, b = (sa_ >= u) & (sb_ == 0), (sb_ >= u) & (sa_ == 0); lado('E2 suplente', f'{n} y el rival completo → en contra (mapa)', b, a, qa, qb); lado('E2 suplente', f'{n} y el rival completo → a favor (mapa)', a, b, qa, qb)
# serie, precio previo: el suplente se conoce por la inscripción/anuncio; aquí se exige precio tras empezar el mapa 1 (conservador)
u = (P.k == 1).values; m1 = P.ml.values.astype(np.int64); wa, _ = O.despues(m1, np.zeros(len(P), int), t0 + 600, t0 + 1020); wb, _ = O.despues(m1, np.ones(len(P), int), t0 + 600, t0 + 1020); Ys = P.y.values.astype(float)
a, b = u & (sa_ >= 1) & (sb_ == 0), u & (sb_ >= 1) & (sa_ == 0)
for n, c1, c2 in (('en contra', b, a), ('a favor', a, b)): i = np.r_[np.where(c1)[0], np.where(c2)[0]]; C.add('E2 suplente', f'≥1 suplente y el rival completo → {n} (serie)', t0[i], P.ev.values[i], np.r_[wa[c1], wb[c2]], np.r_[Ys[c1], 1 - Ys[c2]])
# E7 oro
DESF = 1050
gold = P.radiant_gold_adv.map(lambda z: z if isinstance(z, list) else json.loads(z.replace('{', '[').replace('}', ']')) if isinstance(z, str) else [])
for M in (10, 15, 20, 25):
    g = np.array([z[M] if len(z) > M + 1 else np.nan for z in gold], float); g = np.where(ra, g, -g); fin = P.fin.values.astype(float); real = np.where(np.isfinite(fin), np.maximum(t0 + DESF + 60 * M, fin - (P.duration.values - 60 * M)), t0 + DESF + 60 * M)
    for esp in (30, 90):
        t = (real + esp).astype(np.int64); pa, _ = O.despues(mid, s, t, t + 240); pb, _ = O.despues(mid, 1 - s, t, t + 240)
        for lo, hi in ((1000, 3000), (3000, 6000), (6000, 1e9)):
            a, b = (g >= lo) & (g < hi), (-g >= lo) & (-g < hi); n = f'min {M}, ventaja {lo}-{int(hi) if hi < 1e8 else "∞"}, +{esp} s'; lado('E7 oro', n + ' → el que va por delante', a, b, pa, pb, t); lado('E7 oro', n + ' → el que va por detrás', b, a, pa, pb, t)
        a, b = (g >= 2000) & (P.p0.values <= .4), (-g >= 2000) & (P.p0.values >= .6); n = f'min {M}, el no favorito gana por ≥2000, +{esp} s'; lado('E7 oro', n + ' → no favorito', a, b, pa, pb, t); lado('E7 oro', n + ' → favorito', b, a, pa, pb, t)
    k = np.isfinite(pa) & np.isfinite(pb) & np.isfinite(g) & np.isin(yy, [0, 1]) & (t0 < ESPORTS[1]); x = (pa + 1 - pb) / 2; L = np.log(np.clip(x, .02, .98) / (1 - np.clip(x, .02, .98))); A = np.c_[L, g / 1000][k]; w = np.zeros(2)
    for _ in range(30): q = 1 / (1 + np.exp(-A @ w)); H = (A * (q * (1 - q))[:, None]).T @ A; w = w + np.linalg.solve(H, A.T @ (yy[k] - q))
    print(f'   oro min {M}: logit(gana) = {w[0]:.2f}·precio + {w[1]:+.3f}·(oro/1000), z del oro {w[1] / np.sqrt(np.linalg.inv(H)[1, 1]):+.1f}, n {k.sum()} (ENTRENO+ELEGIR)')
# E1 parches
def parche(nom, D, F):
    ini = D.ini.values; dp = np.array([min([(t - f) / 86400 for f in F if f <= t], default=999) for t in ini]); fa = D.p0.values >= .5; ev = D.p0.notna().values
    for n, m in (('≤3 días', dp <= 3), ('≤7 días', dp <= 7), ('≤14 días', dp <= 14)):
        for l, ca, cb in (('favorito', ev & m & fa, ev & m & ~fa), ('no favorito', ev & m & ~fa, ev & m & fa), ('no favorito ≤0,35', m & (D.p0.values <= .35), m & (D.p0.values >= .65))): i = np.r_[np.where(ca)[0], np.where(cb)[0]]; C.add('E1 parche', f'{nom}, {n}: {l}', ini[i], D.ev.values[i], np.r_[D.pa.values[ca], D.pb.values[cb]], np.r_[D.y.values[ca], 1 - D.y.values[cb]])
F = [pd.Timestamp(x['date']).timestamp() for x in json.load(open(f'{X}/dota_parches.json')) or []]; F2 = G.groupby('patch').start_time.min().sort_values(); print('parches Dota en el periodo', [str(pd.to_datetime(f, unit='s').date()) for f in F if f > 1.7587e9], '·', F2.tail(5).to_dict()); parche('Dota 2 parche mayor', D, F)
N = json.load(open(f'{X}/cs2_notas.json')); FC = sorted(x['date'] for x in N if 'pdate' in str(x['title']) and any(w in str(x['contents']).upper() for w in ('GAMEPLAY', 'MAP POOL', 'ACTIVE DUTY', 'PREMIER SEASON'))); print('actualizaciones de juego CS2', len(FC), 'de', len(N)); parche('CS2 actualización de juego', CS, FC)
C.informe()
