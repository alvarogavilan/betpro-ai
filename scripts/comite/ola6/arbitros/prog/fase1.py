# ENTRENO y ELEGIR de las 54 variantes. El CIEGO NO se calcula aquí: solo se guardan las selecciones
import sys,pickle; sys.path.insert(0,'/home/user/ag_datos/ola6/arbitros/prog'); from modelo import *
D,P=carga(); A=(D.fecha<c2).values; B=(D.fecha<c3).values&~A; C=~A&~B; L=(D.s<18).values
co=json.load(open('/home/user/betpro-ai/scripts/comite/ncaab_arbitros/coef.json')); pc=co['media']+((D[co['orden']].values-np.array(co['mu']))/np.array(co['sd']))@np.array(co['b']); print('control M0 = coef.json: dif máx',abs(pc-P['M0'])[~A].max().round(4),'corte',np.quantile(P['M0'][A],.1).round(4),co['umbral'])
men=lambda D,k=0,c=1.87,x='pts',l='to':np.where(D[x]<D[l]+k,c-1,np.where(D[x]>D[l]+k,-1.,0.)); mas=lambda D,c=1.87:np.where(D.pts>D.to,c-1,np.where(D.pts<D.to,-1.,0.))
def est(u,f):
    n=len(u)
    if n<5: return n,np.nan,np.nan,np.nan
    m=u.mean(); d=pd.DataFrame(dict(u=u-m,f=f)).groupby('f').u.sum(); return n,100*(u>0).sum()/max((u!=0).sum(),1),100*m,m/(np.sqrt((d**2).sum())/n)
V={}   # nombre -> (máscara, ganancia, ganancia a cuota real)
qr=D.qu.where(D.qu.between(1.5,2.5),1.909); qo=D.qo.where(D.qo.between(1.5,2.5),1.909); um=men(D); ur=men(D,c=1); ur=np.where(um>0,qr-1,um); uo=mas(D); uor=np.where(uo>0,qo-1,uo)
def corte(m,q): return np.quantile(P[m][A&L] if m!='M0' else P[m][A],q)
for m in['M0','M1','M2','M3','M4','M5','M6','M7','M8','M9']:
    for q in(10,15,20): V[f'A {m} {q}%']=(L&(P[m]<=corte(m,q/100)),um,ur)
pm={m:np.full(len(D),np.nan) for m in('M1','M4','M8')}
for m in pm: pm[m][L]=movil(P[m][L],D.fecha[L].values)
for q in(10,15,20): V[f'A M1r {q}%']=(L&(pm['M1']<=q/100),um,ur)
for m in pm:
    for q in(90,85): V[f'B {m} Más ≥{q}']=(L&(pm[m]>=q/100),uo,uor)
