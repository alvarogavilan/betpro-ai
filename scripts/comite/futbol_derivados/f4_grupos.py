"""Familias 4 y 5: derivado × grupo de competición, tipo de partido y contexto de calendario (UEFA antes/después, parón, descanso, ascendidos)."""
import sys, os, numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from base import *
pd.set_option('display.width', 220)
D = sys.argv[1]; y = pd.read_pickle(D + '/F2.pkl'); s = y.serie.fillna('').astype(str)
y = y[~y.grupo.str.contains('h1cs|_s$')].copy(); s = y.serie.fillna('').astype(str)
UEFA = s.str.contains(r'^ucl|^uel|conference|clf-games'); fem = s.str.contains(r'women|nwsl|wsl|uwcl|femen|frauen|liga-f') | y.base.str.contains(r'\bWomen\b|\(W\)|Femen', regex=True)
sel = s.str.contains(r'unl|fifwc|friendly|nations|wcq|afcon|asian|euro-|u21|u20|u19|u17|copa-america|gold-cup'); juv = s.str.contains(r'u21|u20|u19|u17|youth') | y.base.str.contains(r'\bU(?:17|19|20|21|23)\b', regex=True)
fil = y.base.str.contains(r'\bII\b| B vs| B$|Jong |Castilla|\bU23\b', regex=True)
copa = s.str.contains(r'cup|copa|coupe|coppa|pokal|taca'); dos = s.str.contains(r'-2$|2-games|serie-b|championship|el1|el2|enl|uslc|j2|usl1|ned2')
top = s.isin(['premier-league-2025', 'la-liga-2025', 'serie-a-2025', 'bundesliga-2025', 'ligue-1-2025']); y['fv'] = y[['P1', 'P2']].max(axis=1)
# calendario propio: partidos de cada equipo en el catálogo entero
ev = pd.read_pickle(D + '/ev.pkl'); mk = pd.read_pickle(D + '/mk.pkl')[['ev', 'mt', 'gi']]; mk = mk[mk.mt == 'moneyline'].drop_duplicates('ev').merge(ev, on='ev'); e2 = mk.t.str.split(r' vs\.? ', regex=True); mk['a'] = e2.str[0]; mk['b'] = e2.str[1]
cal = pd.concat([mk[['a', 'gi', 'serie']].rename(columns={'a': 'eq'}), mk[['b', 'gi', 'serie']].rename(columns={'b': 'eq'})]).dropna().drop_duplicates(['eq', 'gi']); cal['ue'] = cal.serie.str.contains(r'^ucl|^uel|conference|clf-games'); cal = cal.sort_values(['eq', 'gi'])
cal['desc'] = (cal.gi - cal.groupby('eq').gi.shift(1)) / 86400; cal['prox'] = (cal.groupby('eq').gi.shift(-1) - cal.gi) / 86400
cal['ueant'] = cal.groupby('eq').ue.shift(1).eq(True) & (cal.desc <= 4.6); cal['uesig'] = cal.groupby('eq').ue.shift(-1).eq(True) & (cal.prox <= 4.6)
k = cal.set_index(['eq', 'gi'])[['desc', 'ueant', 'uesig']]; k = k[~k.index.duplicated()]
for c, p in (('loc', 'L'), ('vis', 'V')):
    z = k.reindex(pd.MultiIndex.from_arrays([y[c], y.gi])).reset_index(drop=True); [y.__setitem__(p + q, z[q].values) for q in z]
b = lambda c: y[c].fillna(False).astype(bool)
s0 = cal.serie.fillna('').astype(str); T5 = ['premier-league-2025', 'la-liga-2025', 'serie-a-2025', 'bundesliga-2025', 'ligue-1-2025']; c26 = pd.Timestamp('2026-07-15').timestamp()
asc = set(cal['eq'][s0.isin(['efl-championship', 'la-liga-2', 'serie-b', 'bundesliga-2', 'ligue-2']) & (cal.gi < c26)]) & set(cal['eq'][s0.isin(T5) & (cal.gi > c26)]); print('ascendidos', sorted(asc))
G = {'todo': y.p > 0, '5 grandes': top, 'UEFA': UEFA, '2.ª div.': dos & ~copa, 'resto 1.ª': ~(top | UEFA | dos | copa | sel | fem | juv), 'copas': copa & ~sel & ~UEFA, 'femenino': fem, 'juvenil': juv, 'filiales': fil, 'selecciones': sel,
     'fav>=0,65': y.fv >= .65, 'fav>=0,75': y.fv >= .75, 'igualado': y.fv < .42, 'total alto': y['lt'] >= 3.1, 'total bajo': y['lt'] <= 2.2, 'antes de UEFA': (b('Luesig') | b('Vuesig')) & ~UEFA, 'tras UEFA': (b('Lueant') | b('Vueant')) & ~UEFA,
     'vuelta parón (>=12 d)': (y.Ldesc >= 12) & (y.Vdesc >= 12) & (y.Ldesc < 25), 'descanso<=3,6 los dos': (y.Ldesc <= 3.6) & (y.Vdesc <= 3.6), 'ascendido': (y['loc'].isin(asc) | y.vis.isin(asc)) & top & (y.gi > pd.Timestamp('2026-08-01').timestamp())}
print({n: y[c].par.nunique() for n, c in G.items()}); R = []
y['kk'] = np.where(y.grupo.isin(['btts', 'fgX', 'fg1', 'fg2', 'h11', 'h12', 'h1X', 'h1btts', 'cs']), y.grupo, np.where(y.k.str.fullmatch(r'(o[1-4]\.5|h1o[012]\.5|[ha]o[012]\.5|h1[ha]o0\.5)'), y.k, ''))
y.loc[y.k.isin(['cs0-0', 'cs1-1', 'cs1-0', 'cs0-1', 'csotro']), 'kk'] = y.k
for n, c in G.items():
    for (kk, la), g in y[c & (y.kk != '')].groupby(['kk', 'lado']):
        if g.par.nunique() >= 120: R.append(dict(grupo=n, k=kk, lado=la, **medir(g)))
r = informe(R, 'F4-5 grupos y contexto'); r.to_csv(D + '/F4.csv', index=False); print(r[r.pasa].round(3).to_string())
