"""Mapa de flojedad: solo la PRIMERA MITAD de fechas de cada liga y mercado. Uso: mapa.py <base.pkl> <salida.csv> [mín. partidos con línea]"""
import sys,collections,math
import numpy as np, pandas as pd
from statistics import NormalDist
ND=NormalDist(); PH=np.vectorize(ND.cdf); IN=np.vectorize(ND.inv_cdf)
B=pd.read_pickle(sys.argv[1]); MIN=int(sys.argv[3]) if len(sys.argv)>3 else 300
from functools import lru_cache
LG=np.array([math.lgamma(k+1) for k in range(26)]); KS=np.arange(26)
@lru_cache(None)
def lam(L,p):
    """media de Poisson que da la prob. de Más p (sin nulos) en la línea L: en goles la media va por encima de la línea"""
    a,b=.05,15.
    for _ in range(40):
        m=(a+b)/2; P=np.exp(KS*math.log(m)-m-LG); o=P[KS>L].sum(); u=P[KS<L].sum(); a,b=(m,b) if o/(o+u)<p else (a,m)
    return (a+b)/2
def cuarto(x,q):
    """beneficio con líneas de cuarto (media apuesta a cada lado)"""
    return np.where(x>=.5,q-1,np.where(x==.25,(q-1)/2,np.where(x==0,0,np.where(x==-.25,-.5,-1))))
def zcl(x,y,g,cte=True):
    """pendiente de y sobre x con error agrupado por día; sin x: media"""
    if x is None: X=np.ones((len(y),1))
    else: X=np.column_stack([np.ones(len(y)),x])
    b,*_=np.linalg.lstsq(X,y,rcond=None); e=y-X@b; A=np.linalg.pinv(X.T@X); u=pd.DataFrame(X*e[:,None]).groupby(np.asarray(g)).sum().values; V=A@(u.T@u)@A; k=X.shape[1]-1; s=math.sqrt(max(V[k,k],1e-18)); return b[k],s,b[k]/s
def modelo(G):
    """puntos esperados de cada lado con medias previas de la temporada (parón > 45 días = temporada nueva), encogidas con 6 partidos"""
    n=len(G); eh=np.full(n,np.nan); ea=eh.copy(); ju=np.zeros(n); mh=ma=None; T=None; td=G.t.values.astype('datetime64[D]').astype(int)
    acc=[0.,0.,0]; H=G.h.values; A=G.a.values; PHs=G.ph.values; PAs=G.pa.values; TT={}; i=0
    while i<n:
        j=i
        while j<n and td[j]==td[i]: j+=1
        if i==0 or td[i]-td[i-1]>45: TT={}; acc=[mh*60,ma*60,60] if mh else [0.,0.,0]
        if acc[2]>=30:
            mh,ma=acc[0]/acc[2],acc[1]/acc[2]; m=(mh+ma)/2
            for k in range(i,j):
                o1,d1,n1=TT.get(H[k],(0,0,0)); o2,d2,n2=TT.get(A[k],(0,0,0)); f=lambda s,q:s/(q+6)
                eh[k]=mh+f(o1,n1)+f(d2,n2); ea[k]=ma+f(o2,n2)+f(d1,n1); ju[k]=min(n1,n2)
            for k in range(i,j):
                x,y=PHs[k]-mh,PAs[k]-ma
                for q,u,v in((H[k],x,y),(A[k],y,x)): o,d,c=TT.get(q,(0,0,0)); TT[q]=(o+u,d+v,c+1)
        for k in range(i,j): acc[0]+=PHs[k]; acc[1]+=PAs[k]; acc[2]+=1
        i=j
    return eh,ea,ju
def previa(cl,r,td,signo=None,k0=10):
    """media encogida de los residuos de días anteriores del mismo grupo; cl = lista de listas de (grupo,signo)"""
    S=collections.defaultdict(lambda:[0.,0]); o=np.zeros(len(r)); ok=np.zeros(len(r),bool); i=0
    while i<len(r):
        j=i
        while j<len(r) and td[j]==td[i]: j+=1
        for k in range(i,j):
            c=cl[k]
            if c: o[k]=sum(s*S[g][0]/(S[g][1]+k0) for g,s in c)/ (len(c) if len(c)>2 else 1); ok[k]=any(S[g][1]>=3 for g,_ in c)
        for k in range(i,j):
            for g,s in cl[k]: S[g][0]+=s*r[k]; S[g][1]+=1
        i=j
    return o,ok
