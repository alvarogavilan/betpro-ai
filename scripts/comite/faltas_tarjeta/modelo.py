"""Parte 1: ¿la falta k sube la probabilidad de tarjeta o solo retrata al duro? Modelo en directo y dinero ESTIMADO. Uso: modelo.py <carpeta> [ciego]"""
import sys,json,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss
D=sys.argv[1]; CIE=len(sys.argv)>2; J=pd.read_pickle(D+'/J.pkl'); Fa=pd.read_pickle(D+'/Fa.pkl'); Fo=pd.read_pickle(D+'/Fo.pkl')
J=J.drop_duplicates(['ev','a']); z0=lambda s:s.fillna(0.); FL=((z0(J.l_fc)+240)/(z0(J.l_n)+10))/22; YL=((z0(J.l_y)+42)/(z0(J.l_n)+10))/22
Q=pd.DataFrame({'ev':J.ev,'a':J.a,'gp':J.gp,'am':z0(J.am),'nom':J.nom,'jn':z0(J.j_n),
 'ly':np.log((z0(J.j_y)+15*YL)/(z0(J.j_n)+15)/YL),'lf':np.log((z0(J.j_fc)+5*FL)/(z0(J.j_n)+5)/FL),'su':np.log((z0(J.j_y)+2)/(z0(J.j_esp)+2)),
 'ar':np.log((z0(J.a_y)+15*YL*22)/(z0(J.a_n)+15)/(YL*22)),'lg':np.log(YL/.19),'rs':np.log((z0(J.r_fs)+5*FL*11)/(z0(J.r_n)+5)/(FL*11)),'ey':np.log((z0(J.e_y)+5*YL*11)/(z0(J.e_n)+5)/(YL*11))}); Q['ape']=((Q.am%5)==4)*1.
for g in('cen','lat','med','ban','del'): Q['p_'+g]=(Q.gp==g)*1.
def prep(d):
    d=d.merge(Q,on=['ev','a']); d=d[d.gp!='por'].copy(); d['fase']=np.where(d.f<'2025-07-01','E',np.where(d.f<'2026-07-01','L','C')); d['anio']=d.f.str[:4]; return d
Fa,Fo=prep(Fa),prep(Fo); 
if not CIE: Fa=Fa[Fa.fase!='C']; Fo=Fo[Fo.fase!='C']
print('partidos',Fo.ev.nunique(),Fo.groupby('fase').ev.nunique().to_dict(),'faltas',len(Fa),'fotos',len(Fo))
# --- 1 · lo que pasa de verdad
R=Fa[Fa.esta==0]; mm=lambda d:pd.cut(d.m,[-1,15,30,45,60,75,80,130],labels=['0-15','15-30','30-45','45-60','60-75','75-80','80+'])
print('\nHizo la falta k y NO se la sacaron: % que ve tarjeta DESPUÉS (y sigue contando si lo cambian)'); print((100*R.assign(b=mm(R),k=R.k.clip(upper=5)).pivot_table(index='b',columns='k',values='luego')).round(1).to_string()); print(R.assign(b=mm(R),k=R.k.clip(upper=5)).pivot_table(index='b',columns='k',values='luego',aggfunc='size').to_string())
print('\n% de faltas que se llevan la tarjeta EN ESE lance, por orden de falta y minuto'); print((100*Fa.assign(b=mm(Fa),k=Fa.k.clip(upper=5)).pivot_table(index='b',columns='k',values='esta')).round(1).to_string())
# --- 2 · ¿reiteración o retrato? misma falta, mismo jugador
B=['ly','lf','su','ar','lg','ey','rs']; P=['p_cen','p_lat','p_med','p_ban','p_del']; mn=lambda d:pd.DataFrame({'m1':d.m/90,'m2':(d.m/90)**2,'m80':(d.m>=80)*1.,'gan':(d.dif>0)*1.,'per':(d.dif<0)*1.,'d2':(d.dif.abs()>=2)*1.,'tm':d.tm.clip(upper=5),'tr':d.tr.clip(upper=5),'sup':1.-d.tit},index=d.index)
class aj:   # logística por Newton con errores agrupados por partido
    def __init__(o,d,y,X):
        A=np.column_stack([np.ones(len(X)),X.astype(float).values]); y=y.values.astype(float); b=np.zeros(A.shape[1])
        for _ in range(12): p=1/(1+np.exp(-A@b)); H=(A*(p*(1-p))[:,None]).T@A+1e-6*np.eye(len(b)); b+=np.linalg.solve(H,A.T@(y-p))
        U=pd.DataFrame(A*(y-p)[:,None]).groupby(pd.factorize(d.ev)[0]).sum().values; V=np.linalg.inv(H); V=V@(U.T@U)@V; i=['const']+list(X.columns); o.params=pd.Series(b,i); o.tvalues=o.params/np.sqrt(np.diag(V))
