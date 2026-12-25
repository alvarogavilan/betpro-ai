import sys,pandas as pd,glob,os
W=sys.argv[1]; E=pd.read_parquet('/home/user/betpro-ai/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'); E['Date']=pd.to_datetime(E.Date); E=E[~E.Season.isin(['2025-2026','2026-2027'])]; N=[]
for f in glob.glob(W+'/fresco/*_*.csv'): d=pd.read_csv(f,encoding='utf-8-sig',on_bad_lines='skip',encoding_errors='replace'); d=d[d.HomeTeam.notna()].copy(); d['Date']=pd.to_datetime(d.Date,dayfirst=True,format='mixed'); N.append(d)
D=pd.concat([E]+N,ignore_index=True); D['h']=D.HomeTeam.astype(str).str.strip(); D['a']=D.AwayTeam.astype(str).str.strip(); D=D.drop_duplicates(['Div','Date','h','a'])
o=pd.DataFrame({k:pd.to_numeric(D[c],errors='coerce') for k,c in dict(H='B365H',D='B365D',A='B365A',O='B365>2.5',U='B365<2.5',L='B365AHH',V='B365AHA',ln='AHh').items()}); o=o.where((o>1)|(o.columns=='ln')); o.index=pd.MultiIndex.from_arrays([D.Div,D.Date,D.h,D.a],names=['div','fecha','h','a']); o.to_pickle(W+'/T.pkl'); print(o.notna().mean())
