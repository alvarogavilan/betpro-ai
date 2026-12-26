"""Tablas NBA y WNBA: un partido por fila con línea de cierre. NBA: SBR (1,909 supuesto) hasta 2016-17, ESPN core con cuota real desde 2017-18.
Uso: python3 base.py <dir espn nba> <dir espn wnba> <dir sbr_html> <salida.pkl>"""
import sys, os, glob, gzip, json, warnings, numpy as np, pandas as pd
warnings.filterwarnings('ignore'); sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sobrerreaccion'))
import datos as SB
DN, DW, DS, OUT = sys.argv[1:5]
num = SB.num
dec = lambda a: np.nan if a != a or a == 0 else (1 + 100 / abs(a) if a < 0 else 1 + a / 100)
FUERA = ('live', 'accuscore', 'numberfire', 'teamrankings', 'consensus')


def amer(x):
    try: return float(str((x or {}).get('american')).replace('EVEN', '100').replace('+', ''))
    except Exception: return np.nan


def par(s):
    try: a, b = str(s).split('-'); return float(a), float(b)
    except Exception: return np.nan, np.nan


def linea(r):
    """primera casa (sin directo ni pronosticadores): total, hándicap local, cuotas de cierre y total de apertura"""
    for it in (r.get('core') or []) + (r.get('pc') or []):
        n = str((it.get('provider') or {}).get('name')).lower()
        if any(x in n for x in FUERA): continue
        to = num(it.get('overUnder'))
        if to != to: continue
        cl, op = it.get('close') or {}, it.get('open') or {}; h, a = it.get('homeTeamOdds') or {}, it.get('awayTeamOdds') or {}
        t2 = amer(cl.get('total')); to = t2 if t2 == t2 else to
        sp = amer((h.get('close') or {}).get('pointSpread')); sp = sp if sp == sp else num(it.get('spread'))
        f = lambda x, y: x if x == x else y
        return dict(to=to, sp=sp, qo=dec(f(amer(cl.get('over')), num(it.get('overOdds')))), qu=dec(f(amer(cl.get('under')), num(it.get('underOdds')))),
                    qh=dec(f(amer((h.get('close') or {}).get('spread')), num(h.get('spreadOdds')))), qa=dec(f(amer((a.get('close') or {}).get('spread')), num(a.get('spreadOdds')))),
                    too=amer(op.get('total')), casa=(it.get('provider') or {}).get('name'))
    return {}


def carga(pat, tipos):
    R = []
    for f in sorted(glob.glob(pat)):
        for l in gzip.open(f, 'rt'):
            r = json.loads(l); e = r['eq']
            if r.get('tipo') not in tipos or 'home' not in e or 'away' not in e or not r.get('fecha'): continue
            ph, pa = num(e['home']['pts']), num(e['away']['pts'])
            if not ph + pa > 90: continue
            b = r.get('box') or {}; bh, ba = b.get('home') or {}, b.get('away') or {}; s = r.get('sede') or {}
            d = dict(id=r['id'], t=pd.Timestamp(r['fecha']), tipo=r['tipo'], temp=r['temp'], neu=bool(r.get('neutral')), sede=s.get('id') or s.get('nom'), nom=s.get('nom'), ciu=s.get('ciudad'), est=s.get('estado'),
                     h=e['home']['id'], a=e['away']['id'], hn=e['home']['nom'], an=e['away']['nom'], ph=ph, pa=pa, nper=len(e['home'].get('lin') or []), refs=[o['n'] for o in r.get('ofic') or [] if o.get('n')], pub=r.get('publico'))
            for k, x in (('h', bh), ('a', ba)):
                d['ftm_' + k], d['fta_' + k] = par(x.get('freeThrowsMade-freeThrowsAttempted')); d['tm_' + k], d['ta_' + k] = par(x.get('threePointFieldGoalsMade-threePointFieldGoalsAttempted')); d['fou_' + k] = num(x.get('fouls'))
            d.update(linea(r)); R.append(d)
    D = pd.DataFrame(R).drop_duplicates('id'); D['t'] = pd.to_datetime(D.t, utc=True)
    D['fecha'] = D.t.dt.tz_convert('America/New_York').dt.tz_localize(None).dt.normalize(); D['pts'] = D.ph + D.pa
    return D.sort_values(['fecha', 't']).reset_index(drop=True)


N = carga(DN + '/nbaest__espn_nba_*.jsonl.gz', (1, 2, 3, 5)); W = carga(DW + '/nbaest__espn_wnba_*.jsonl.gz', (1, 2, 3))
S = SB.sbr_spread(DS, 'nba', ['1st', '2nd', '3rd', '4th']); S = S if isinstance(S, pd.DataFrame) else pd.DataFrame(S)
k = lambda f, a, b: f.dt.strftime('%Y%m%d') + '_' + a.astype(int).astype(str) + '_' + b.astype(int).astype(str)
S['k'] = k(S.fecha, S.pl, S.pv); S = S.drop_duplicates('k', keep=False).set_index('k'); N['k'] = k(N.fecha, N.ph, N.pa); m = N.k.isin(S.index) & (N.tipo != 1)
for c, o in (('s_to', 'to_c'), ('s_sp', 'sp_c'), ('s_too', 'to_o'), ('s_spo', 'sp_o')): N.loc[m, c] = S.loc[N.k[m], o].values
print('NBA con SBR', m.sum(), '· con ESPN', N.to.notna().sum(), '· las dos', (m & N.to.notna()).sum()); q = N[m & N.to.notna()]
print('diferencia ESPN − SBR en el cierre por temporada', (q.to - q.s_to).groupby(q.temp).agg(['mean', 'std', lambda x: (x.abs() > 3).mean()]).round(2).to_string())
v = N.to.isna() & N.s_to.notna(); N['src'] = np.where(N.to.notna(), 'espn', np.where(v, 'sbr', '')); N.loc[v, 'to'] = N.s_to[v]; N.loc[v, 'sp'] = N.s_sp[v]; N['too'] = N.too.fillna(N.s_too)
for D, lo, hi in ((N, 160, 275), (W, 120, 210)):
    D.loc[~D.to.between(lo, hi), ['to', 'sp']] = np.nan
    for c in ('qo', 'qu', 'qh', 'qa'): D[c] = D[c].where(D[c].between(1.7, 2.2), 1.909)
    print(len(D), 'con línea', D.to.notna().sum(), 'residuo medio y desviación', (D.pts - D.to).agg(['mean', 'std']).round(2).to_dict(), 'cuota media', D.qu[D.to.notna()].mean().round(3), 'casas', D.casa.value_counts().to_dict())
pd.to_pickle(dict(nba=N, wnba=W), OUT)
