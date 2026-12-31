"""Normales del índice de vuelo para el aviso (GFS de la víspera, 2021 y 2024-26). Uso: normales_vuelo.py <f1.pkl> <salida.json>"""
import sys,json,pandas as pd
B=pd.read_pickle(sys.argv[1]); A=B[B.per!='2011-19']; N={'AT&T Park':'Oracle Park','Angel Stadium of Anaheim':'Angel Stadium','PETCO Park':'Petco Park','SunTrust Park':'Truist Park','U.S. Cellular Field':'Rate Field'}; O={}
for v,g in A[A.v_nombre!='Oakland Coliseum'].groupby('v_nombre'):
    t=g.loc_n.mode()[0]; r=g.iloc[0]; O[t]=[N.get(v,v),round(r.v_lat,4),round(r.v_lon,4),float(r.v_azimut),{int(m):[round(x.Tp.mean(),1),round(x.fup.mean(),2)] for m,x in g.groupby('mes') if len(x)>=15}]
json.dump(O,open(sys.argv[2],'w'),ensure_ascii=False,separators=(',',':')); print(len(O),O['Chicago Cubs'],O['Athletics'])
