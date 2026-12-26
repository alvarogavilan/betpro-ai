# Uso: estudio3.py <ncaab.pkl> <caja.pkl> <dir xlsx sbr> [ciego]
import sys,os,glob; AQ=os.path.dirname(os.path.abspath(__file__)); src=open(AQ+'/estudio2.py').read()
exec(compile(open(AQ+'/base.py').read(),'base','exec')); CIEGO=len(sys.argv)>4 and sys.argv[4]=='ciego'; V=[]; ok=val.values; f=D.f.values; N=D.neu.values
exec(compile(src[src.index('def pr('):src.index("h,a=D.h.values")],'utiles','exec')); sys.path.insert(0,os.path.join(AQ,'../ncaab_arbitros')); import afinada
h,a=D.h.values,D.a.values; zs,zt=D.zs.values,D.z.values; tp=D.temp.values
of=[[y for y in x.split('|') if y][:3] if isinstance(x,str) else [] for x in D.ofic]; bx=(D.h_fga>=25).values; ft=np.where(bx,D.h_fta+D.a_fta,np.nan); fo=np.where(bx,D.h_pf+D.a_pf,np.nan)
# árbitros: predicción de la regla aprobada, tendencia propia, memoria de 10 días, experiencia y familiaridad
E=afinada.nuevo(); R={}; bft={}; af=np.full(n,np.nan); tr=np.full(n,np.nan); z10=np.full(n,np.nan); exp=np.full(n,np.nan); fam=np.full(n,np.nan); i=0
while i<n:
    j=i
    while j<n and dia[j]==dia[i]: j+=1
    for r in range(i,j):
        o=of[r]
        if len(o)<2: continue
        if ok[r]:
            p=afinada.prediccion(E,o,[h[r],a[r]],D.to.values[r],D.sp.values[r],tp[r]); af[r]=np.nan if p is None else p
        H=[R.get(x,[]) for x in o]; exp[r]=min(map(len,H)); tr[r]=np.mean([sum(y[1] for y in x)/(len(x)+20) for x in H])
        c=[y[2] for x in H for y in x[-12:] if dia[i]-y[0]<=10 and y[2]==y[2]]; z10[r]=sum(c)/(len(c)+6)
        fam[r]=sum((h[r] in y[3])-(a[r] in y[3]) for x in H for y in x[-200:] if dia[i]-y[0]<=730)
    afinada.dia(E,[dict(refs=of[r],fta=ft[r],fou=fo[r],eq=[h[r],a[r]]) for r in range(i,j)],tp[i],dia[i])
    for r in range(i,j):
        b=bft.setdefault(tp[r],[0,0]); x=ft[r]-b[0]/b[1] if b[1]>=50 and ft[r]==ft[r] else 0.
        for y in of[r]: R.setdefault(y,[]).append((dia[i],x,zt[r],(h[r],a[r])))
    for r in range(i,j):
        if ft[r]==ft[r]: b=bft[tp[r]]; b[0]+=ft[r]; b[1]+=1
    i=j
kn=[x if b else None for x,b in zip(sv,N)]; pn=memo(kn,zt,730,10); p3=memo(kn,(D.h_x3+D.a_x3).values,730,10); UM=afinada.COEF['umbral']; ya=(af<=UM)|(N&(pn<=-3.19))
print('regla de árbitros, partidos que elige',int((af<=UM).sum()),'| pista',int((ok&N&(pn<=-3.19)).sum()))
par={}; nv=np.zeros(n); dp=np.full(n,99.)
for r in range(n):
    k=(min(h[r],a[r]),max(h[r],a[r]),tp[r])
    if k in par: c,d_=par[k]; nv[r]=c; dp[r]=dia[r]-d_
    par[k]=(nv[r]+1,dia[r])
