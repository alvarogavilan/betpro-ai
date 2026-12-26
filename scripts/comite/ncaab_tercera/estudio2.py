# Uso: estudio2.py <ncaab.pkl> <caja.pkl> <ncaaw.pkl> <dir quin> [ciego]
import sys,os,gzip,json,glob; exec(compile(open(os.path.dirname(os.path.abspath(__file__))+'/base.py').read(),'base','exec'))
CIEGO=len(sys.argv)>5 and sys.argv[5]=='ciego'; V=[]; ok=val.values; f=D.f.values; N=D.neu.values
def pr(fam,nom,sel,u):
    U=D[u].values if isinstance(u,str) else u; r=[]
    s=lambda x,y:np.asarray(sel(x) if callable(sel) else sel,bool)&(f==y)
    a,b=inf(U[s(1,1)]),inf(U[s(1,2)]); p=a[3]>1 and b[3]>1; l=f'{fam:>2} {nom:58s}| {tx(a)} | {tx(b)}'+(' *PASA*' if p else '')
    if p and CIEGO: s3=s(2,3); l+=f' | CIEGO {tx(inf(U[s3]))} '+' '.join(f'{y}:{100*np.nanmean(U[s3&(D.temp.values==y)]):+.0f}' for y in sorted(set(D.temp.values[s3])))
    V.append(p); print(l,flush=True)
def cola(x,p,alto,base=None):
    x=np.asarray(x,float); b=ok if base is None else np.asarray(base)&ok
    def s(fase):
        r=x[b&(f<=fase)&~np.isnan(x)]; u=np.quantile(r,1-p if alto else p); return b&((x>=u) if alto else (x<=u))
    return s
def memoL(claves,valores,vm,K):
    """claves/valores: dict lado->array por partido; devuelve memoria por lado (días anteriores)"""
    H={}; o={s:np.full(len(D),np.nan) for s in claves}; dd=D.dia.values; i=0; m=len(D)
    while i<m:
        j=i
        while j<m and dd[j]==dd[i]: j+=1
        for s in claves:
            for r in range(i,j):
                k=claves[s][r]
                if k in H: S,Q,d=H[k]; w=.5**((dd[i]-d)/vm); o[s][r]=S*w/(Q*w+K)
        for s in claves:
            for r in range(i,j):
                k=claves[s][r]; v=valores[s][r]
                if k is not None and v==v: S,Q,d=H.get(k,(0,0,dd[i])); w=.5**((dd[i]-d)/vm); H[k]=(S*w+v,Q*w+1,dd[i])
        i=j
    return o
h,a=D.h.values,D.a.values; zs,zt=D.zs.values,D.z.values; mm=D.fecha.dt.month.values
nn=lambda c,x:[k if b else None for k,b in zip(x,c)]
p=memoL({'h':nn(~N,h)},{'h':zs},730,20)['h']; pr(16,'local que rinde de más en casa → local',cola(p,.1,True,~N),'uH'); pr(16,'local que rinde de menos en casa → visitante',cola(p,.1,False,~N),'uA')
p=memoL({'a':nn(~N,a)},{'a':-zs},730,20)['a']; pr(16,'visitante que rinde de más fuera → visitante',cola(p,.1,True,~N),'uA'); pr(16,'visitante que rinde de menos fuera → local',cola(p,.1,False,~N),'uH')
o=memoL({'h':nn(N,h),'a':nn(N,a)},{'h':zs,'a':-zs},730,20); p=o['h']-o['a']; pr(16,'neutral: diferencia alta → local',cola(p,.1,True,N),'uH'); pr(16,'neutral: diferencia baja → visitante',cola(p,.1,False,N),'uA')
kh=list(zip(h,mm)); ka=list(zip(a,mm)); o=memoL({'h':kh,'a':ka},{'h':zs,'a':-zs},730,20)
# solo años anteriores: la memoria del mes incluye también días anteriores del mismo mes (conocidos)
p=o['h']-o['a']; pr(16,'equipo en ese mes: diferencia alta → local',cola(p,.1,True),'uH'); pr(16,'equipo en ese mes: diferencia baja → visitante',cola(p,.1,False),'uA')
o=memoL({'h':kh,'a':ka},{'h':zt,'a':zt},730,20); p=o['h']+o['a']; pr(17,'equipos en ese mes, total bajo → Menos',cola(p,.1,False),'uM'); pr(17,'ídem, total alto → Más',cola(p,.1,True),'uO')
# 18 plantilla
Mi={}; Ro={}; fe=dict(zip(D.id,zip(D.temp,D.dia)))
for x in sorted(glob.glob(sys.argv[4]+'/quinteto__ncaab_*.gz')):
    for l in gzip.open(x,'rt'):
        if len(l)<5: continue
        d=json.loads(l); i=int(d['id'])
        if i not in fe: continue
        t,dd=fe[i]
        for s in ('home','away'):
            e=(d.get('eq') or {}).get(s) or {}
            if not e.get('id') or not e.get('j'): continue
            e_=int(e['id']); k=(e_,t)
            if k not in Ro or dd<Ro[k][0]: Ro[k]=(dd,{j[0] for j in e['j']})
            M=Mi.setdefault(k,{})
            for j in e['j']:
                try: M[j[0]]=M.get(j[0],0)+float(j[2])
                except Exception: pass
