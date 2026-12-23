import sys,os,numpy as np,pandas as pd
AQ=os.path.dirname(os.path.abspath(__file__)); RA=os.path.join(AQ,'..','..','..'); sys.path.insert(0,AQ)
import futbol as f
F=pd.read_parquet(RA+'/biblioteca_datos/futbol/fd_europa_2005_2027.parquet'); F=F[F.Div.isin(f.DIV.values())].copy()
F['Date']=pd.to_datetime(F.Date).dt.normalize(); F=F[F.Date>='2024-06-01']; F['idx']=np.arange(len(F))
E=f.leer_espn(sys.argv[1]); E=E[E.fecha>='2024-05-25']
M,_=f.cruzar(F,E); M=M[M.marcador_ok&M.completo]; R=f.filas(M); R['partido']=np.tile(np.arange(len(M)),2)[:len(R)] if len(R)==2*len(M) else np.arange(len(R))
R=R[np.isfinite(R.cuota_c)&np.isfinite(R.bfe_c)&(R.cuota_c>1.01)&(R.bfe_c>1.01)]; R.to_pickle(sys.argv[2])
print('partidos',len(M),'lados',len(R),R.fecha.min().date(),R.fecha.max().date())
