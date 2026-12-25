"""Modelo por jugador + Sustituto+ a cuota real. Uso: python3 -W ignore modelo.py <espn_dk.jsonl.gz> <sustituto.jsonl.gz>"""
import sys,gzip,json,re,numpy as np,pandas as pd
from collections import defaultdict
from scipy.stats import poisson
from sklearn.linear_model import LogisticRegression
MK={'Shots on Target Milestones':('tiros a puerta',1),'Shots Milestones':('remates',0),'Fouls Committed Milestones':('faltas cometidas',2),'Fouls Milestones':('faltas recibidas',3),'Anytime Goalscorer':('goleador',4),'To Receive a Card':('tarjeta',6),'Offsides Milestones':('fueras de juego',9),'Goalkeeper Saves Milestones':('paradas',10)}
CS=[0,1,2,3,4,6,9,10]; M=[]
for l in gzip.open(sys.argv[2],'rt'):
    d=json.loads(l); J={x[0]:x for x in d['j']}; cam={}
    for m,te,ps,tx in d['c']:
        n=re.findall(r'\d+',str(m)); mi=min(95,int(n[0])) if n else 70
        if len(ps)>=2:
            a,b=ps[0],ps[1]
            if J.get(a,[0]*9)[4]==1 and J.get(b,[1]*9)[4]==0: a,b=b,a
            if a in J and b in J: cam[b]=(a,mi)
    M.append((d['f'],d['ev'],J,cam))
M.sort(key=lambda x:x[0]); g=lambda x,c:((x[8+c] if len(x)>8+c else 0) or 0)+((x[8+7] or 0) if c==6 else 0)
P9=lambda p:(p or '?').split('-')[0][:2]
hj=defaultdict(lambda:[0.,np.zeros(11)]); hp=defaultdict(lambda:[1.,np.zeros(11)+.01]); hs=defaultdict(lambda:[1.,np.zeros(11)+.01]); hr=defaultdict(list); pr=defaultdict(list); riv=defaultdict(lambda:[8.,np.zeros(11)+0.]); F={}; tot=[1.,np.zeros(11)+.01]
for f,ev,J,cam in M:
    if not cam: continue
    med=tot[1]/tot[0]; tid={x[2]:x[3] for x in J.values()}
    for i,x in J.items():
        if x[4]!=1: continue
        p=P9(x[5]); h=hj[i]; bp=hp[p][1]/hp[p][0]; r=(h[1]+bp*5)/(h[0]+5); L=hr[i][-12:]; rb=np.mean(pr[p][-3000:]) if len(pr[p])>50 else .12; re_=(sum(L)+rb*4)/(len(L)+4)
        o=riv[tid.get('away' if x[2]=='home' else 'home')]; ro=(o[1]+med*8)/(o[0])/np.maximum(med,1e-6) if o[0]>8 else np.ones(11)
        sb=hs[p][1]/hs[p][0]; F[ev,i]=(r*(1-re_)*ro,sb*re_*ro,re_,len(L),x[2]=='home')
    eq=defaultdict(lambda:np.zeros(11))
    for i,x in J.items():
        v=np.array([g(x,c) if c in CS else 0 for c in range(11)],float); eq[x[2]]+=v; p=P9(x[5])
        if x[4]==1:
            m=(cam[i][1] if i in cam else 95)/95; hj[i][0]+=m; hj[i][1]+=v; hp[p][0]+=m; hp[p][1]+=v; hr[i].append(1-m); pr[p].append(1-m)
            if i in cam and cam[i][0] in J: s=J[cam[i][0]]; hs[p][0]+=1-m; hs[p][1]+=np.array([g(s,c) if c in CS else 0 for c in range(11)],float)
    for la,ot in(('home','away'),('away','home')):
        if tid.get(la): riv[tid[la]][0]+=1; riv[tid[la]][1]+=eq[ot]
        tot[0]+=1; tot[1]+=eq[la]