d=Fa; dk=pd.DataFrame({f'k{i}':((d.k==i) if i<5 else (d.k>=5))*1. for i in range(2,6)},index=d.index); rp=((d.m-d.ant)<=10).astype(float).rename('rapida')
r0=aj(d,d.esta,dk); r1=aj(d,d.esta,pd.concat([dk,mn(d)],axis=1)); r2=aj(d,d.esta,pd.concat([dk,rp,pd.DataFrame({'propio':(d.zona==2)*1.,'banda':(d.zona==3)*1.,'area':(d.zona==4)*1.,'mano_u_otra':(d.zona==0)*1.}),mn(d),d[B+P+['ape']]],axis=1))
print('\nP(tarjeta en la falta): multiplicador de momios frente a la 1.ª falta (z)'); 
for n,r in(('sin controlar',r0),('minuto y marcador',r1),('+ jugador, árbitro, puesto',r2)): print(f'  {n:28s}',' '.join(f'{k} ×{np.exp(r.params[k]):.2f} (z {r.tvalues[k]:+.1f})' for k in dk))
print('  resto:',' '.join(f'{k} {r2.params[k]:+.2f} (z {r2.tvalues[k]:+.1f})' for k in r2.params.index if k not in dk and k!='const'))
# mismo jugador consigo mismo: media de tarjeta por falta en sus OTROS partidos, por minuto
g=d.groupby('a').agg(s=('esta','sum'),n=('esta','size')); h=d.groupby(['a','ev']).agg(s=('esta','sum'),n=('esta','size')).reset_index().merge(g.reset_index(),on='a',suffixes=('','t')); h['prop']=(h.st-h.s)/(h.nt-h.n); h=h[h.nt-h.n>=20]; w=d.merge(h[['a','ev','prop']],on=['a','ev']); mb=d.groupby((d.m//10).clip(upper=9)).esta.mean()/d.esta.mean(); w['e']=w.prop*(w.m//10).clip(upper=9).map(mb)
print('\nEl mismo jugador en sus otros partidos (≥ 20 faltas): real / esperado'); [print(f'  falta {k}: n {len(q)} real {100*q.esta.mean():.1f}% esperado {100*q.e.mean():.1f}% ×{q.esta.mean()/q.e.mean():.2f} z {(q.esta.sum()-q.e.sum())/np.sqrt((q.e*(1-q.e)).sum()):+.1f}') for k,q in w.groupby(w.k.clip(upper=6))]
print('\nDónde fue la falta: % con tarjeta en el lance y % después si no'); print(Fa.assign(z=Fa.zona.map({0:'otra',1:'campo rival (presión)',2:'campo propio',3:'banda',4:'área'})).groupby('z').agg(n=('esta','size'),esta=('esta','mean')).join(R.assign(z=R.zona.map({0:'otra',1:'campo rival (presión)',2:'campo propio',3:'banda',4:'área'})).groupby('z').luego.mean()).round(3).to_string())
# --- 3 · modelo en directo sobre las fotos
def feats(d,niv=3):
    t=(95-d.m).clip(lower=1); X=pd.DataFrame({'lt':np.log(t/50),'t':t/50,'sup':1.-d.tit,'sj':(1.-d.tit)*d.jug.clip(upper=45)/45},index=d.index)
    for c in B[:2]+['ar','lg','ey','rs']+P: X[c]=d[c]
    if niv>=2:
        k=d.k; X['k1']=(k>=1)*1.; X['k2']=(k>=2)*1.; X['k3']=(k>=3)*1.; X['k4']=(k>=4)*1.; X['kt']=k.clip(upper=4)*np.log(t/50); X['k10']=d.k10.clip(upper=3); X['jf']=d.jf; X['jft']=d.jf*np.log(t/50)
    if niv>=3: X['su']=d.su; X['ksu']=d.su*k.clip(upper=4); X['kar']=d.ar*k.clip(upper=4); X['gan']=(d.dif>0)*1.; X['per']=(d.dif<0)*1.; X['d2']=(d.dif.abs()>=2)*1.; X['gt']=X.gan*(d.m>=70); X['pt']=X.per*(d.m>=70); X['tm']=d.tm.clip(upper=5); X['tr']=d.tr.clip(upper=5); X['ape']=d.ape
    return X
Fo['jf']=0.; R['jf']=1.; R['y']=R.luego; cc=[c for c in Fo.columns if c in R.columns]; E=pd.concat([Fo.loc[Fo.fase=='E',cc],R.loc[R.fase=='E',cc]]); M={}
for niv in(1,2,3):
    X=feats(E,niv).astype('float32'); mu,sd=X.mean(),X.std()+1e-6; m=LogisticRegression(C=1.,max_iter=300).fit((X-mu)/sd,E.y); M[niv]=(m,mu,sd)
    pr=lambda d,m=m,mu=mu,sd=sd,niv=niv:m.predict_proba((feats(d,niv).astype('float32')-mu)/sd)[:,1]; Fo[f'p{niv}']=pr(Fo); R=R.assign(**{f'p{niv}':pr(R)})
for f in 'ELC':
    q=Fo[Fo.fase==f]
    if len(q): print(f'\n{f}: log-loss solo jugador+tiempo {log_loss(q.y,q.p1):.5f} · + faltas {log_loss(q.y,q.p2):.5f} · + todo {log_loss(q.y,q.p3):.5f} (n {len(q)}, real {100*q.y.mean():.2f}% previsto {100*q.p3.mean():.2f}%)')
print('coeficientes (tipificados)',{c:round(float(b),3) for c,b in zip(feats(E.head(2),3).columns,M[3][0].coef_[0])})
print('\nCalibración del modelo completo'); bi=[0,.03,.06,.1,.15,.2,.25,.3,.4,1]
for n,S in(('fotos',Fo),('tras falta sin tarjeta',R.assign(y=R.luego))):
    for f in 'ELC':
        q=S[S.fase==f]
        if len(q): print(' ',n,f,' | '.join(f'{100*x.p3.mean():.1f}→{100*x.y.mean():.1f} ({len(x)})' for _,x in q.groupby(pd.cut(q.p3,bi)) if len(x)>=30))
# --- 4 · dinero en directo, ESTIMADO, último año natural (2026)
S=R.assign(y=R.luego); S=S[S.fase!='E'] ; A=S[S.anio=='2026']; print('\nDINERO ESTIMADO 2026 (sin cuotas reales): tras la falta k sin tarjeta, 50 € por apuesta. «Lista» = la casa cuenta las faltas; «simple» = solo mira jugador, árbitro y tiempo')
def fila(n,q):
    if len(q)<20: print(f'  {n}: n {len(q)}'); return
    o=[f'{n:42s} n {len(q):5d} acierta {100*q.y.mean():4.1f}% (modelo {100*q.p3.mean():4.1f}%) mínima {1.03/q.y.mean():5.2f} |']
    for mg in(.1,.2,.3):
        u=lambda p:(q.y/(p*(1+mg)).clip(upper=.98)-1); a,b=u(q.p3),u(q.p1); sb=b.groupby(q.ev).sum(); o.append(f'margen {mg:.0%}: lista {100*a.mean():+.0f}% simple {100*b.mean():+.0f}% ({50*b.sum():+.0f} €, z {b.sum()/((sb-b.mean()*q.groupby("ev").size())**2).sum()**.5:+.1f})')
    print('  '+' '.join(o))
for a,b in((1,1),(2,2),(3,3),(4,4),(5,99)): fila(f'falta {a}{"+" if b>9 else ""}, antes del 80',A[A.k.between(a,b)&(A.m<80)])
fila('3+ faltas antes del 45',A[(A.k>=3)&(A.m<45)]); fila('2+ faltas antes del 30',A[(A.k>=2)&(A.m<30)]); fila('2 faltas en 10 min antes del 60',A[(A.k10>=2)&(A.m<60)]); fila('desde el 80, cualquier falta',A[A.m>=80]); fila('desde el 80, 3+ faltas',A[(A.m>=80)&(A.k>=3)])
for c in(.2,.25,.3,.35): fila(f'modelo ≥ {c:.0%}',A[A.p3>=c])
E3=M[3]; json.dump(dict(nota='P(ver tarjeta de aquí al final) de un jugador de campo que está en el campo y sin tarjeta. logit = b0 + Σ b·(x-mu)/sd. Ajustado con fotos y faltas hasta 30/06/2025. jf=1 si acaba de hacer una falta sin tarjeta. No sirve para porteros ni prórrogas.',b0=float(E3[0].intercept_[0]),x={c:[float(b),float(E3[1][c]),float(E3[2][c])] for c,b in zip(E3[1].index,E3[0].coef_[0])}),open(D+'/coef.json','w'),ensure_ascii=False,indent=0)
Fo[['ev','l','f','a','nom','m','k','y','p1','p2','p3','fase']].to_pickle(D+'/Pfo.pkl'); R.to_pickle(D+'/Pfa.pkl')
