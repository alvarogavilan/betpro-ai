"""Cricket · efecto físico del tiempo (sin cuotas), cricsheet 2002-2026 + NASA POWER diario en la sede.
1) Lluvia del día → partido sin resultado / D/L (overs limitados) y empate en Test (lluvia acumulada en los 5 días).
2) Nubes/humedad (swing) → wickets y carreras del powerplay de la 1.ª entrada (frente a la media de formato y año).
Uso: python3 cricket_fisico.py <dir datos cricket>"""
import sys, os, json, gzip, datetime as dt
import pandas as pd, numpy as np
D = sys.argv[1]
c = pd.read_csv(os.path.join(D, 'cric.csv'))
geo = json.load(open(os.path.join(D, 'cric_geo.json')))
pw = json.load(gzip.open(os.path.join(D, 'cric_power.json.gz'), 'rt'))
K = lambda la, lo: f'{round(la * 4) / 4},{round(lo * 4) / 4}'


def tiempo(r):
    ciu = r.ciudad if isinstance(r.ciudad, str) else str(r.sede).split(',')[-1].strip()
    g = geo.get(ciu)
    if not g:
        return [np.nan] * 5
    p = pw.get(K(g[0], g[1]))
    if not p:
        return [np.nan] * 5
    d0 = dt.date.fromisoformat(r.fecha); d1 = dt.date.fromisoformat(r.fecha_fin)
    ds = [(d0 + dt.timedelta(days=i)).strftime('%Y%m%d') for i in range((d1 - d0).days + 1)]
    v = lambda var: [p.get(var, {}).get(x) for x in ds]
    pr = [x for x in v('PRECTOTCORR') if x is not None]
    nub = p.get('CLOUD_AMT', {}).get(ds[0]); hr = p.get('RH2M', {}).get(ds[0])
    return [sum(pr) if pr else np.nan, max(pr) if pr else np.nan, pr[0] if pr else np.nan, nub, hr]


c[['lluvia_tot', 'lluvia_max', 'lluvia_d1', 'nubes', 'hr']] = [tiempo(r) for r in c.itertuples()]
c.to_csv(os.path.join(D, 'cric_tiempo.csv'), index=False)
c = c[c.lluvia_tot.notna()].copy()
print('partidos con tiempo', len(c), 'de', len(pd.read_csv(os.path.join(D, 'cric.csv'))))
lo = c[c.tipo.isin(['T20', 'IT20', 'ODI', 'ODM'])].copy()
lo['sinres'] = (lo.resultado == 'no result').astype(int); lo['dl'] = (lo.metodo == 'D/L').astype(int)
lo['b'] = pd.cut(lo.lluvia_d1, [-1, 0.5, 2, 5, 10, 20, 999], labels=['<0,5', '0,5-2', '2-5', '5-10', '10-20', '≥20'])
print('\n1) Overs limitados: lluvia del día (mm, NASA POWER) → sin resultado y D/L')
print(lo.groupby('b', observed=True).agg(n=('id', 'size'), sin_resultado=('sinres', 'mean'), dl=('dl', 'mean')).round(3).to_string())
t = c[c.tipo.isin(['Test', 'MDM'])].copy(); t['empate'] = (t.resultado == 'draw').astype(int)
t['b'] = pd.cut(t.lluvia_tot, [-1, 2, 5, 10, 20, 40, 999], labels=['<2', '2-5', '5-10', '10-20', '20-40', '≥40'])
for tipo, g in t.groupby('tipo'):
    print(f'\n1b) {tipo}: lluvia acumulada del partido → empate')
    print(g.groupby('b', observed=True).agg(n=('id', 'size'), empate=('empate', 'mean'), dias=('ndias', 'mean')).round(3).to_string())
# swing: residuo de wickets del powerplay de la 1.ª entrada frente a la media del formato y año; solo powerplay completo
c['anio'] = c.fecha.str[:4]
pp = c[c.pp_b1 > 0].copy()
pp = pp[pp.apply(lambda r: r.pp_b1 >= {'T20': 36, 'IT20': 36, 'ODI': 60, 'ODM': 60, 'Test': 120, 'MDM': 120}[r.tipo], axis=1)]
pp['fmt'] = pp.tipo.map({'T20': 'T20', 'IT20': 'T20', 'ODI': 'ODI', 'ODM': 'ODI', 'Test': 'Test', 'MDM': 'Test'})
for v in ('pp_w1', 'pp_r1'):
    pp[v + '_res'] = pp[v] - pp.groupby(['fmt', 'anio'])[v].transform('mean')
print('\n2) Swing: nubes (%) y humedad (%) del día → wickets y carreras del powerplay de la 1.ª entrada (residuo vs media formato-año)')
for f, g in pp.groupby('fmt'):
    g = g[g.nubes.notna()]
    g['bn'] = pd.qcut(g.nubes, 5, duplicates='drop'); g['bh'] = pd.qcut(g.hr, 5, duplicates='drop')
    print(f'\n {f} (n {len(g)})')
    print(g.groupby('bn', observed=True).agg(n=('id', 'size'), wk=('pp_w1_res', 'mean'), carreras=('pp_r1_res', 'mean')).round(2).to_string())
    print(g.groupby('bh', observed=True).agg(n=('id', 'size'), wk=('pp_w1_res', 'mean'), carreras=('pp_r1_res', 'mean')).round(2).to_string())
    for v in ('pp_w1_res', 'pp_r1_res'):
        x = g.nubes; y = g[v]; b = np.polyfit(x, y, 1)[0]; r = np.corrcoef(x, y)[0, 1]
        print(f'   {v}: pendiente por 10 pp de nubes {b * 10:+.3f}  r {r:+.3f}  z≈{r * np.sqrt(len(g)):+.1f}')
