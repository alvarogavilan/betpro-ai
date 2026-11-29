# Challenger/ITF (Sackmann, sin cuotas): ¿el histórico propio de tie-breaks / 3 sets predice más de lo que daría una casa
# que solo usa ranking + superficie + nivel? Casa = logística entrenada con el AÑO ANTERIOR. Prueba: 2025 y 2026.
# Uso: python3 -I tenis_itf_tb.py
import pandas as pd, numpy as np, os, json, collections
HERE = os.path.dirname(os.path.abspath(__file__)); S = '/tmp/claude-0/tenis/'
fs = {'atp_matches_qual_chall_%d.csv': 'ATP-CH', 'atp_matches_futures_%d.csv': 'ATP-ITF', 'wta_matches_qual_itf_%d.csv': 'WTA-ITF'}
rows = []
for f, lv in fs.items():
    for y in (2024, 2025, 2026):
        x = pd.read_csv(S + f % y, usecols=['tourney_id','tourney_name','surface','tourney_level','tourney_date','match_num','winner_id','loser_id','score','best_of','round','winner_rank','loser_rank'], dtype=str)
        x['lv'] = lv; rows.append(x)
d = pd.concat(rows, ignore_index=True)
n0 = len(d); d = d.drop_duplicates(['tourney_id','match_num','winner_id','loser_id']); print('filas', n0, 'sin dup', len(d))
d = d[d.best_of.fillna('3') == '3']
d = d[d.score.notna() & ~d.score.str.contains('RET|W/O|DEF|ABD|Def|unfinished', na=True, regex=True)]
def parse(s):
    out = []
    for t in s.split():
        p = t.split('(')[0].replace('[', '').replace(']', '').split('-')
        if len(p) != 2 or not p[0].isdigit() or not p[1].isdigit(): return None
        out.append((int(p[0]), int(p[1])))
    return out if len(out) in (2, 3) else None
d['sets'] = d.score.map(parse); d = d[d.sets.notna()]
d = d[d.sets.map(lambda s: all(a <= 7 and b <= 7 for a, b in s))]  # quita super-tiebreaks (10-8) como 3er set
d['tb'] = d.sets.map(lambda s: any((a, b) in ((7, 6), (6, 7)) for a, b in s))
d['three'] = d.sets.map(len) == 3
d['date'] = d.tourney_date; d['year'] = d.date.str[:4].astype(int)
wr = pd.to_numeric(d.winner_rank, errors='coerce').fillna(2000); lr = pd.to_numeric(d.loser_rank, errors='coerce').fillna(2000)
d['lrr'] = np.abs(np.log(wr) - np.log(lr)); d['lmin'] = np.log(np.minimum(wr, lr))
d['k'] = d.tourney_id + '_' + d.match_num.astype(str).str.zfill(4)
d = d.sort_values(['date', 'tourney_id', 'match_num']).reset_index(drop=True)
# señales walk-forward: solo partidos de torneos con fecha anterior (tourney_date estrictamente menor)
hist = collections.defaultdict(lambda: [[], []])  # tb, three
base = collections.defaultdict(lambda: [0, 0, 0])
ftb = np.full(len(d), np.nan); f3 = np.full(len(d), np.nan); nn = np.zeros(len(d))
pend = []; cur = None
for i, r in enumerate(d[['date','winner_id','loser_id','tb','three','lv','surface']].itertuples(index=False)):
    if r.date != cur:
        for j, rr in pend:
            b = base[(rr.lv, rr.surface)]
            btb = b[0] / b[2] if b[2] > 100 else 0.25; b3 = b[1] / b[2] if b[2] > 100 else 0.33
            for p in (rr.winner_id, rr.loser_id):
                hist[p][0].append(rr.tb - btb); hist[p][1].append(rr.three - b3)
            b[0] += rr.tb; b[1] += rr.three; b[2] += 1
        pend = []; cur = r.date
    hw, hl = hist[r.winner_id], hist[r.loser_id]
    nn[i] = min(len(hw[0]), len(hl[0]))
    if nn[i] > 0:
        ftb[i] = np.mean(hw[0][-40:]) + np.mean(hl[0][-40:]); f3[i] = np.mean(hw[1][-40:]) + np.mean(hl[1][-40:])
    pend.append((i, r))
d['stb'] = ftb; d['s3'] = f3; d['nmin'] = nn
def X(x):
    return np.c_[x.lrr, x.lrr ** 2, x.lmin, (x.surface == 'Clay'), (x.surface == 'Grass'), (x.lv == 'ATP-ITF'), (x.lv == 'WTA-ITF'), x['round'].fillna('').str.startswith('Q')].astype(float)
def fit(A, y, l2=1.0):
    A = np.c_[np.ones(len(A)), A]; b = np.zeros(A.shape[1])
    for _ in range(30):
        p = 1 / (1 + np.exp(-A @ b)); W = p * (1 - p)
        b += np.linalg.solve(A.T @ (A * W[:, None]) + l2 * np.eye(len(b)), A.T @ (y - p) - l2 * b)
    return b
def pr(A, b): return 1 / (1 + np.exp(-(np.c_[np.ones(len(A)), A] @ b)))
out = {}
for mk, sig, ycol in [('Hay tie-break', 'stb', 'tb'), ('+2.5 sets', 's3', 'three'), ('-2.5 sets', 's3', 'three')]:
    out[mk] = {}
    for nm in (10, 20):
        for qq in (0.8, 0.9):
            key = f'n>={nm}, señal p{int(qq*100)}'; out[mk][key] = {}
            for Y in (2025, 2026):
                tr = d[d.year == Y - 1]; te = d[d.year == Y]
                yv = tr[ycol].values.astype(float)
                b = fit(X(tr), yv)
                s_tr = tr[tr.nmin >= nm][sig]
                if mk == '-2.5 sets':
                    thr = np.nanquantile(-s_tr, qq); sel = te[(te.nmin >= nm) & (-te[sig] >= thr)]
                    q = 1 - pr(X(sel), b); w = 1 - sel[ycol].values.astype(float)
                else:
                    thr = np.nanquantile(s_tr, qq); sel = te[(te.nmin >= nm) & (te[sig] >= thr)]
                    q = pr(X(sel), b); w = sel[ycol].values.astype(float)
                odds = 1 / (q * 1.07)
                for lv in [None, 'ATP-CH', 'ATP-ITF', 'WTA-ITF']:
                    m = np.ones(len(sel), bool) if lv is None else (sel.lv == lv).values
                    if m.sum() < 30: continue
                    out[mk][key].setdefault(lv or 'todos', {})[Y] = dict(n=int(m.sum()), por_dia=round(m.sum() / te.date.nunique() / 7, 2) if False else None,
                        acierto=round(100 * w[m].mean(), 1), q_casa=round(100 * q[m].mean(), 1), puntos=round(100 * (w[m].mean() - q[m].mean()), 1),
                        cuota_min=round(1 / w[m].mean(), 2), roi_est=round(100 * float((w[m] * odds[m] - 1).mean()), 1))
for mk, v in out.items():
    for k, vv in v.items():
        for lv, yy in vv.items(): print(mk, k, lv, {y: (r['n'], r['acierto'], r['q_casa'], r['puntos'], r['roi_est']) for y, r in yy.items()})
json.dump(out, open(os.path.join(HERE, 'tenis_itf_tb.json'), 'w'), ensure_ascii=False, indent=1)
