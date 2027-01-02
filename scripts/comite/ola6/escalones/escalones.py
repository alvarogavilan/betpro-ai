"""Escalones por método y época (PROTOCOLO.md). Uso: escalones.py [margen 0.06]"""
import sys,numpy as np,pandas as pd
W='/home/user/ag_datos/ola6/escalones/'; T=pd.read_pickle(W+'T.pkl'); A=pd.read_pickle(W+'A.pkl')
ES=dict(viento=[(5,1.48),(3,1.60),(0,1.87)],calor=[(2,1.43),(1,1.63),(0,1.90)],raro=[(2,1.47),(1,1.61),(0,1.80)],contra=[(2,1.45),(1,1.58),(0,1.75)],suma=[(2,1.48),(1,1.59),(0,1.78)],primavera=[(2,1.52),(1,1.64),(0,1.84)],cero=[(7,1.40),(3,1.60),(0,1.78)])
EP=dict(viento=[(2006,2012),(2013,2019),(2022,2026)],calor=[(2011,2015),(2016,2019),(2021,2023),(2024,2026)],raro=[(2024,2024),(2025,2025),(2026,2026)],primavera=[(2021,2023),(2024,2025)],cero=[(2006,2014),(2015,2019),(2020,2026)]); EP['contra']=EP['suma']=EP['raro']
BASE=dict(raro='uni',contra='uni',suma='uni')
def linea(m,L,k):   # la que escribe el motor
    L=np.asarray(L,float)
    if m=='viento': return L+k
    if m=='cero': return np.ceil(L+.5)-.5-k
    b=np.floor(L-.5)+.5; return b-k if m=='calor' else b+k
lo=lambda p:np.log(p/(1-p)); sg=lambda x:1/(1+np.exp(-x))
def frec(z): z=z[~np.isnan(z)]; return (z>0).sum()/max((z!=0).sum(),1)
def saltos(m,lado,k,B=None):   # salto (logit) de la línea publicada a la del escalón, con todos los partidos; enteras y medias aparte
    B=A[BASE.get(m,m)] if B is None else B; o={}
    for ent in(True,False):
        b=B[(B.lin%1==0)==ent]; p0=frec(((b.pts-b.lin)*lado).values); p1=frec(((b.pts-linea(m,b.lin,k))*lado).values); o[ent]=(lo(p1)-lo(p0),p1,len(b))
    return o
def estimada(g,m,k,mar=.06,B=None):
    l=g.lado.iat[0]; s=saltos(m,l,k,B); ent=(g.lin%1==0).values; mo=g.mo.where(g.mo.between(1,1.12),1.0695 if m in('raro','contra','suma') else 1.047).values; p=1/g.q.values/mo; d=np.where(ent,s[True][0],s[False][0]); igual=(linea(m,g.lin,k)==g.lin.values)
    return np.where(igual,g.q.values,1/(sg(lo(p)+d)*(1+mar))), np.where(ent,1/(s[True][1]*(1+mar)),1/(s[False][1]*(1+mar)))
def pago(g,m,k,q): z=(g.pts.values-linea(m,g.lin,k))*g.lado.values; return np.where(z>0,np.asarray(q)-1,np.where(z<0,-1.,0.)),z
def zdia(u,dia): u=np.asarray(u,float); e=pd.Series(u-u.mean()).groupby(np.asarray(dia)).sum(); return u.sum()/max((e**2).sum()**.5,1e-9)
def racha(u): s=np.r_[0,np.cumsum(u)]; return (np.maximum.accumulate(s)-s).max()
def segui(u):
    r=mx=0
    for x in u: r=r+1 if x<0 else (r if x==0 else 0); mx=max(mx,r)
    return mx