MM={ev:(f,J,cam) for f,ev,J,cam in M}; R=[]
for l in gzip.open(sys.argv[1],'rt'):
    d=json.loads(l); m=MM.get(d['ev'])
    if not m or not m[2]: continue
    f,J,cam=m; st=any(x[8] for x in J.values())
    for p in d.get('ps') or []:
        if p['k'] not in MK: continue
        nom,c=MK[p['k']]; x=J.get(p.get('a')); k=F.get((d['ev'],p.get('a')))
        if not x or x[4]!=1 or not k or (c<4 and not st): continue
        s=J.get(cam[x[0]][0]) if x[0] in cam else None; q=g(x,c); qs=g(s,c) if s else 0
        for cual in('open','current'):
            z=p.get(cual) or {}; o=z.get('over'); t=z.get('target') or 1
            if o and 1.05<o<=15: R.append((d['ev'],d['l'],f[:10],x[0],nom,cual,float(t),float(o),q>=t,q>=t or qs>=t,q+qs>=t,k[0][c],k[1][c],k[2],k[3],k[4]))
R=pd.DataFrame(R,columns='ev l f a mk cual t o solo A B ls lsub resto nh loc'.split()).drop_duplicates(['ev','a','mk','cual','t']); R['per']=np.where(R.f<'2026-10-01','E',np.where(R.f<'2026-11-15','L','C'))
ps=1-poisson.cdf(R.t-1,R.ls); R['pA']=1-(1-ps)*poisson.cdf(R.t-1,R.lsub); R['pB']=1-poisson.cdf(R.t-1,R.ls+R.lsub); lg=lambda p:np.log(np.clip(p,.005,.995)/(1-np.clip(p,.005,.995)))
def roi(d,y): 
    if not len(d): return 'n 0'
    x=np.where(d[y],d.o,0)-1; h=pd.DataFrame(dict(e=d.ev.values,x=x)).groupby('e').x.agg(['sum','size']); r=x.mean(); z=r*len(x)/(((h['sum']-r*h['size'])**2).sum()**.5+1e-9); return f'{100*r:+.1f}% (n {len(x)}, z {z:.2f})',r,z,len(x)
if len(sys.argv)>3: R=R[R.mk.isin(sys.argv[3].split(','))]
for (mk,cual),d in R.groupby(['mk','cual']):
    if (d.per=='E').sum()<300: print(mk,cual,'muestra corta',len(d)); continue
    for y in(('A','B') if mk not in('goleador','tarjeta') else ('A',)):
        X=np.column_stack([lg(1/d.o),lg(d['p'+y]),d.resto,d.t==1,d.nh.clip(upper=8)/8]); E=(d.per=='E').values; m=LogisticRegression(C=1,max_iter=500).fit(X[E],d[y][E]); w=d.assign(pf=m.predict_proba(X)[:,1]); w['v']=w.pf*w.o; best=None
        for u in(1.,1.05,1.1,1.2):
            r=roi(w[(w.per=='L')&(w.v>=u)],y)
            if len(r)==4 and r[3]>=60 and (best is None or r[2]>best[0]): best=(r[2],u,r[0])
        c=w[w.per=='C']; cal=' '.join(f'{a:.0%}→{b:.0%}' for a,b in c.groupby(pd.qcut(c.pf,5,duplicates='drop'),observed=True).agg(a=('pf','mean'),b=(y,'mean')).values)
        e=roi(w[(w.per=='E')&(w.v>=(best[1] if best else 1))],y)[0]; print(f'{mk} · {cual} · {y}: pesos cuota {m.coef_[0][0]:.2f} modelo {m.coef_[0][1]:.2f} · todas en ciego {roi(c,y)[0]} · ',(f'umbral {best[1]}: ENTRENO {e} | ELEGIR {best[2]} | CIEGO {roi(c[c.v>=best[1]],y)[0]}' if best else f'menos de 60 en ELEGIR (≥1,00: {(w[w.per=="L"].v>=1).sum()})'),'· calibración',cal)
