"""PMU (Francia) 2014-2026: reglas simples de seleccion evaluadas con dividendos reales
(SIMPLE_GAGNANT / SIMPLE_PLACE). El dataset NO trae cotizaciones por caballo (solo el
dividendo del ganador/colocados), asi que el sesgo favorito-longshot se aproxima por
rankings de rendimiento previo (ganancias, % victorias, musique).
Walk-forward: train <=2022, eleccion 2023-24, test ciego 2025-26.
Uso: python3 -I caballos_pmu.py [dir_parquet]
"""
import sys, re, glob, json, numpy as np, pandas as pd
from pathlib import Path
D = sys.argv[1] if len(sys.argv) > 1 else '/tmp/claude-0/hf/caballos'
OUT = Path(__file__).parent
rd = lambda n, cols=None: pd.concat([pd.read_parquet(f, columns=cols) for f in sorted(glob.glob(f'{D}/{n}-*.parquet'))], ignore_index=True)
C = rd('courses', ['date', 'raceKey', 'discipline', 'specialite', 'nombreDeclaresPartants', 'ordreArrivee', 'arriveeDefinitive', 'rapportsDefinitifsDisponibles', 'categorieParticularite'])
P = rd('participants', ['raceKey', 'numPmu', 'statut', 'musique', 'nombreCourses', 'nombreVictoires', 'nombrePlaces', 'gainsCarriere', 'age'])
R = rd('rapports', ['raceKey', 'typePari', 'combinaison', 'dividendePourUnEuro'])
R = R[R.typePari.isin(['SIMPLE_GAGNANT', 'SIMPLE_PLACE'])].copy()
R['num'] = R.combinaison.astype(str).str.extract(r'(\d+)\s*$')[0].astype(float)
R['div'] = R.dividendePourUnEuro / 100
# EC (ecuries) : combinaison 'EC : 1' cubre varios caballos -> se descarta para simplicidad (pocas)
R = R[~R.combinaison.astype(str).str.contains('EC')]
win = R[R.typePari == 'SIMPLE_GAGNANT'].groupby(['raceKey', 'num'])['div'].max()
plc = R[R.typePari == 'SIMPLE_PLACE'].groupby(['raceKey', 'num'])['div'].max()
races_ok = set(R[R.typePari == 'SIMPLE_GAGNANT'].raceKey) & set(R[R.typePari == 'SIMPLE_PLACE'].raceKey)
C = C[C.raceKey.isin(races_ok) & C.arriveeDefinitive]
P = P[(P.statut == 'PARTANT') & P.raceKey.isin(C.raceKey)].copy()
P = P.merge(C[['raceKey', 'date', 'discipline', 'nombreDeclaresPartants']], on='raceKey')
P['year'] = P.date.str[:4].astype(int)

def form(m, k=3):  # media de las ultimas k posiciones (musique: '1a2a(25)DA..'; 0/D/T etc = 10)
    if not isinstance(m, str): return np.nan
    m = re.sub(r'\(\d+\)', '', m)
    pos = re.findall(r'([0-9DTARN])[a-zA-Z]', m)[:k]
    if not pos: return np.nan
    v = [int(p) if p.isdigit() and p != '0' else 10 for p in pos]
    return float(np.mean(v))
P['form3'] = P.musique.map(form)
P['wr'] = np.where(P.nombreCourses >= 5, P.nombreVictoires / P.nombreCourses.clip(lower=1), np.nan)
P['gpr'] = P.gainsCarriere / P.nombreCourses.clip(lower=1)
g = P.groupby('raceKey')
P['rk_gpr'] = g.gpr.rank(ascending=False, method='first')
P['rk_wr'] = g.wr.rank(ascending=False, method='first')
P['rk_form'] = g.form3.rank(ascending=True, method='first')
P['score'] = P.rk_gpr + P.rk_wr.fillna(20) + P.rk_form.fillna(20)
P['rk_comb'] = g.score.rank(ascending=True, method='first')
idx = pd.MultiIndex.from_arrays([P.raceKey, P.numPmu.astype(float)])
P['ret_win'] = win.reindex(idx).fillna(0).values
P['ret_plc'] = plc.reindex(idx).fillna(0).values
P['nr'] = pd.cut(P.nombreDeclaresPartants, [0, 8, 12, 16, 30], labels=['<=8', '9-12', '13-16', '>16'])
P['per'] = np.select([P.year <= 2022, P.year <= 2024], ['train', 'elige'], 'test')
P.drop(columns=['musique']).to_parquet('/tmp/claude-0/-home-user/38a4373c-1e6e-580e-b798-10ea0fb1552a/scratchpad/pmu_runners.parquet')

print('Carreras con dividendos:', C.raceKey.nunique(), ' corredores:', len(P), ' años', P.year.min(), P.year.max())
# Retorno medio de apostar a TODOS los caballos (=1-takeout efectivo, aprox)
for per in ['train', 'elige', 'test']:
    q = P[P.per == per]
    print(f'{per}: apostar a todos -> ganador ROI {q.ret_win.mean()*100-100:+.1f}%  placé ROI {q.ret_plc.mean()*100-100:+.1f}%')

res = []
for rk in ['rk_gpr', 'rk_wr', 'rk_form', 'rk_comb']:
    for k in [1, 2, 3, 4, 5]:
        for disc in ['ALL'] + sorted(P.discipline.dropna().unique()):
            for bet in ['ret_win', 'ret_plc']:
                q = P[(P[rk] == k) & ((P.discipline == disc) if disc != 'ALL' else True)]
                for per in ['train', 'elige', 'test']:
                    z = q[q.per == per][bet] - 1
                    if len(z) < 200: continue
                    res.append(dict(rank=rk, k=k, disc=disc, bet=bet, per=per, n=len(z), roi=z.mean()*100, se=z.std()/np.sqrt(len(z))*100, hit=(z > -1).mean()*100))
T = pd.DataFrame(res)
W = T.pivot_table(index=['rank', 'k', 'disc', 'bet'], columns='per', values=['roi', 'se', 'n']).dropna()
W.columns = [f'{a}_{b}' for a, b in W.columns]
W['z_train'] = W.roi_train / W.se_train
print('\nGradiente favorito->longshot (proxy: ranking ganancias/carrera, todas disciplinas):')
print(T[(T['rank'] == 'rk_gpr') & (T.disc == 'ALL')].pivot_table(index=['bet', 'k'], columns='per', values='roi').round(1).to_string())
print(T[(T['rank'] == 'rk_comb') & (T.disc == 'ALL')].pivot_table(index=['bet', 'k'], columns='per', values='roi').round(1).to_string())
# Seleccion: mejor celda en train (para guia), confirmada en elige (roi>0 & z>2), test ciego
W['z_elige'] = W.roi_elige / W.se_elige
cand = W[(W.roi_train > 0) & (W.roi_elige > 0) & (W.z_elige > 1.5)].sort_values('z_elige', ascending=False)
print('\nCandidatos (ROI>0 en train y en elige, z_elige>1.5):'); print(cand.round(2).to_string() if len(cand) else 'ninguno')
print('\nTop 10 por ROI en elige (para ver que queda en test):')
print(W.sort_values('roi_elige', ascending=False).head(10)[['n_train', 'roi_train', 'n_elige', 'roi_elige', 'se_elige', 'n_test', 'roi_test', 'se_test']].round(1).to_string())
W.round(3).to_csv(OUT / 'caballos_reglas.csv')
