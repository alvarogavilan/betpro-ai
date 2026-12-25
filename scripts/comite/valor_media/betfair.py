"""Uso: betfair.py <fd_europa.parquet>"""
import os,sys
AQ=os.path.dirname(os.path.abspath(__file__)); s=open(AQ+'/estudio.py').read(); exec(s[:s.index("T=pd.Timestamp")].replace("F=F[F.FTHG.notna()]","F=F[F.FTHG.notna()&F.BFEH.notna()]"))
neto=lambda q,k:1+(q-1)*(1-k)
C={'1X2':(['H','D','A'],R1,7),'goles 2,5':(['>2.5','<2.5'],R2,99),'hándicap':(['AHH','AHA'],RA,99)}; corte=pd.Timestamp('2025-07-01')
for n,(c,res,mx) in C.items():
    b=F[['BFE'+x for x in c]].astype(float); suma=(1/b).sum(axis=1).where(b.notna().all(axis=1)); bc=justa(F[['BFEC'+x for x in c]].values.astype(float))
    for rn,pre in(('media de casas','Avg'),('Bet365','B365')):
        p=justa(F[[pre+x for x in c]].values.astype(float)); L=[]
        for i,x in enumerate(c):
            g=res(i); q=b.iloc[:,i]; cl=pd.Series(bc[:,i],F.index)
            if n=='hándicap': cl=cl.where(F.AHh==F.AHCh)
            L.append(pd.DataFrame(dict(fecha=F.fecha,q=q,s=suma,p=p[:,i],g=g,cl=q*cl-1)))
        d=pd.concat(L); d=d[d.s.between(.99,1.05)&(d.q<=mx)&d.p.notna()&d.g.notna()].copy(); pay=lambda k:np.where(d.g>0,d.g*(d.q-1)*(1-k),d.g)
        d['ev']=neto(d.q,.05)*d.p-1; d['v']=pay(.05); d['v2']=pay(.02); e,k=d[d.fecha<corte],d[d.fecha>=corte]; B=[]; o=[]
        for u in(0,.01,.02,.03,.05):
            a=e[e.ev>=u]; o.append(f'≥{u:.0%} n {len(a)} {100*a.v.mean():+.1f}%'); B.append((a.v.sum() if len(a)>=100 else -9e9,u))
        print(f'\n{n} · justa: {rn} · cuotas {len(d)} · ELEGIR '+' | '.join(o)); m,u=max(B); a=k[k.ev>=u]
        if m<=0: print('  nada en positivo → NO APRUEBA'); continue
        print(f'  ≥{u:.0%} CIEGO n {len(a)} ({len(a)/17:.0f}/mes) acierta {(a.g>0).mean():.0%} cuota {a.q.mean():.2f} ROI {100*a.v.mean():+.1f}% z {z(a.v):+.2f} (con 2 %: {100*a.v2.mean():+.1f}%) contra cierre {100*a.cl.mean():+.1f}% →','APRUEBA' if a.v.mean()>0 and z(a.v)>2 and a.cl.mean()>0 else 'NO APRUEBA')
