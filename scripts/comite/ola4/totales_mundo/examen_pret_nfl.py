"""Examen limpio: pretemporada NFL 2007-13 (SBR). Un solo intento."""
import glob,numpy as np,pandas as pd
from fase1 import r,g
n=lambda x:0. if str(x).lower() in('pk','pick') else pd.to_numeric(x,errors='coerce'); o=[]
for f in sorted(glob.glob('/home/user/ag_datos/sbr/html/sbr_html/nfl-preseason-odds-*.html')):
    d=pd.read_html(f)[0].iloc[1:].reset_index(drop=True); y=int(f.split('odds-')[1][:4])
    for i in range(0,len(d)-1,2):
        a,b=d.iloc[i],d.iloc[i+1]; tot=lambda c:max(n(a[c]),n(b[c])); L,A=tot(10),tot(9); s=n(a[8])+n(b[8]); dd=str(a[0]).zfill(4); o.append(dict(temp=y,dia=f'{y}-{dd[:2]}-{dd[2:]}',a=a[3],b=b[3],res=s,L=L if 20<L<65 else np.nan,ap=A if 20<A<65 else np.nan))
D=pd.DataFrame(o); D['qo']=D['qu']=1.909
def reglas(d,c='L'):
    d=d[d[c].notna()&d.res.notna()].copy(); d['L']=d[c]; d['c']=d.temp.map({y:d.L[d.temp!=y].mean() for y in d.temp.unique()}); d['sd']=d.temp.map({y:d.L[d.temp!=y].std() for y in d.temp.unique()}); d['P']=-.1448-.4397*(d.L-d.c)/d.sd*1.749; return d
def u2(d,x=0.): return g(d,True,x).where(d.P>=1,g(d,False,x).where(d.P<=-1))
if __name__=='__main__':
    E=reglas(D[D.temp<=2013]); print('partidos',E.groupby('temp').agg(n=('L','size'),L=('L','mean'),sd=('L','std'),res=('res','mean')).round(1).to_string()); u=u2(E)
    print('EXAMEN 2007-13',r(u,E.dia),'| medio punto peor',r(u2(E,.5),E.dia),'| punto entero peor',r(u2(E,1.),E.dia)); print('Menos',r(u[E.P<=-1],E.dia[E.P<=-1]),'| Más',r(u[E.P>=1],E.dia[E.P>=1])); print({int(y):r(v,E.dia[v.index]) for y,v in u.groupby(E.temp)}); print('control: todo Menos',r(g(E,False),E.dia))
    A=reglas(D[D.temp<=2013],'ap'); print('apertura (informativo)',r(u2(A),A.dia))
