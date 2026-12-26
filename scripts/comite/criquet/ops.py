"""Operaciones reales de Polymarket (ganador, T20 y ODI) y Kalshi (ODI/lista A) emparejadas con cricsheet.  python3 -I ops.py <dir dm> <poly_sel.json.gz> <t20.pkl> <odi.pkl> <salida.pkl>"""
import sys, json, gzip, glob, re, unicodedata, datetime as dt, numpy as np, pandas as pd
from zoneinfo import ZoneInfo
from difflib import SequenceMatcher
DM, SEL, T20, ODI, OUT = sys.argv[1:6]
A = pd.concat([pd.read_pickle(T20).assign(fmt='T20'), pd.read_pickle(ODI).assign(fmt='ODI')]); A = A[A.fecha >= '2024-06-01']
ALI = {'uae': 'united arab emirates', 'usa': 'united states of america', 'png': 'papua new guinea', 'royal challengers bangalore': 'royal challengers bengaluru', 'united states': 'united states of america'}
def na(s):
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower().replace('&', 'and'); s = re.sub(r'\bwomen\b|\bmen\b|\(w\)|\bw\b', '', s); s = re.sub(r'[^a-z0-9 ]', '', s); s = re.sub(r'\s+', ' ', s).strip(); return ALI.get(s, s)
IDX = {}
for r in A.itertuples(): IDX.setdefault(r.fecha, []).append((r.id, na(r.eq1), na(r.eq2), r.g, r.fmt))
sim = lambda a, b: 1. if a == b else .92 if (a and b and (a in b or b in a) and min(len(a), len(b)) > 3) else SequenceMatcher(None, a, b).ratio()
def busca(t1, t2, ini, fem=None, fmt=None):
    f = dt.datetime.fromtimestamp(ini, dt.timezone.utc).date(); best = (0, None, None)
    for d in (0, 1, -1):
        for i, a, b, g, ft in IDX.get(str(f + dt.timedelta(d)), []):
            if fmt and ft != fmt or (fem is not None and (g == 'female') != fem): continue
            for inv, (x, y) in enumerate(((a, b), (b, a))):
                s = min(sim(na(t1), x), sim(na(t2), y)) - (.05 if d else 0)
                if s > best[0]: best = (s, i, inv)
    return (best[1], best[2]) if best[0] >= .8 else (None, None)
def iso(s):
    s = str(s).replace('Z', '+00:00').replace(' ', 'T'); s = re.sub(r'([+-]\d\d)$', r'\1:00', s)
    try: return dt.datetime.fromisoformat(s).timestamp()
    except Exception: return None
F = []; EV = json.load(open(f'{DM}/al/r/poly/poly_eventos.json')); OPS = {}
for f in glob.glob(f'{DM}/al/r/poly/poly_ops_*.jsonl.gz'):
    for l in gzip.open(f, 'rt'): x = json.loads(l); OPS[x['cid']] = x['t']
n = 0
for x in json.load(gzip.open(SEL, 'rt')):
    if x[0] != 'cric' or len(x[8]) != 2 or x[8][0] in ('Yes', 'No', 'Over') or x[8][0] in ('Bat', 'Field') or re.search(r'ompleted|toss|sixes|Batter', x[5], re.I): continue
    e = EV.get(str(x[1])) or {}; ini = iso(e.get('gst') or e.get('startTime')); t = OPS.get(x[4]) or []
    if not ini or not t: continue
    n += 1; i, inv = busca(x[8][0], x[8][1], ini, bool(re.search('women|wpl|wbbl|wncl', x[2], re.I)))
    if i is None: continue
    o = [(z[0], (z[4] if z[3] == 'BUY' else 1 - z[4]), z[1] if z[3] == 'BUY' else 1 - z[1], z[1] * z[2]) for z in t if z[4] in (0, 1)]
    F.append(dict(f='poly', id=i, ini=ini, res=[x[9][0], x[9][1]][::-1] if inv else x[9][:2], ops=sorted((a, (1 - s) if inv else s, p, u) for a, s, p, u in o)))
print('Polymarket mercados', n, 'emparejados', len(F)); k0 = len(F)
MES = {m: i + 1 for i, m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split())}; K = {}
for m in json.load(gzip.open(f'{DM}/al/r/sondeo/kalshi_KXODIMATCH.json.gz', 'rt')): K.setdefault(m['event_ticker'], []).append(m)
sin = []
for ev, ms in K.items():
    q = re.search(r'-(\d\d)([A-Z]{3})(\d\d)(\d\d)(\d\d)', ev); ms = [m for m in ms if m['yes_sub_title'] and not re.search('tie|draw', m['yes_sub_title'], re.I)]
    if not q or len(ms) != 2: sin.append((ev, len(ms))); continue
    ini = dt.datetime(2000 + int(q[1]), MES[q[2]], int(q[3]), int(q[4]), int(q[5]), tzinfo=ZoneInfo('America/New_York')).timestamp()
    i, inv = busca(ms[0]['yes_sub_title'], ms[1]['yes_sub_title'], ini)
    if i is None: sin.append((ms[0]['yes_sub_title'], ms[1]['yes_sub_title'], ev)); continue
    o = []
    for s, m in enumerate(ms):
        for t, p, c, tk in m['trades']: p = float(p) / 100; o.append((iso(t), s if tk == 'yes' else 1 - s, p if tk == 'yes' else 1 - p, p * float(c)))
    r = [{'yes': 1., 'no': 0.}.get(m['result'], np.nan) for m in ms]
    F.append(dict(f='kalshi', id=i, ini=ini, res=r[::-1] if inv else r, ops=sorted((a, (1 - s) if inv else s, p, u) for a, s, p, u in o)))
print('Kalshi eventos', len(K), 'emparejados', len(F) - k0, 'sin', len(sin), sin[:25])
F = pd.DataFrame(F); F = F.merge(A, on='id', suffixes=('_m', '')); F['w1r'] = np.where(F.gan.fillna(F.elim) == F.eq1, 1., np.where(F.gan.fillna(F.elim) == F.eq2, 0., np.nan))
F['r1m'] = [x[0] for x in F.res_m]; k = F.w1r.notna() & F.r1m.isin([0, 1]); print('resultado coherente', (F.r1m == F.w1r)[k].mean(), F.groupby(['f', 'fmt', 'g']).size().to_dict())
F['malo'] = k & (F.r1m != F.w1r); F.to_pickle(OUT)