X=np.column_stack([np.nan_to_num(v) for v in (tr,pn,p3,z10,N,np.fmax(D.h_seg,D.a_seg)>=1,np.fmax(D.h_seg,D.a_seg)>=2,nv>=2,dp<=14,(D.h_r3+D.a_r3).fillna((D.h_r3+D.a_r3).median()),D.to,D.sp.abs())]).astype(float); nom='trío,pista,pista3,trío10,neutral,2días,3días,tercero,revancha,triple,línea,hándicap'.split(',')
def aj(t,p):
    mu,sd=X[t].mean(0),X[t].std(0)+1e-9; A_=(X[t]-mu)/sd; b=np.linalg.solve(A_.T@A_+300*np.eye(A_.shape[1]),A_.T@(zt[t]-zt[t].mean())); return zt[t].mean()+((X[p]-mu)/sd)@b,b
P=np.full(n,np.nan); 
for y in sorted(set(tp[f==1])): P[ok&(tp==y)],_=aj(ok&(f==1)&(tp!=y),ok&(tp==y))
P[ok&(f==2)],b1=aj(ok&(f==1),ok&(f==2)); print('pesos ENTRENO',dict(zip(nom,b1.round(2))),'| r en ELEGIR',np.corrcoef(P[ok&(f==2)],zt[ok&(f==2)])[0,1].round(3))
if CIEGO: P[ok&(f==3)],_=aj(ok&(f<3),ok&(f==3))
for t,p,al,u in (('Menos 10 %',.1,False,'uM'),('Menos 5 %',.05,False,'uM'),('Más 10 %',.1,True,'uO')): pr(23,'todo junto → '+t,cola(P,p,al),u)
pr(23,'todo junto, sin los de las dos reglas → Menos 10 %',lambda x:cola(P,.1,False)(x)&~ya,'uM')
s=(exp<15)&(tp>=2010)&ok&~np.isnan(exp); s=(exp<15)&(tp>=2014)&ok; pr(24,'trío con un árbitro nuevo → Menos',s,'uM'); pr(24,'trío con un árbitro nuevo → Más',s,'uO')
pr(25,'trío conocido del local → local',cola(fam,.1,True),'uH'); pr(25,'trío conocido del visitante → visitante',cola(fam,.1,False),'uA')
# 27, 28
pri=D[~N].groupby('h').temp.min(); q1=(D.h.map(pri)==D.temp).values&(tp>=2010); q2=(D.a.map(pri)==D.temp).values&(tp>=2010); s=(q1!=q2)&ok; pr(27,'recién llegado a primera → a favor',s,np.where(q1,D.uH,D.uA)); pr(27,'recién llegado a primera → en contra',s,np.where(q1,D.uA,D.uH))
s=(D.tipo==3).values&ok; pr(28,'postemporada → Menos',s,'uM'); pr(28,'postemporada → Más',s,'uO')
# 26 segunda parte
H2={}
for x in sorted(glob.glob(sys.argv[3]+'/ncaa-basketball-*.xlsx')):
    y=pd.read_excel(x); y0=int(os.path.basename(x)[16:20]); M=np.column_stack([pd.to_numeric(y[c],errors='coerce').values for c in ('Date','Final','2H')])
    for i in range(0,len(M)-1,2):
        (d,fa,l1),(_,fb,l2)=M[i],M[i+1]
        if d!=d or fa!=fa or fb!=fb or l1!=l1 or l2!=l2: continue
        d=int(d); H2.setdefault((f'{y0 if d//100>=9 else y0+1}-{d//100:02d}-{d%100:02d}',frozenset((int(fa),int(fb)))),[]).append(((fa,l1),(fb,l2)))
cl=[(d.strftime('%Y-%m-%d'),frozenset((int(x),int(y)))) for d,x,y in zip(D.fecha,D.ph,D.pa)]; cn=pd.Series(cl).value_counts(); t2=np.full(n,np.nan); s2=np.full(n,np.nan)
for r,c in enumerate(cl):
    if c in H2 and len(H2[c])==1 and cn[c]==1 and D.ph.values[r]!=D.pa.values[r]:
        (fa,l1),(fb,l2)=H2[c][0]; T,S=max(l1,l2),min(l1,l2)
        if 45<=T<=110 and S<=30: fav=fa if l1<l2 else fb; t2[r]=T; s2[r]=-S if fav==D.ph.values[r] else S
