import glob, gzip, json, math, sys, numpy as np, pandas as pd
from difflib import SequenceMatcher
H, L = sys.argv[1], sys.argv[2]
P = [json.loads(l) for f in sorted(glob.glob(H + '/*.jsonl.gz')) for l in gzip.open(f, 'rt')]
P = pd.DataFrame([x for x in P if x.get('terminado') and x.get('gl') is not None]); P['gid'] = P.id.str.split(':').str[1].astype(int)
P['t'] = pd.to_datetime(P.fecha, utc=True); P['temp'] = np.where(P.t.dt.month <= 6, P.t.dt.year - 1, P.t.dt.year)
Ld = pd.read_csv(L)
tot = Ld[(Ld.market_type == 'total') & (Ld.abbr == 'over')].groupby('game_id').lines.median().rename('linea')
sp = Ld[(Ld.market_type == 'spread') & Ld.lines.notna() & (Ld.lines < 0) & Ld.abbr.notna() & Ld.game_desc.notna()]; sp = sp.assign(abbr=sp.abbr.astype(str))
fav = sp.groupby('game_id').agg(fab=('abbr', lambda s: s.mode().iloc[0]), lin=('lines', 'median'), desc=('game_desc', 'first'))
def es_local(r):
    a, h = (r.desc.split('@') + [''])[:2]; s = lambda x, y: SequenceMatcher(None, x.lower().replace(' ', ''), y.lower().replace(' ', '')).ratio()
    return s(r.fab, h) >= s(r.fab, a)
fav['fav_local'] = [es_local(r) for r in fav.itertuples()]
P = P.join(tot, on='gid').join(fav[['lin', 'fav_local', 'desc']], on='gid')
P['hl'] = np.where(P.fav_local, P.lin, -P.lin)   # línea del local (negativa = local favorito)
P = P.sort_values('t').reset_index(drop=True)
ult = {}; dl = []; dv = []
for r in P.itertuples():
    dl.append((r.t - ult[r.local]).days if r.local in ult else 99); dv.append((r.t - ult[r.visitante]).days if r.visitante in ult else 99)
    ult[r.local] = ult[r.visitante] = r.t
P['dl'], P['dv'] = dl, dv
T_ = P.gl + P.gv; m = P.gl - P.gv + P.hl
P['p_u'] = np.where(P.linea.isna(), np.nan, np.where(T_ < P.linea, .909, np.where(T_ > P.linea, -1., 0.)))
P['p_o'] = np.where(P.linea.isna(), np.nan, np.where(T_ > P.linea, .909, np.where(T_ < P.linea, -1., 0.)))
P['p_h'] = np.where(P.hl.isna(), np.nan, np.where(m > 0, .909, np.where(m < 0, -1., 0.))); P['p_a'] = np.where(P.hl.isna(), np.nan, np.where(m < 0, .909, np.where(m > 0, -1., 0.)))
print('NCAAF', len(P), 'partidos · con total', P.linea.notna().sum(), '· con hándicap', P.hl.notna().sum(), '· temporadas', P.temp.min(), '-', P.temp.max())
T = [P.temp.between(2014, 2017).values, P.temp.between(2018, 2020).values, (P.temp >= 2021).values]
def zr(x):
    x = x[~np.isnan(x)]; n = len(x)
    if n < 50: return n, float('nan'), 0.
    return n, 100 * x.mean(), x.mean() / x.std(ddof=1) * math.sqrt(n)
APR = []; NF = 0
def fam(nom, vs, col):
    global NF; NF += 1; fil = [(et, *[zr(P[col].values[mm.fillna(False).values & t]) for t in T]) for et, mm in vs]
    for et, a, b, c in fil: print(f'   {nom:38s} {et:22s} entreno {a[1]:+6.1f}% n{a[0]:5d} z{a[2]:+.2f} | elegir {b[1]:+6.1f}% n{b[0]:4d} z{b[2]:+.2f} | CIEGO {c[1]:+6.1f}% n{c[0]:4d} z{c[2]:+.2f}')
    ok = [x for x in fil if x[1][2] > 1 and x[2][2] > 1]
    if ok:
        et, a, b, c = max(ok, key=lambda x: x[2][2]); ap = c[1] > 0 and c[2] > 1.65
        print(('✅ APRUEBA ' if ap else '✗ falla a ciegas ') + f'{nom} «{et}»: CIEGO {c[1]:+.1f}% (n {c[0]}, z {c[2]:+.2f})')
        if ap: APR.append((nom, et, round(c[1], 1), c[0]))