def mide(l,G,merc,cuarto3=False):
    G=G.copy(); med=G.t.quantile(.5); n0=len(G); A=G[G.t<=(G.t.quantile(.75) if cuarto3 else med)]; y0=A.d.min(); r=dict(liga=l,dep=G.dep.iloc[0],mercado=merc,nota='SESGADA: faltan prórrogas' if G.perd.iloc[0]>.01 else '',n_total=n0,desde=G.d.min(),hasta=G.d.max(),n=len(A),mitad=str(med)[:10])
    td=A.t.values.astype('datetime64[D]').astype(int); d=A.d.values
    if merc=='total':
        pto=(A.ph+A.pa-A.to).values; tot=(A.ph+A.pa).values; L=A.to.values.copy(); po=(1/A.qo/(1/A.qo+1/A.qu)).values.astype(float); sd=np.std(pto); po=np.where(np.isfinite(po),po,.5); L=np.array([lam(float(a),round(float(b),3)) for a,b in zip(L,po)]) if A.dep.iloc[0] in('soccer','hockey') else L+sd*IN(np.clip(po,.02,.98)); y=tot-L; ses=np.where(pto!=0,(pto>0)-po,0.); M=(A.eh+A.ea).values
        qo=np.where(A.qo.isna(),1.87,A.qo); qu=np.where(A.qu.isna(),1.87,A.qu); q=cuarto(pto,qo); u=cuarto(-pto,qu)
        r.update(linea=round(np.mean(A.to),2),pct_mas=round(100*(pto>0).sum()/max(1,(pto!=0).sum()),1),roi_mas=round(100*q.mean(),1),roi_menos=round(100*u.mean(),1),con_cuota=round(float(A.qo.notna().mean()),2)); sg=lambda e:1
    elif merc=='handicap':
        m=(A.ph-A.pa).values; L=-A.sp.values; y=m-L; M=(A.eh-A.ea).values; sd=np.std(y); qh=np.where(A.qh.isna(),1.87,A.qh); qa=np.where(A.qa.isna(),1.87,A.qa); fh=L>0; pl=np.where(y>0,qh-1,np.where(y<0,-1,0)); pv=np.where(y<0,qa-1,np.where(y>0,-1,0)); w=L!=0
        fav=np.where(fh,pl,pv)[w]; per=np.where(fh,pv,pl)[w]; r.update(linea=round(np.mean(abs(L)),2),pct_local=round(100*(y>0).sum()/max(1,(y!=0).sum()),1),pct_fav=round(100*(np.where(fh,y,-y)[w]>0).sum()/max(1,(y[w]!=0).sum()),1),roi_local=round(100*pl.mean(),1),roi_visit=round(100*pv.mean(),1),roi_fav=round(100*fav.mean(),1),roi_nofav=round(100*per.mean(),1),con_cuota=round(float(A.qh.notna().mean()),2))
    else:
        ih,ix,ia=1/A.mh.values,np.nan_to_num(1/A.mx.values),1/A.ma.values; s=ih+ix+ia; p=ih/s; pv=ia/s; w=(A.ph>A.pa).values*1.; wv=(A.ph<A.pa).values*1.; em=(A.ph==A.pa).values*(ix==0)
        L=p-pv; y=(w-wv)-L; sm=np.std((A.ph-A.pa).values); z=np.where(np.isfinite((A.eh-A.ea).values),(A.eh-A.ea).values/sm,0.); emp=ix/s; dr=np.clip(emp.mean(),0,.4); M=np.where(np.isnan(A.eh),np.nan,(1-dr)*(2*PH(z*1.0)-1)); sd=np.std(y)
        pl=w*A.mh.values-1+em; pv2=wv*A.ma.values-1+em; f=p>=pv; r.update(linea=round(p.mean(),3),pct_local=round(100*w.mean(),1),margen=round(100*(s.mean()-1),1),roi_local=round(100*pl.mean(),1),roi_visit=round(100*pv2.mean(),1),roi_fav=round(100*np.where(f,pl,pv2).mean(),1),roi_nofav=round(100*np.where(f,pv2,pl).mean(),1))
        if ix.any(): r['roi_empate']=round(100*(np.where(A.ph==A.pa,A.mx,0)-1)[A.mx.notna()].mean(),1)
    lado=merc!='total'; F=0; Z={}
    dentro=(A.t>med).values if cuarto3 else np.ones(len(A),bool)
    def mete(nom,x,ok,cent=True):
        nonlocal F
        ok=ok&dentro
        if ok.sum()<100 or (x is not None and np.std(x[ok])==0): return
        b,s,z=zcl(None if x is None else x[ok],y[ok],d[ok]); Z[nom]=z; r['b_'+nom]=round(b,3); r['z_'+nom]=round(z,2); r['n_'+nom]=int(ok.sum()); F+=(max(0,z*z-1)/ok.sum() if z>0 or nom in('sesgo','favorito','modelo') else 0)   # memoria: solo cuenta si persiste (z > 0)
    todo=np.ones(len(y),bool); ok=np.isfinite(M)&(A.ju.values>=4); y0y=y; y=ses if merc=='total' else y; mete('sesgo',None,todo); y=y0y
    if lado and merc!='ganador' : mete('favorito',L,todo)
    if merc=='ganador': mete('favorito',L,todo)
    mete('modelo',np.where(ok,M-L,0),ok)
    if ok.sum()>50: r.update(rmse_linea=round(float(np.sqrt(np.mean((y[ok])**2))),3),rmse_modelo=round(float(np.sqrt(np.mean((y[ok]+L[ok]-M[ok])**2))),3))
    yc=y-np.mean(y); s2=-1 if lado else 1
    if lado: 
        yc=y-np.mean(y)
    for nom,cl in dict(sede=[[(v,1)] if isinstance(v,str) else [] for v in A.ven],equipo=[[(h,1),(a,s2)] for h,a in zip(A.h,A.a)],arbitro=[[(x,1) for x in v] for v in A.arb],mes=[[(m,1)] for m in A.t.dt.month]).items():
        x,k=previa(cl,yc,td,k0=10 if nom!='mes' else 30); mete(nom,x,k)
    r['F']=round(F,5); r['F_x_umbral']=round(F/.0055,2); mx=max(Z,key=lambda k:abs(Z[k])) if Z else ''; r['mayor']=mx; r['mayor_z']=round(Z.get(mx,0),2); r['medidas']=len(Z)
    # azar: F esperada con z normales y su dispersión
    r['F_azar_95']=round(float(np.quantile(sum(np.maximum(0,np.random.default_rng(i).normal(size=4000)**2-1)/max(1,r.get('n_'+k,r['n'])) for i,k in enumerate(Z)),.95)),5) if Z else None
    return r