def cont(e,t):
    r,m=Ro.get((e,t)),Mi.get((e,t-1))
    if not r or not m or sum(m.values())<3000 or len(r[1])<7: return np.nan
    return sum(v for k,v in m.items() if k in r[1])/sum(m.values())
CO={k:cont(*k) for k in Ro}; c1=np.array([CO.get((x,t),np.nan) for x,t in zip(h,D.temp)]); c2=np.array([CO.get((x,t),np.nan) for x,t in zip(a,D.temp)]); ini=((D.h_nj<=5)&(D.a_nj<=5)).values
print('con dato de plantilla',int((ok&ini&~np.isnan(c1+c2)).sum()),'continuidad media por temporada',{t:round(np.nanmean([v for (e,y),v in CO.items() if y==t]),2) for t in range(2012,2027)})
df=c1-c2; pr(18,'inicio: a favor de la plantilla que sigue',cola(np.abs(df),.2,True,ini),np.where(df>0,D.uH,D.uA)); pr(18,'inicio: en contra',cola(np.abs(df),.2,True,ini),np.where(df>0,D.uA,D.uH))
su=c1+c2
for t,al in (('los dos muy nuevos',False),('los dos muy hechos',True)):
    pr(18,f'inicio: {t} → Menos',cola(su,.2,al,ini),'uM'); pr(18,f'inicio: {t} → Más',cola(su,.2,al,ini),'uO')
# 19 revancha
P={}; dp=np.full(len(D),np.nan); zp=np.full(len(D),np.nan); sp=np.full(len(D),np.nan)
for r,(x,y,t,d) in enumerate(zip(h,a,D.temp.values,D.dia.values)):
    k=(min(x,y),max(x,y),t)
    if k in P: d0,z0_,s0,h0=P[k]; dp[r]=d-d0; zp[r]=z0_; sp[r]=s0 if h0==x else -s0
    P[k]=(d,zt[r],zs[r],x)
s=(dp<=14)&(dp>0)&ok; pr(19,'se vieron hace ≤ 14 días → Menos',s,'uM'); pr(19,'ídem → Más',s,'uO'); pr(19,'el previo quedó muy por debajo de la línea → Menos',cola(zp,.1,False),'uM'); pr(19,'el previo quedó muy por encima → Más',cola(zp,.1,True),'uO')
pr(19,'a favor del que mejor lo hizo en el previo',cola(np.abs(sp),.2,True),np.where(sp>0,D.uH,D.uA)); pr(19,'en contra del que mejor lo hizo',cola(np.abs(sp),.2,True),np.where(sp>0,D.uA,D.uH))
# 20 turno
tn=D.sort_values('t').groupby([sed,'dia']).cumcount().reindex(D.index).values; tt=D.groupby([sed,'dia']).id.transform('size').values
for t,s in (('primer partido del día',(tn==0)&(tt>=2)),('cuarto partido o posterior',tn>=3)): pr(20,f'neutral, {t} → Menos',s&N&ok,'uM'); pr(20,f'neutral, {t} → Más',s&N&ok,'uO')
# 22 apertura frente a cierre
kn=[x if b else None for x,b in zip(sv,N)]; pn=memo(kn,zt,730,10); s=N&ok&(pn<=-3.19)&D.too.notna().values; ua=np.where(D.pts<D.too,.909,np.where(D.pts>D.too,-1.,0)); uc=np.where(D.pts<D.to,.909,np.where(D.pts>D.to,-1.,0))
if CIEGO:
    for y in (1,2,3): x=s&(f==y); print(f'22 pista aprobada fase {y}: apertura {tx(inf(ua[x]))} | cierre {tx(inf(uc[x]))} | cierre − apertura {(D.to-D.too)[x].mean():+.2f}')
