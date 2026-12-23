"""Tenis a fondo · construye la base única de partidos de Polymarket (operaciones reales del tomador) con nivel, superficie y jugadores.
Entradas: tenis_ops.jsonl.gz (release directo-mundial), poly_pre.jsonl.gz y poly_itf.jsonl.gz (release tenis-fondo), biblioteca_datos/tenis.
Uso: python3 -I base.py <dir_datos> <repo> <salida.pkl>"""
import sys, os, gzip, json, re, unicodedata, pickle, time
from collections import Counter, defaultdict
import numpy as np, pandas as pd
D, REPO, OUT = sys.argv[1:4]
B = os.path.join(REPO, 'biblioteca_datos', 'tenis')
def nn(s): return re.sub(r'[^a-z0-9 ]', ' ', unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()).strip()
def limpio_torneo(t):
    t = nn(t); t = re.sub(r'\b(qualification|qualifying|qualifiers|doubles|juniors|girls|boys|men s|women s|mens|womens|atp|wta|itf|men|women|challenger|clay|hard|grass|singles|open|cup)\b', ' ', t)
    return re.sub(r'\s+', ' ', re.sub(r'\b\d+\b', ' ', t)).strip()
E = {}
def carga(f, prio):
    p = os.path.join(D, f)
    if not os.path.exists(p): print('falta', f); return
    n = 0
    for l in gzip.open(p, 'rt'):
        e = json.loads(l); k = e['id']; n += 1
        x = E.get(k)
        if x is None: x = E[k] = dict(id=k, dep=e['dep'], titulo=e['titulo'], slug=e['slug'], ini=e['inicio'], M={})
        for c in ('marcador', 'periodo', 'fin'):
            if e.get(c): x[c] = e[c]
        for m in e['mercados']:
            y = x['M'].get(m['cond'])
            ops = np.array(m['ops'], dtype=np.float32).reshape(-1, 4) if m['ops'] else np.zeros((0, 4), np.float32)
            if y is None: x['M'][m['cond']] = dict(tipo=m['tipo'] or 'moneyline', linea=m['linea'], lados=m['lados'], final=m['final'], ops=ops, vol=m.get('vol'), preg=m['pregunta'], fee=m.get('fee'), fee_s=m.get('fee_s'), creado=m.get('creado'))
            else:
                # el fichero «pre» cubre −2.880…−60 y «ops» −60…+360: se concatenan sin solape
                if len(ops) and len(y['ops']): y['ops'] = np.concatenate([ops[ops[:, 0] < y['ops'][:, 0].min()], y['ops']])
                elif len(ops): y['ops'] = ops
                for c in ('fee', 'fee_s', 'creado'):
                    if m.get(c) is not None: y[c] = m[c]
    print(f, n, 'eventos ·', len(E))
carga('tenis_ops.jsonl.gz', 0); carga('poly_pre.jsonl.gz', 1); carga('poly_itf.jsonl.gz', 2)
# ---- nivel, superficie, pista cubierta y ronda con el índice de Live Tennis API (CC BY-NC 4.0)
lt = pd.read_parquet(os.path.join(B, 'livetennis_partidos_2023_2026.parquet'))
lt['dia'] = pd.to_datetime(lt.scheduled_time_utc.astype(str), errors='coerce', utc=True); lt = lt[lt.dia >= '2024-01-01']
lt['tk'] = lt.tier_key.astype(str).str.replace('_inferred', ''); lt['tn'] = lt.tournament.map(limpio_torneo); lt['dd'] = (lt.dia.dt.tz_localize(None) - pd.Timestamp('1970-01-01')).dt.days
IDX = defaultdict(lambda: defaultdict(Counter))
for tn, tk, s, ind, sem in zip(lt.tn, lt.tk, lt.surface.fillna(''), lt.indoor.fillna(False), lt.dd):
    for w in set(tn.split()):
        if len(w) > 3: IDX[sem // 7][w][(tk, s, bool(ind) if ind is not None and ind == ind else None)] += 1
GS = re.compile(r'australian open|roland garros|wimbledon|us open|french open', re.I)
GRANDES = {'internazionali bnl d italia', 'bnp paribas', 'bnp paribas nordic', 'erste bank', 'swiss indoors basel', 'lexus eastbourne', 'hsbc championships', 'libema', 'asb classic'}
HOMB = {'265', '281'}; MUJ = {'266', '282'}
R = []; cn = Counter()
for e in E.values():
    t = e['titulo'] or ''; pre, _, vs = t.partition(':')
    if not vs: pre, vs = '', t
    e['torneo'] = pre.strip(); q = 'ualif' in pre; dob = 'oubles' in pre or '/' in vs; jr = 'unior' in pre
    ml = [m for m in e['M'].values() if m['tipo'] == 'moneyline']
    if len(ml) != 1: cn['sin ganador único'] += 1; continue
    e['ml'] = ml[0]; e['jug'] = [nn(x) for x in (vs.split(' vs ') if ' vs ' in vs else vs.split(' vs. '))][:2]
    if len(e['jug']) != 2: cn['título raro'] += 1; continue
    dep = e['dep']; tn = limpio_torneo(pre); sem = int(e['ini'] // 86400) // 7
    c = Counter()
    for w in tn.split():
        if len(w) > 3:
            for ds in (-1, 0, 1): c.update(IDX[sem + ds].get(w, {}))
    quiere = HOMB if dep == 'atp' or 'men' in dep and 'wo' not in dep else MUJ
    fam = {'atp': {'265', '281'}, 'wta': {'266', '282'}}.get(dep)
    if 'itf' in dep: fam = {'270', '271'}
    if fam: c2 = Counter({k: v for k, v in c.items() if k[0] in fam})
    else: c2 = c
    tk, sup, ind = (c2 or c).most_common(1)[0][0] if (c2 or c) else (None, None, None)
    if GS.search(pre): niv = 'gs'
    elif 'itf' in dep: niv = 'itf_w' if re.search(r'\bW\d|wom|itfw|itf-w', pre + ' ' + dep, re.I) else 'itf_m'
    elif dep in ('daviscup',) or 'cup' in dep: niv = 'equipos'
    elif tk == '281': niv = 'ch_atp'
    elif tk == '282': niv = 'wta125'
    elif tk == '265': niv = 'atp'
    elif tk == '266': niv = 'wta'
    else: niv = dep + '_?'
    e.update(nivel=niv, clasif=q, dobles=dob, junior=jr, sup=(sup or '').lower() or None, cub=ind, sexo='F' if dep == 'wta' or niv in ('itf_w', 'wta125') or 'WTA' in pre or "omen" in pre or 'Girls' in pre else 'M', tk=tk)
    try: f = [float(x) for x in e['ml']['final']]
    except Exception: f = []
    e['gana'] = 0 if len(f) == 2 and f[0] > .98 else 1 if len(f) == 2 and f[1] > .98 else None
    e['nulo'] = len(f) == 2 and abs(f[0] - .5) < .02
    R.append(e)
R.sort(key=lambda e: e['ini'])
print(cn, len(R)); print(pd.crosstab(pd.Series([e['nivel'] for e in R]), pd.Series([str(e['sup']) for e in R]))); print('clasif', sum(e['clasif'] for e in R), 'dobles', sum(e['dobles'] for e in R), 'junior', sum(e['junior'] for e in R), 'nulos', sum(e['nulo'] for e in R))
print('sin nivel', Counter(e['torneo'] for e in R if e['nivel'].endswith('?')).most_common(60)); print('cubierta', Counter(str(e['cub']) for e in R))
pickle.dump(R, open(OUT, 'wb'), protocol=4)
