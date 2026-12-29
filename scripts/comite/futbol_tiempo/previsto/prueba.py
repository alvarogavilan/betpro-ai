import sys,warnings; warnings.filterwarnings('ignore'); sys.path.insert(0,__file__.rsplit('/',1)[0]); from base import *
T=cargar(sys.argv[1]); T.to_pickle(sys.argv[1]+'/T.pkl')
print(len(T),'con previsión A',T.vA.notna().sum(),'B',T.vB.notna().sum(),'p48',T.p48.notna().sum(),'art',T.art.value_counts().to_dict(),'mar',T.mar.mean().round(3))
M=T[T.vA.notna()]; print(M[['vA','gA','tA','rA','p48','l0','pd']].describe().round(2)); print('suma pu', (T.l0-0).mean(),T.g.mean())
print(T.groupby('fase')[[c for c in T if c[:2] in('c:','p:')]].count().T)
print('vuelta media de cada apuesta, control (todas):'); print(T.groupby('fase')[[c for c in T if c[:2] in('c:','p:')]].mean().round(3).T)