# 21 mujeres
MZ=(sv.copy(),zt.copy(),D.dia.values.copy()); W=pd.read_pickle(sys.argv[3]); W['fecha']=pd.to_datetime(W.fecha); W=W.sort_values(['fecha','t']).reset_index(drop=True); W['neu']=W.neu.astype(bool); W['pts']=W.ph+W.pa; W['dia']=(W.fecha-pd.Timestamp('2000-01-01')).dt.days
wv=(W.to.between(80,200)&(W.pts>=60)&W.sp.notna()).values; W['z']=(W.pts-W.to).clip(-45,45).where(wv); m=W.ph-W.pa+W.sp; W['zs']=m.clip(-45,45).where(wv); qq=lambda c:W[c].where(W[c].between(1.6,2.3),1.87)
g=lambda x,c:np.where(~wv,np.nan,np.where(x>0,qq(c)-1,np.where(x<0,-1.,0))); W['uM']=g(W.to-W.pts,'qu'); W['uO']=g(W.pts-W.to,'qo'); W['uH']=g(m,'qh'); W['uA']=g(-m,'qa')
seg={}; w1=np.zeros(len(W)); w2=np.zeros(len(W))
for r,(x,y,d) in enumerate(zip(W.h,W.a,W.dia)):
    for e,q_ in ((x,w1),(y,w2)): u=seg.get(e,(-9,0)); k=u[1]+1 if d-u[0]==1 else 0; q_[r]=k; seg[e]=(d,k)
W['nv']=W.groupby([W.temp,np.minimum(W.h.astype(int),W.a.astype(int)),np.maximum(W.h.astype(int),W.a.astype(int))]).cumcount()
# memoria masculina de la pista a la fecha del partido femenino
S={}; mv=np.full(len(W),np.nan); i=0; sw=[None if x is None or x!=x else str(x) for x in W.sede]
for r,(s_,d) in enumerate(zip(sw,W.dia)):
    while i<len(MZ[0]) and MZ[2][i]<d:
        if MZ[0][i] is not None and MZ[1][i]==MZ[1][i]: A_,B_,c=S.get(MZ[0][i],(0,0,MZ[2][i])); q_=.5**((MZ[2][i]-c)/730); S[MZ[0][i]]=(A_*q_+MZ[1][i],B_*q_+1,MZ[2][i])
        i+=1
    if s_ in S: A_,B_,c=S[s_]; q_=.5**((d-c)/730); mv[r]=A_*q_/(B_*q_+10)
D=W; ok=wv; N=W.neu.values; f=np.where(W.fecha<'2023-01-01',1,np.where(W.temp<=2022,2,3)); f=np.where(W.temp<2021,0,f)
print('mujeres con línea',int(ok.sum()),'a ciegas (2 fases): Menos',tx(inf(W.uM[(f<3)&(f>0)].values)),'Más',tx(inf(W.uO[(f<3)&(f>0)].values)),'neutral Menos',tx(inf(W.uM[(f<3)&(f>0)&N].values)))
pr(21,'mujeres, neutral → Menos',N&ok,'uM'); pr(21,'mujeres, neutral → Más',N&ok,'uO'); s=(np.maximum(w1,w2)>=1)&ok; pr(21,'mujeres, 2+ días seguidos → Menos',s,'uM'); pr(21,'ídem → Más',s,'uO'); pr(21,'mujeres, tercer partido → Menos',(W.nv>=2).values&ok,'uM')
pr(21,'mujeres, pista que resta a los hombres → Menos',cola(mv,.2,False),'uM'); pr(21,'mujeres, pista que suma a los hombres → Más',cola(mv,.2,True),'uO')
p=memoL({'x':sw},{'x':W.z.values},730,10)['x']; pr(21,'mujeres, memoria de su pista baja → Menos',cola(p,.2,False),'uM'); pr(21,'mujeres, memoria de su pista alta → Más',cola(p,.2,True),'uO')
s=(W.sp.abs()>=20).values&ok; pr(21,'mujeres, favorito ≥ 20 → a favor',s,np.where(W.sp<0,W.uH,W.uA)); pr(21,'ídem → en contra',s,np.where(W.sp<0,W.uA,W.uH))
p=memoL({'h':nn(~N,W.h.values)},{'h':W.zs.values},730,10)['h']; pr(21,'mujeres, local que rinde de más en casa → local',cola(p,.2,True,~N),'uH')
print('variantes',len(V),'pasan',sum(V))
