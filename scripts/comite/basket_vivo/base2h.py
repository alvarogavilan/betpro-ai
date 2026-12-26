"""Une línea de 2.ª parte (SBR) con las estadísticas de la 1.ª parte (extrae.py). Uso: python3 -I base2h.py <dir_t> <dir_xlsx> <dir_html> <ncaab.pkl> <dir_espn_nba> <salida>"""
import sys, os, re, glob, gzip, json, html as H
import numpy as np, pandas as pd
DT, DX, DH, PK, DN, OUT = sys.argv[1:7]
ST = ['fga', 'fgm', 'tpa', 'tpm', 'fta', 'ftm', 'ore', 'dre', 'tov', 'pf', 'pts']
def n(x):
    s = str(x).strip().lower().replace('½', '.5')
    if s in ('pk', "pk'", 'p'): return 0.
    try: return float(s)
    except Exception: return np.nan
def filas(f):
    if f.endswith('x'): d = pd.read_excel(f); return d
    r = [[H.unescape(re.sub(r'<[^>]+>', '', x)).strip() for x in re.findall(r'<td[^>]*>(.*?)</td>', q, re.S)] for q in re.findall(r'<tr>(.*?)</tr>', open(f, encoding='utf-8', errors='ignore').read(), re.S)]
    return pd.DataFrame([x for x in r[1:] if len(x) == len(r[0])], columns=r[0])
def lee(f, lg):
    y = int(re.search(r'(\d{4})', os.path.basename(f)).group(1)); d = filas(f); d = d[d['VH'].isin(['V', 'H', 'N'])].reset_index(drop=True)
    v, h = d.iloc[0::2].reset_index(drop=True), d.iloc[1::2].reset_index(drop=True); k = min(len(v), len(h)); v, h = v[:k], h[:k]; o = pd.DataFrame(dict(vt=v['Team'], ht=h['Team'], neu=(v['VH'] == 'N')))
    for a, x in (('v', v), ('h', h)):
        o[a + '1'] = x['1st'].map(n) if lg == 'm' else x['1st'].map(n) + x['2nd'].map(n); o[a + 'f'] = x['Final'].map(n); o[a + 'c'] = x['Close'].map(n); o[a + '2'] = x['2H'].map(n)
    md = pd.to_numeric(v['Date'], errors='coerce')
    def fe(m):
        try:
            m = int(m); return pd.Timestamp(y if m >= (800 if not (lg == 'n' and y == 2020) else 1100) else y + 1, m // 100, m % 100)
        except Exception: return pd.NaT
    o['fecha'] = md.map(fe)
    if lg == 'n' and y == 2019: o['fecha'] = [pd.Timestamp(2020, int(m) // 100, int(m) % 100) if i > 900 and 700 <= m < 1100 else g for i, (m, g) in enumerate(zip(md, o.fecha))]   # burbuja
    o['temp'] = y; o['to'] = o[['vc', 'hc']].max(axis=1); s = o[['vc', 'hc']].min(axis=1); o['sp'] = np.where(o.hc < o.vc, -s, s)           # sp = hándicap local (− favorito)
    o['l2'] = o[['v2', 'h2']].max(axis=1); s = o[['v2', 'h2']].min(axis=1); o['s2'] = np.where(o.h2 < o.v2, -s, s); return o
def une(o, G):   # G: id, f (fecha), ph, pa ; unión por fecha (±1) y marcador final único
    R = []
    for dd in (0, 1, -1):
        g = G.assign(k=list(zip((G.f + pd.Timedelta(days=dd)).dt.strftime('%Y%m%d'), G.ph.astype(int), G.pa.astype(int)))); x = o.assign(k=list(zip(o.fecha.dt.strftime('%Y%m%d'), o.hf.fillna(-1).astype(int), o.vf.fillna(-1).astype(int))))
        R.append(x[~x.k.duplicated(keep=False)].reset_index().merge(g[~g.k.duplicated(keep=False)][['k', 'id']], on='k'))
    return pd.concat(R).drop_duplicates('index').drop_duplicates('id')
for lg, T in (('m', 40), ('n', 48)):
    fs = sorted(glob.glob(DX + '/ncaa-basketball-*.xlsx') if lg == 'm' else glob.glob(DH + '/nba-odds-*.html')); O = pd.concat([lee(f, lg) for f in fs], ignore_index=True); O = O[O.fecha.notna()]
    if lg == 'm':
        G = pd.read_pickle(PK)[['id', 'fecha', 'ph', 'pa', 'nper', 'neu', 'h', 'a']].dropna(subset=['ph', 'pa']).rename(columns={'fecha': 'f'}); G['id'] = G.id.astype(int); G['f'] = pd.to_datetime(G.f)
    else:
        G = []
        for f in sorted(glob.glob(DN + '/nbaest__espn_nba_*.jsonl.gz')):
            for l in gzip.open(f, 'rt'):
                r = json.loads(l); e = r['eq']
                try: G.append((int(r['id']), pd.Timestamp(r['fecha']).tz_convert('America/New_York').tz_localize(None).normalize(), float(e['home']['pts']), float(e['away']['pts']), len(e['home'].get('lin') or []), bool(r.get('neutral')), int(e['home']['id']), int(e['away']['id'])))
                except Exception: pass
        G = pd.DataFrame(G, columns=['id', 'f', 'ph', 'pa', 'nper', 'neu', 'h', 'a']).drop_duplicates('id'); G = G[G.ph + G.pa > 120]
    O['fecha'] = pd.to_datetime(O.fecha); U = une(O, G); print(lg, 'SBR', len(O), 'con línea 2H', O.l2.between(35, 140).sum(), 'unidos', len(U))
    B = []
    for f in sorted(glob.glob(f'{DT}/{lg}20*.npz')):
        z = np.load(f); m = T // 2; X = z['X']; d = pd.DataFrame(dict(id=z['ids'].astype(int), tid_h=z['h'], tid_a=z['a'], nj=z['n']))
        for j, l in enumerate('hv'):
            for i, s in enumerate(ST): d[f'{l}_{s}'] = X[:, m, j, i]; d[f'{l}_{s}2'] = X[:, T, j, i] - X[:, m, j, i]; d[f'{l}_{s}q'] = X[:, m // 2, j, i]
            d['mk_' + l] = z['M'][:, m, j]
        B.append(d)
    B = pd.concat(B).drop_duplicates('id'); U = U.drop(columns=['neu', 'k', 'index']).merge(G[['id', 'neu', 'nper', 'h', 'a']], on='id').merge(B, on='id'); U['liga'] = lg
    ok = (np.abs(U.h_pts - U.h1) <= 2) & (np.abs(U.v_pts - U.v1) <= 2) & U.l2.between(40 if lg == 'm' else 70, 110 if lg == 'm' else 150) & (U.s2.abs() <= 25) & (U.nj > 150); print('  con jugada a jugada', len(U), 'buenos', ok.sum(), 'pbp exacto', ((U.h_pts == U.h1) & (U.v_pts == U.v1)).mean().round(3)); U = U[ok].copy()
    U['p2'] = U.hf + U.vf - U.h1 - U.v1; U['m2'] = (U.hf - U.h1) - (U.vf - U.v1); U['zt'] = U.p2 - U.l2; U['zs'] = U.m2 + U.s2; print(U.groupby('temp').size().to_dict(), 'z total', U.zt.mean().round(2), U.zt.std().round(1), 'z hcp', U.zs.mean().round(2), U.zs.std().round(1)); U.to_pickle(f'{OUT}/u{lg}.pkl')
