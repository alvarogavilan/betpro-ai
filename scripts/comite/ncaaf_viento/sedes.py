"""Sedes al aire libre con ≥ 8 partidos con línea (universitario 2007-26). Uso: sedes.py <cfb/base.pkl> <salida.json>. [sid, estadio, local habitual, lat, lon de la ciudad, estado]"""
import sys,json,pandas as pd
b=pd.read_pickle(sys.argv[1]); x=b[b.tot.notna()&(b.cub!=True)&b.temp.ge(2007)&b.lat.notna()&b.sid.notna()]
R=[[str(int(s)),sorted({str(z) for z in g.sede.dropna()}),g.noml.mode()[0],round(float(g.lat.iloc[0]),4),round(float(g.lon.iloc[0]),4),g.est.dropna().mode().iloc[0] if g.est.notna().any() else '',len(g)] for s,g in x.groupby('sid') if len(g)>=8]
json.dump(R,open(sys.argv[2],'w'),ensure_ascii=False); print(len(R),R[:3])
