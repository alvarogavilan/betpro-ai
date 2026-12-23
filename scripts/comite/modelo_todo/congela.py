"""Modelo final entrenado con todo hasta el 21/12/2026 y congelado para el examen. Uso: congela.py <largas.parquet> <dir salida>"""
import sys,os,json,numpy as np,polars as pl,lightgbm as lgb
H=os.path.dirname(os.path.abspath(__file__)); s=open(H+'/entrena.py').read(); s=s.replace('dirname(os.path.abspath(__file__))',"dirname(H+'/x')"); exec(s[:s.index('ds=lambda')]); exec(s[s.index("P=dict("):s.index('t=ds(0)')])
m=lgb.train(P,lgb.Dataset(M,y,weight=w,init_score=off,feature_name=X,categorical_feature=['k_'+c for c in cat]),55); m.save_model(O+'/modelo_congelado.txt')
json.dump(dict(rasgos=X,ultimo=int(g[-1]),codigos={c:{str(a):int(b) for a,b in B.select(c,'k_'+c).unique().rows() if a is not None} for c in cat}),open(O+'/modelo_congelado.json','w'),ensure_ascii=False)
