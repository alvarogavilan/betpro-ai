"""Lista de partidos (sin resultados) para bajar el precio horario de Kalshi. Uso: lista.py <todo_ncaab.pkl> <h_m.pkl> <sel_ncaab.pkl> <salida.json>"""
import sys,json,pandas as pd
E=pd.read_pickle(sys.argv[1]); H=pd.read_pickle(sys.argv[2])[['id','ha','aa']]; H['id']=H.id.astype(str); S=set().union(*[set(x['E'].id) for x in pd.read_pickle(sys.argv[3]) if x['v'].startswith('t')])
X=E[(E.fecha>='2025-11-01')&E.to_o.notna()&E.to_c.notna()].merge(H,on='id'); X['s']=X.id.isin(S); print('con salida',len(E[(E.fecha>='2025-11-01')&E.to_o.notna()]),'con siglas',len(X),'señales',X.s.sum(),X.groupby(X.fecha.dt.to_period('M')).s.agg(['size','sum']).T.to_string())
X=X[X.s|(X.id.astype(int)%4==0)]; json.dump([[str(f.date()),a+h,min(o,c),max(o,c),i] for f,a,h,o,c,i in zip(X.fecha,X.aa,X.ha,X.to_o,X.to_c,X.id)],open(sys.argv[4],'w')); print('a bajar',len(X))