R=[]; R3=[]
for l,G in B.groupby('liga'):
    G=G.reset_index(drop=True); eh,ea,ju=modelo(G); G['eh']=eh; G['ea']=ea; G['ju']=ju; dep=G.dep.iloc[0]
    G.loc[(G.to<=0),'to']=np.nan
    for merc,ok in dict(total=G.to.notna(),handicap=G.sp.notna() if dep in('basketball','football') else G.to.isna()&False,ganador=G.mh.notna()&G.ma.notna()&((dep!='soccer')|G.mx.notna())).items():
        if ok.sum()>=MIN: R.append(mide(l,G[ok],merc)); R3.append(mide(l,G[ok],merc,True))
R=pd.DataFrame(R).sort_values('F',ascending=False).reset_index(drop=True)
# comprobación: las mismas medidas en el tercer cuarto (el último no se toca)
R3=pd.DataFrame(R3).set_index(['liga','mercado']); Q=[]; ME=['sesgo','favorito','modelo','sede','equipo','arbitro','mes']; rp=[]
for r in R.itertuples():
    o=[]
    for m in ME:
        a,b=getattr(r,'z_'+m,np.nan),R3.loc[(r.liga,r.mercado)].get('z_'+m,np.nan)
        if a==a and b==b:
            Q.append((r.liga,r.mercado,m,r.n_total,a,b,r.nota))
            if abs(a)>=2 and a*b>0 and abs(b)>=1 and (a>0 or m in('sesgo','favorito','modelo')): o.append(f'{m} {a:+.1f}/{b:+.1f}')
    rp.append('; '.join(o))
R['repite']=rp; Q=pd.DataFrame(Q,columns=['liga','mercado','medida','n','z1','z3','nota']); Q=Q[Q.nota=='']
print('correlación z 1.ª mitad con z 3.er cuarto:',round(Q.z1.corr(Q.z3),3),'n',len(Q)); w=Q[(Q.z1.abs()>=2)&((Q.z1>0)|Q.medida.isin(['sesgo','favorito','modelo']))]; print('con |z|≥2:',len(w),'repiten',int(((w.z1*w.z3>0)&(w.z3.abs()>=1)).sum()),'esperado por azar',round(.159*len(w),1))
print(Q.groupby('medida').apply(lambda g:pd.Series(dict(n=len(g),corr=round(g.z1.corr(g.z3),2),con2=int((g.z1.abs()>=2).sum()),repiten=int(((g.z1.abs()>=2)&(g.z1*g.z3>0)&(g.z3.abs()>=1)).sum()))),include_groups=False).to_string()); print(w[(w.z1*w.z3>0)&(w.z3.abs()>=1)].sort_values('n').round(2).to_string(index=False))
R.to_csv(sys.argv[2],index=False); pd.set_option('display.width',260,'display.max_rows',400)
c=['liga','mercado','n','desde','linea','con_cuota','pct_mas','roi_mas','roi_menos','roi_local','roi_visit','roi_fav','roi_nofav','rmse_linea','rmse_modelo','z_sesgo','z_favorito','z_modelo','b_modelo','z_sede','z_equipo','z_arbitro','z_mes','F_x_umbral','F_azar_95','F']
print(R[[x for x in c if x in R]].to_string(index=False)); print('ligas-mercado',len(R),'con F por encima del 95 % del azar',int((R.F>R.F_azar_95).sum()))
