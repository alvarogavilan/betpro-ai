"""Partidos de Kalshi (series …GAME) con precio comprable previo por equipo. Uso: python3 kalshi_base.py <dir> <salida.pkl> [patrón]
Comprar a X: tomador de «sí» en el mercado de X a p, o tomador de «no» en el del rival a yes_price q (→ 1−q)."""
import sys, os, gzip, json, glob, re, pickle, collections, calendar, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
DD, OUT = sys.argv[1:3]; PAT = re.compile(sys.argv[3] if len(sys.argv) > 3 else r'GAME')
V = {'cierre': (6 * 3600, 600), 't60': (12 * 3600, 3600), 'pronto': (48 * 3600, 20 * 3600)}
os.environ.setdefault('X', ''); src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'descarga.py')).read()
ns = {}; exec('import re, time, calendar\n' + src[src.index('def ts(s)'):src.index('RX = re.compile')], ns); ts, inicio = ns['ts'], ns['inicio_ticker']


def dol(x):
    try: v = float(x); return v / 100 if v > 1 else v
    except Exception: return None


R = []; C = collections.Counter()
for f in sorted(glob.glob(f'{DD}/kalshi_KX*.jsonl.gz')):
    s = os.path.basename(f)[7:].split('.')[0]
    if not PAT.search(s): continue
    ev = collections.defaultdict(list)
    for l in gzip.open(f, 'rt'): m = json.loads(l); ev[m['event_ticker']].append(m)
    for e, ms in ev.items():
        ms = [m for m in ms if not re.search(r'TIE|DRAW', m['ticker'].rsplit('-', 1)[-1])]
        if len(ms) != 2 or any(m['result'] not in ('yes', 'no') for m in ms): C[(s, 'raro')] += 1; continue
        gi = inicio(e); org = 'ticker'
        if gi is None:                                                                # comprobado con el ticker: occurrence/expected_expiration = inicio + 3 h exactas
            gi = ts(ms[0].get('occurrence_datetime')) or ts(ms[0].get('expected_expiration_time')); org = 'occ'; gi = gi - 3 * 3600 if gi else None
        if gi is None: C[(s, 'sin hora')] += 1; continue
        cola = re.sub(r'^\d\d[A-Z]{3}\d\d(\d{4})?', '', e.split('-', 1)[1]); cod = [m['ticker'].rsplit('-', 1)[-1] for m in ms]
        if not cola.startswith(cod[0]): ms, cod = ms[::-1], cod[::-1]                 # orden del ticker: equipo 0 y equipo 1
        p = {k: [None, None] for k in V}; vp = 0
        for i, m in enumerate(ms):
            for t, y, c, side in m['tr']:
                t = ts(t); y = dol(y)
                if t is None or y is None or not 0 < y < 1: continue
                d = gi - t
                if d < 600: continue
                vp += float(c or 0) * y; j, x = (i, y) if side == 'yes' else (1 - i, 1 - y)
                for k, (hi, lo) in V.items():
                    if lo <= d <= hi and (p[k][j] is None or d <= p[k][j][0]): p[k][j] = (d, x)
        R.append(dict(serie=s, ev=e, t=ms[0]['title'], cod=cod, nom=[m.get('yes_sub_title') for m in ms], gi=gi, org=org, occ=ts(ms[0].get('occurrence_datetime')), exp=ts(ms[0].get('expected_expiration_time')), cie=ts(ms[0]['close_time']), res=[float(m['result'] == 'yes') for m in ms], p=p, vpre=vp, fecha=e.split('-', 1)[1][:7]))
R.sort(key=lambda r: r['gi']); pickle.dump(R, open(OUT, 'wb'))
T = collections.defaultdict(lambda: [0, 0, 0, 0, []])
for r in R:
    t = T[r['serie']]; t[0] += 1; t[1] += any(r['p']['cierre']); t[2] += r['org'] == 'ticker'; t[3] += r['res'][1]; t[4].append((r['cie'] - r['gi']) / 3600)
for s, t in T.items(): print(f'{s:22s} partidos {t[0]} con precio {t[1]} hora en ticker {t[2]} gana el 2.º {t[3] / t[0]:.2f} · cierre−inicio mediana {sorted(t[4])[len(t[4]) // 2]:.1f} h')
print('fuera', dict(C.most_common(12)))
