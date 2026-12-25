"""Uso: estudio.py <fd_europa.parquet>"""
import sys,numpy as np,pandas as pd
F=pd.read_parquet(sys.argv[1]); F['fecha']=pd.to_datetime(F.Date); F=F[F.FTHG.notna()].reset_index(drop=True)
for a,b in(('AvgH','BbAvH'),('AvgD','BbAvD'),('AvgA','BbAvA')): F[a]=F[a].fillna(F[b])
def justa(O):   # potencia: sum(q^k)=1
    q=1/np.where(O>1,O,np.nan); lo,hi=np.full(len(q),.5),np.full(len(q),3.)
    for _ in range(45):
        k=(lo+hi)/2; s=(q**k[:,None]).sum(1); lo=np.where(s>1,k,lo); hi=np.where(s>1,hi,k)
    return q**k[:,None]
z=lambda v:v.mean()/(v.std()/len(v)**.5) if len(v)>9 else np.nan
def bloque(cols,b365,avg,cierre,res,corte,mx=99):
    p=justa(F[avg].values.astype(float)); s=(1/F[avg]).sum(axis=1); c=justa(F[cierre].values.astype(float)); L=[]
    for i,n in enumerate(cols):
        d=pd.DataFrame(dict(fecha=F.fecha,div=F.Div,loc=F.HomeTeam,vis=F.AwayTeam,sel=n,q=F[b365[i]],p=p[:,i],pc=c[:,i],g=res(i),s=s,qc=F[b365[i].replace('B365','B365C')])); L.append(d)
    d=pd.concat(L); d=d[(d.q>1.01)&(d.q<=mx)&d.p.notna()&d.g.notna()&d.s.between(1,1.2)].copy(); d['ev']=d.q*d.p-1; d['v']=np.where(d.g>0,d.g*(d.q-1),d.g); d['cl']=d.q*d.pc-1
    d['f']=np.where(d.fecha<corte[0],'E',np.where(d.fecha<corte[1],'L','C')); return d
r=F.FTHG-F.FTAG; t=F.FTHG+F.FTAG
R1=lambda i:pd.Series(np.where([r>0,r==0,r<0][i],1.,-1.),F.index); R2=lambda i:pd.Series(np.where([t>2.5,t<2.5][i],1.,-1.),F.index)
def RA(i):
    m=(r+F.AHh)*(1 if i==0 else -1); h=lambda x:np.sign(x.round(4)); cu=((F.AHh*4).round()%2).abs()==1
    return pd.Series(np.where(cu,(h(m-.25)+h(m+.25))/2,h(m)),F.index).where(F.AHh.notna())
T=pd.Timestamp; M={'1X2':bloque('1X2',['B365H','B365D','B365A'],['AvgH','AvgD','AvgA'],['AvgCH','AvgCD','AvgCA'],R1,(T('2015-07-01'),T('2020-07-01')),7),
 'goles 2,5':bloque(['más','menos'],['B365>2.5','B365<2.5'],['Avg>2.5','Avg<2.5'],['AvgC>2.5','AvgC<2.5'],R2,(T('2021-07-01'),T('2023-07-01'))),
 'hándicap':bloque(['local','visit'],['B365AHH','B365AHA'],['AvgAHH','AvgAHA'],['AvgCAHH','AvgCAHA'],RA,(T('2021-07-01'),T('2023-07-01')))}
# hándicap: el cierre solo sirve si la línea no se movió
mv=(F.AHh!=F.AHCh); M['hándicap'].loc[mv.reindex(M['hándicap'].index).values,'cl']=np.nan
if __name__=='__main__':
    for n,d in M.items():
        print(f'\n== {n}: {len(d)} cuotas, EV medio {100*d.ev.mean():.1f}%, ROI a todo {100*d.v.mean():.1f}%'); B=[]
        for u in(0,.01,.02,.03,.04,.05,.07):
            q=d[d.ev>=u]; e=[q[q.f==k].v for k in 'EL']; o=[f"{k} n {len(x)} {100*x.mean():+.1f}% z {z(x):+.2f}" for k,x in zip(('ENTRENO','ELEGIR'),e)]; ok=min(map(len,e))>=100 and min(x.mean() for x in e)>0; B.append((sum(x.sum() for x in e) if ok else -9e9,u)); print(f'  EV ≥{u:.0%}: '+' | '.join(o)+('' if ok else '  (no sirve)'))
        if max(B)[0]<0: print('  ningún umbral pasa ENTRENO+ELEGIR → NO APRUEBA'); continue
        u=max(B)[1]; q=d[(d.f=='C')&(d.ev>=u)]; m=(q.fecha.max()-q.fecha.min()).days/30.4
        print(f'  ELEGIDO ≥{u:.0%} → CIEGO n {len(q)} ({len(q)/m:.0f}/mes) acierta {(q.g>0).mean():.0%} cuota {q.q.mean():.2f} ROI {100*q.v.mean():+.1f}% z {z(q.v):+.2f} | contra el cierre justo {100*q.cl.mean():+.1f}% z {z(q.cl.dropna()):+.1f} →','APRUEBA' if q.v.mean()>0 and z(q.v)>1.65 and q.cl.mean()>0 else 'NO APRUEBA')
