"""Tabla única por partido (resultado, líneas, sede, tiempo, estadísticas). Uso: base.py <dir espn> <lin.pkl> <dir tiempo> <sedes.json> <viento.json> <salida.pkl>"""
import sys, os, glob, gzip, json, warnings, numpy as np, pandas as pd
warnings.simplefilter('ignore', RuntimeWarning)
DE, LP, DT, SF, VF, OUT = sys.argv[1:7]
G = pd.read_pickle(LP); V = json.load(open(SF)) if os.path.exists(SF) else {}; W9 = json.load(open(VF)) if os.path.exists(VF) else {}
num = lambda x: pd.to_numeric(x, errors='coerce')
def dec(a):
    try: a = float(a)
    except (TypeError, ValueError): return np.nan
    return 1 + a / 100 if a >= 100 else 1 + 100 / -a if a <= -100 else np.nan
def f(x, k=0):
    try: return float(str(x).split('-' if '-' in str(x).lstrip('-') else '/')[k])
    except (ValueError, IndexError): return np.nan
R = []
for fn in sorted(glob.glob(DE + '/*.jsonl.gz')):
    y = int(os.path.basename(fn)[:4]); tf = f'{DT}/{y}.json.gz'; T = json.load(gzip.open(tf, 'rt')) if os.path.exists(tf) else {}; tf = f'{DT}/fcs_{y}.json.gz'; T.update(json.load(gzip.open(tf, 'rt')) if os.path.exists(tf) else {})
    for l in gzip.open(fn, 'rt'):
        x = json.loads(l); h, a = x['eq'].get('home'), x['eq'].get('away')
        if not h or not a or h['pts'] is None or a['pts'] is None: continue
        r = dict(gid=int(x['id']), temp=y, t=x['fecha'], tipo=x['tipo'], sem=x['sem'], nota=x['nota'], neu=bool(x['neutral']), conf=bool(x['conf']), sid=x['sede'].get('id'), sede=x['sede'].get('nom'), est=x['sede'].get('estado'), cesped=x['sede'].get('cesped'), publico=x['publico'],
                 h=h['id'], a=a['id'], noml=h['nom'], nomv=a['nom'], ph=float(h['pts']), pa=float(a['pts']), ot=len(h['lin']) > 4, ndr=x['ndr'], npl=x['npl'], hconf=h['conf'], aconf=a['conf'])
        for s, k in (('home', 'h'), ('away', 'a')):
            b = x['box'].get(s) or {}; r[k + 'rush'] = f(b.get('rushingAttempts')); r[k + 'pass'] = f(b.get('completionAttempts'), 1); r[k + 'yd'] = f(b.get('totalYards')); r[k + 'to'] = f(b.get('turnovers')); r[k + 'pen'] = f(b.get('totalPenaltiesYards'))
        P = [p for p in x['core'] or [] if 'Live' not in ((p.get('provider') or {}).get('name') or '') and (p.get('provider') or {}).get('name') not in ('accuscore', 'teamrankings', 'numberfire', 'consensus')]
        q = [p['overUnder'] for p in P if p.get('overUnder') and 25 <= p['overUnder'] <= 95]; s = [p['spread'] for p in P if p.get('spread') is not None and abs(p['spread']) < 70]
        r['ctot'] = np.median(q) if q else np.nan; r['chl'] = np.median(s) if s else np.nan
        dk = sorted([p for p in P if p['provider']['name'] in ('DraftKings', 'ESPN BET', 'Draft Kings') and p.get('overUnder')], key=lambda p: p['provider']['name'] != 'DraftKings')
        if dk:
            p = dk[0]; r.update(dtot=p['overUnder'], dqo=dec(p.get('overOdds')), dqu=dec(p.get('underOdds')), dqh=dec((p.get('homeTeamOdds') or {}).get('spreadOdds')), dqa=dec((p.get('awayTeamOdds') or {}).get('spreadOdds')), dhl=p.get('spread'))
            op = (p.get('open') or {}).get('total') or {}; r['otot'] = num((op.get('american') if isinstance(op, dict) else None)) if op else np.nan
        w = T.get(x['id']) or {}; g = lambda k: np.nanmean([z for z in w.get(k) or [] if z is not None] or [np.nan])
        r.update(v=g('WS10M') * 2.237, tc=g('T2M'), td=g('T2MDEW'), ll=g('PRECTOTCORR'), pr=g('PS')); om = w.get('om') or {}; r.update(raf=om.get('wind_gusts_10m'), vo=om.get('wind_speed_10m'), v=om.get('wind_speed_10m'), tc=om.get('temperature_2m'), td=om.get('dew_point_2m'), ll=om.get('precipitation'))
        z = W9.get(x['id'])
        if z and z.get('f') == 'previsto': r['raf'], r['vo'], r['v'], r['tc'] = z.get('r'), z.get('v'), z.get('v'), z.get('tc')
        v = V.get(x['sede'].get('id')) or {}; r.update(lat=v.get('lat'), lon=v.get('lon'), alt=v.get('alt'), tz=v.get('tz'), cub=v.get('cubierto'), aforo=v.get('aforo')); R.append(r)
D = pd.DataFrame(R).drop_duplicates('gid').join(G, on='gid'); D['t'] = pd.to_datetime(D.t, utc=True); D['pts'] = D.ph + D.pa
D['csv'] = D.tot.notna(); D['tot'] = D.tot.fillna(D.ctot); D['hl'] = D.hl.fillna(D.chl); D = D.sort_values(['t', 'gid']).reset_index(drop=True)
D.to_pickle(OUT); print(len(D), D.groupby('temp').agg(n=('gid', 'size'), tot=('tot', 'count'), csv=('csv', 'sum'), hl=('hl', 'count'), pase=('hpass', 'count'), dqu=('dqu', 'count'), otot=('otot', 'count') if 'otot' in D else ('gid', 'size'), v=('v', 'count'), td=('td', 'count'), raf=('raf', 'count'), lat=('lat', 'count')).to_string())