has = lambda pat: P.local.str.contains(pat) | P.visitante.str.contains(pat)
TO = 'Army Black Knights|Navy Midshipmen|Air Force Falcons'
fam('triple opción → menos', [('juega una academia', has(TO)), ('academia vs academia', P.local.str.contains(TO) & P.visitante.str.contains(TO)), ('academia y total ≥45', has(TO) & (P.linea >= 45))], 'p_u')
fam('triple opción → no favorito', [('academia favorita → rival', has(TO))], 'p_a')
ALT = 'Air Force Falcons|Wyoming Cowboys|Colorado State Rams|Colorado Buffaloes|New Mexico Lobos|Utah State Aggies|Utah Utes|BYU Cougars|Nevada Wolf Pack|Boise State'
fam('altitud: local de altura cubre', [('todos', P.local.str.contains(ALT)), ('no favorito', P.local.str.contains(ALT) & (P.hl > 0))], 'p_h')
fam('altitud: menos/más', [('local de altura → menos', P.local.str.contains(ALT))], 'p_u')
fam('altitud: más', [('local de altura → más', P.local.str.contains(ALT))], 'p_o')
for c, l in ((5, 7), (6, 8), (5, 12)):
    fam(f'descanso: visitante ≤{c}d, local ≥{l}d → local', [('sí', (P.dv <= c) & (P.dl >= l) & (P.dl < 60))], 'p_h')
    fam(f'descanso: local ≤{c}d, visitante ≥{l}d → visitante', [('sí', (P.dl <= c) & (P.dv >= l) & (P.dv < 60))], 'p_a')
fam('entre semana (lun-jue) → menos', [('martes-jueves', P.t.dt.tz_convert('America/New_York').dt.weekday.isin([1, 2, 3]))], 'p_u')
fam('entre semana → más', [('martes-jueves', P.t.dt.tz_convert('America/New_York').dt.weekday.isin([1, 2, 3]))], 'p_o')
fam('gran favorito → no favorito', [(f'local favorito por ≥{u}', P.hl <= -u) for u in (21, 28, 35)], 'p_a')
fam('gran favorito visitante → local', [(f'visitante favorito por ≥{u}', P.hl >= u) for u in (14, 21, 28)], 'p_h')
fam('total extremo → menos', [(f'total ≥{u}', P.linea >= u) for u in (65, 70, 75)], 'p_u')
fam('total bajo → más', [(f'total ≤{u}', P.linea <= u) for u in (40, 42, 44)], 'p_o')
fam('bowls → no favorito', [('postemporada', P.t.dt.month.isin([12, 1]) & (P.t.dt.day >= 14) | (P.t.dt.month == 1))], 'p_a')
fam('bowls → menos', [('postemporada', P.t.dt.month.isin([12, 1]) & (P.t.dt.day >= 14) | (P.t.dt.month == 1))], 'p_u')
fam('semana 0-1 → menos', [('agosto/1ª semana', (P.t.dt.month == 8) | ((P.t.dt.month == 9) & (P.t.dt.day <= 3)))], 'p_u')
fam('noviembre tarde → menos', [('nov ≥15', (P.t.dt.month == 11) & (P.t.dt.day >= 15))], 'p_u')
fam('partido nocturno → más', [('saque ≥19 h ET', P.t.dt.tz_convert('America/New_York').dt.hour >= 19)], 'p_o')
fam('partido nocturno → menos', [('saque ≥19 h ET', P.t.dt.tz_convert('America/New_York').dt.hour >= 19)], 'p_u')
fam('mediodía → menos', [('saque ≤12 h ET', P.t.dt.tz_convert('America/New_York').dt.hour <= 12)], 'p_u')
print('familias', NF, '· APRUEBAN:', APR or 'ninguna')
