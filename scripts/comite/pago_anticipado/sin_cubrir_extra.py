"""Comprobaciones extra de sin_cubrir.py. Uso: python3 sin_cubrir_extra.py <pp.pkl> <sincub.pkl>"""
import sys,os
A=os.path.dirname(os.path.abspath(__file__))+'/'; s=open(A+'sin_cubrir_dudas.py').read().replace('os.path.dirname(os.path.abspath(__file__))',repr(A[:-1]),1)
import warnings; warnings.filterwarnings('ignore')
exec(s[:s.index("print('REGLA")]); S=A[A.ev>=.01]
print('oferta en los elegidos: prevista / real, por periodo'); print(S.groupby('per').agg(n=('y','size'),pm=('pm','mean'),y=('y','mean'),p=('p','mean'),pc=('pc','mean'),gana=('gana','mean')).mul([1,100,100,100,100,100]).round(2).to_string())
s2=s.replace("R['temprana'].copy()","R['cierre'].copy()").replace("fuente('PS',1,1.08),fuente('BFE',.995,1.03)","fuente('PSC',1,1.08),fuente('BFEC',.995,1.03)",1)
B=S; exec(s2[:s2.index("print('REGLA")]); C=A[A.ev>=.01]; print('AL CIERRE con dato limpio'); [ln(k,C[C.per==k]) for k in('ELEGIR','EXAMEN')]
k=['partido','lado']; X=B[B.per=='EXAMEN']; j=X.merge(A[k+['ev','O']],on=k,how='left',suffixes=('','_c')); print('de las tempranas del EXAMEN, siguen cumpliendo al cierre',round(100*(j.ev_c>=.01).mean()),'% · cuota final/inicial mediana',round((j.O_c/j.O).median(),3))
n=pd.concat([X,C[C.per=='EXAMEN']]).drop_duplicates(k); print('en alguno de los dos momentos:',round(len(n)/28.2),'al mes'); print('por día con partidos (examen): mediana',X.groupby('fecha').size().median(),'p90',X.groupby('fecha').size().quantile(.9))
TOP=['E0','E1','SP1','D1','I1','F1','P1','N1','SP2','D2','I2','F2','B1','T1','SC0','G1']; ln('EXAMEN 16 primeras y segundas',X[X.Div.isin(TOP)]); ln('EXAMEN resto',X[~X.Div.isin(TOP)])