for q in(10,20,30): V[f'C neutral M1 {q}%']=(L&D.neu.values&(P['M1']<=corte('M1',q/100)),um,ur)
mar=(D.ph-D.pa+D.sp).values; qh=D.qh.where(D.qh.between(1.5,2.5),1.909).values; qa=D.qa.where(D.qa.between(1.5,2.5),1.909).values; fl=(D.sp<0).values   # favorito local
uh=np.where(mar>0,qh-1,np.where(mar<0,-1.,0.)); ua=np.where(mar<0,qa-1,np.where(mar>0,-1.,0.)); dog=np.where(fl,ua,uh); fav=np.where(fl,uh,ua); noc=(D.sp!=0).values
for q in(10,20): V[f'D no favorito, M1 ≤{q}%']=(L&noc&(P['M1']<=corte('M1',q/100)),dog,dog)
for q in(90,80): V[f'D favorito, M1 ≥{q}%']=(L&noc&(P['M1']>=corte('M1',q/100)),fav,fav)
D['pf']=np.where(fl,D.ph,D.pa); D['pd']=np.where(fl,D.pa,D.ph); D['lf']=(D.to+D.s)/2; D['ld']=(D.to-D.s)/2
for x,l,n in(('pf','lf','favorito'),('pd','ld','no favorito')): u=men(D,x=x,l=l); V[f'E equipo {n} Menos 10% (línea deducida)']=(L&noc&(P['M1']<=corte('M1',.1)),u,u)
g=(A&L&D.m1.notna()).values if hasattr(A&L&D.m1.notna(),'values') else A&L&D.m1.notna(); X=lambda d:np.c_[np.ones(len(d)),d.to,d.s]; w=np.linalg.lstsq(X(D[g]),D.m1[g].values.astype(float),rcond=None)[0]; print('1.ª mitad esperable = ',w.round(3)); D['l1']=np.round((X(D)@w)*2)/2; D['l1']=np.where(D.l1%1==0,D.l1+np.where((X(D)@w)>D.l1,.5,-.5),D.l1); D['m1']=D.m1.astype(float); D['z1']=D.m1-X(D)@w
Dm=D.m1.notna().values; p1=np.full(len(D),np.nan); p1[Dm]=predice(D[Dm],BASE,18,'z1',30); P['H1']=p1; u1=men(D,x='m1',l='l1')
for q in(10,20): V[f'F 1.ª mitad {q}% (línea deducida)']=(L&Dm&(p1<=np.nanquantile(p1[A&L],q/100)),u1,u1)
W=rasgos(pd.read_pickle(S+'fem.pkl')); W=W[W.s<18].reset_index(drop=True); pw=fit(D[A&L],BASE)(W); W['p']=pw; r=movil(pw,W.fecha.values,3000); WA=(W.fecha<c3).values; WB=(W.fecha<'2023-08-01').values&~WA; WC=~WA&~WB
wu=np.where(men(W)>0,W.qu.clip(1.5,2.5).fillna(1.87)-1,men(W)); wo=np.where(mas(W)>0,W.qo.clip(1.5,2.5).fillna(1.87)-1,mas(W)); VW={}
for q in(10,20): VW[f'G femenino Menos ≤{q}%']=(r<=q/100,wu,wu)
for q in(90,80): VW[f'G femenino Más ≥{q}%']=(r>=q/100,wo,wo)
print('variantes',len(V)+len(VW)); f='  {:42s} ENTRENO n {:5d} {:5.1f}% {:+6.1f}% z{:+5.2f} | ELEGIR n {:5d} {:5.1f}% {:+6.1f}% z{:+5.2f} gana {:+6.1f} | real {:+5.1f}/{:+5.1f} {}'
R=[]
for VV,DD,a,b in((V,D,A,B),(VW,W,WA,WB)):
    for n,(m,u,v) in VV.items():
        ea=est(u[m&a],DD.fecha[m&a].values); eb=est(u[m&b],DD.fecha[m&b].values); pasa=ea[0]>=100 and eb[0]>=100 and min(ea[2],eb[2])>0 and min(ea[3],eb[3])>=1; R.append((n,pasa,ea,eb,u[m&b].sum())); print(f.format(n,*ea,*eb,u[m&b].sum(),100*v[m&a].mean(),100*v[m&b].mean(),'PASA' if pasa else ''))
print('corr predicción↔(puntos−línea), h<18:',{m:(round(np.corrcoef(P[m][A&L],D.z[A&L].clip(-45,45))[0,1],4),round(np.corrcoef(P[m][B&L],D.z[B&L].clip(-45,45))[0,1],4)) for m in FS})
m0=next(x for x in R if x[0]=='A M0 10%'); cand=[x for x in R if x[0][0]=='A' and x[1] and x[0]!='A M0 10%' and x[4]>m0[4] and x[3][1]>=m0[3][1]-.5]; cand.sort(key=lambda x:-x[4]); print('M0 elegir',m0[3],round(m0[4],1)); print('candidatas A',[(x[0],round(x[4],1),round(x[3][1],1)) for x in cand]); fin=[x[0] for x in cand[:3]]+[x[0] for x in R if x[0][0] not in 'AE' and x[1]]; print('VAN A CIEGO',fin)
pickle.dump(dict(D=D,P=P,V=V,W=W,VW=VW,fin=fin),open(S+'fase1.pkl','wb')); json.dump(fin,open(S+'finalistas.json','w'),ensure_ascii=False)