# marcador al descanso por equipo: fichero de ESPN (parciales) no está en la tabla; se usa el total de la 1.ª parte y las columnas 1st de SBR
H1={}
for x in sorted(glob.glob(sys.argv[3]+'/ncaa-basketball-*.xlsx')):
    y=pd.read_excel(x); y0=int(os.path.basename(x)[16:20]); M=np.column_stack([pd.to_numeric(y[c],errors='coerce').values for c in ('Date','Final','1st')])
    for i in range(0,len(M)-1,2):
        (d,fa,l1),(_,fb,l2)=M[i],M[i+1]
        if d==d and fa==fa and fb==fb: d=int(d); H1[(f'{y0 if d//100>=9 else y0+1}-{d//100:02d}-{d%100:02d}',frozenset((int(fa),int(fb))))]={fa:l1,fb:l2}
m2=np.array([ (p_-H1[c].get(p_,np.nan))-(q_-H1[c].get(q_,np.nan)) if x==x else np.nan for c,p_,q_,x in zip(cl,D.ph.values,D.pa.values,t2)]); r2=(D.pts-D.m1).values-t2; e2=m2+s2
g2=lambda x:np.where(np.isnan(x),np.nan,np.where(x>0,.909,np.where(x<0,-1.,0))); f0,ok0=f,ok; f=np.where(tp<=2012,1,np.where(tp<=2016,2,3)); ok=~np.isnan(t2)&~np.isnan(m2); print('2.ª parte con línea',int(ok.sum()),'a ciegas Menos',tx(inf(g2(-r2)[ok&(f<3)])),'local',tx(inf(g2(e2)[ok&(f<3)])))
o=memoL({'h':h,'a':a},{'h':np.clip(r2,-30,30),'a':np.clip(r2,-30,30)},730,20); p=o['h']+o['a']; pr(26,'equipos de 2.ª parte floja → Menos en la 2.ª',cola(p,.1,False),g2(-r2)); pr(26,'equipos de 2.ª parte fuerte → Más en la 2.ª',cola(p,.1,True),g2(r2))
o=memoL({'h':h,'a':a},{'h':np.clip(e2,-30,30),'a':-np.clip(e2,-30,30)},730,20); p=o['h']-o['a']; pr(26,'el local mejora tras el descanso → local en la 2.ª',cola(p,.1,True),g2(e2)); pr(26,'el visitante mejora tras el descanso → visitante en la 2.ª',cola(p,.1,False),g2(-e2))
if CIEGO:
    f,ok=f0,ok0; J=pd.read_pickle(os.environ['SALIDA_SEL']); assert (J['id']==D.id.values).all(); sl={k:v for k,v in J['sel'].items()}
    for p in (.1,.05): sl[f'todo junto → Menos {p:.0%}']=cola(P,p,False)(2)
    b=ok&(f==3); print('ciego a ciegas Menos',tx(inf(D.uM.values[b])),'| regla de árbitros',tx(inf(D.uM.values[b&(af<=UM)])),'| pista',tx(inf(D.uM.values[b&N&(pn<=-3.19)])))
    for k,s in sl.items(): s=s&b; print(k,'\n   en las reglas ya aprobadas',tx(inf(D.uM.values[s&ya])),'| FUERA de ellas',tx(inf(D.uM.values[s&~ya])))
    pd.to_pickle(dict(id=D.id.values,sel=sl,P=P,ya=ya,af=af,X=X,nom=nom,pn=pn,zt=zt,ok=b|(ok&(f<3)),dia=dia),os.environ['SALIDA_SEL']+'.fin')
print('variantes',len(V),'pasan',sum(V))
