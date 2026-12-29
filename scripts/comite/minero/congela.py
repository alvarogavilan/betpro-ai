"""Congela los árboles del descanso (29/12/2026). Uso: congela.py <c_sbr.pkl> <salida.joblib>"""
import sys, joblib, pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor as G
S = pd.read_pickle(sys.argv[1]); B = 'l2 rit Ts3 Ts2 TsL Ttpa Tore Tpf Tfta p1 to amar asp Epos Ed2 Eef Ef3 Eftm neu ay_h ay_a alt pista trio'.split(); S = S[S.z.notna()]; y = (S.z / S.z.std()).clip(-3, 3)
joblib.dump(dict(pistas=B, corte5=.169, corte10=.145, modelos=[G(max_iter=150, learning_rate=.03, max_depth=4, min_samples_leaf=150, l2_regularization=50, max_features=.4, random_state=s).fit(S[B].astype(float), y) for s in range(5)]), sys.argv[2], compress=9)