def verde(u,dia,f): d=pd.Series(u).groupby(pd.to_datetime(pd.Series(np.asarray(dia))).dt.strftime(f).values).sum(); return 100*(d>0).mean()
if __name__=='__main__':
    MAR=float(sys.argv[1]) if len(sys.argv)>1 else .06; R=[]
    print(f'margen de casa {MAR:.0%}. «mín» = cuota mínima del aviso · «est» = cuota estimada (media)')
    for m in ES:
        g0=T[T.m==m].sort_values(['dia','id']).reset_index(drop=True); print(f'\n===== {m} n {len(g0)} · línea entera {100*(g0.lin%1==0).mean():.0f} %')
        for nom,(a,b) in [(f'{a}-{b}' if a!=b else str(a),(a,b)) for a,b in EP[m]]+[('TODO',(0,9999))]:
            g=g0[g0.y.between(a,b)]
            for k,qm in ES[m]:
                um,z=pago(g,m,k,qm); qe,qd=estimada(g,m,k,MAR); ue,_=pago(g,m,k,qe); ud,_=pago(g,m,k,qd); ac=100*(z>0).sum()/(z!=0).sum(); ll=100*(qe>=qm-.005).mean()
                R.append(dict(m=m,ep=nom,k=k,n=len(g),ac=ac,qm=qm,um=100*um.mean(),zm=zdia(um,g.dia),rm=racha(um),qe=qe.mean(),ue=100*ue.mean(),ze=zdia(ue,g.dia),re=racha(ue),seg=segui(um),dias=verde(um,g.dia,'%Y-%m-%d'),meses=verde(um,g.dia,'%Y-%m'),ud=100*ud.mean(),qd=qd.mean(),llega=ll)); r=R[-1]
                print(f"{nom:9s} {'+' if m!='calor' and m!='cero' else '-'}{k} n {len(g):4d} ac {ac:4.1f} % | mín {qm:.2f}: {r['um']:+5.1f} % z {r['zm']:+.2f} racha {r['rm']:4.1f} | est {r['qe']:.2f}: {r['ue']:+5.1f} % z {r['ze']:+.2f} racha {r['re']:4.1f} | seguidas {r['seg']} días {r['dias']:.0f} % meses {r['meses']:.0f} % | directa {r['qd']:.2f}: {r['ud']:+.1f} % | est llega a la mín {ll:.0f} %")
    R=pd.DataFrame(R); R.to_pickle(W+f'R_{int(MAR*100)}.pkl')
    print('\n##### CRITERIO')
    def par(m,a,b):   # diferencia apuesta a apuesta, z por día (informativo)
        g=T[T.m==m]; qa,qb=dict(ES[m])[a],dict(ES[m])[b]; u=pago(g,m,b,qb)[0]-pago(g,m,a,qa)[0]; v=pago(g,m,b,estimada(g,m,b,MAR)[0])[0]-pago(g,m,a,estimada(g,m,a,MAR)[0])[0]; return f'diferencia mín {100*u.mean():+.1f} z {zdia(u,g.dia):+.2f} · est {100*v.mean():+.1f} z {zdia(v,g.dia):+.2f}'
    def bate(m,a,b):   # ¿b (nuevo) bate a a (actual)?
        x=R[(R.m==m)&(R.ep!='TODO')].pivot(index='ep',columns='k'); t=R[(R.m==m)&(R.ep=='TODO')].set_index('k'); mi=(x['um'][b]>x['um'][a]); es=(x['ue'][b]>x['ue'][a]); rm=t.rm[b]/t.rm[a]-1; re=t['re'][b]/t['re'][a]-1
        ok=mi.all() and es.all() and rm<=.25 and re<=.25; print(f"  {m:9s} {b} frente a {a}: mín gana en {mi.sum()}/{len(mi)} épocas, est en {es.sum()}/{len(es)} · racha {100*rm:+.0f} % (mín) {100*re:+.0f} % (est) → {'CAMBIA' if ok else 'no cambia'} · {par(m,a,b)}"); return ok
    for m in ES:
        k=[x[0] for x in ES[m]]; a=bate(m,k[0],k[1]); b=bate(m,k[0],k[2]); c=bate(m,k[1],k[2]); print(f"→ {m}: primer escalón {k[1] if a and not(b and c) else k[2] if b else k[0]}")
