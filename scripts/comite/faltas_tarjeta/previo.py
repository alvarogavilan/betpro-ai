"""Parte 2: antes del partido, cuota REAL de DraftKings. Uso: previo.py <carpeta> [ciego]. Sin «ciego» no enseña nov-dic."""
import sys,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
D=sys.argv[1]; CIE=len(sys.argv)>2; J=pd.read_pickle(D+'/J.pkl'); K=pd.read_pickle(D+'/dk.pkl'); K=K[K.k.isin(list('TFR'))].drop_duplicates(['ev','k','a'],keep='first')
J['j_n']=J.j_n.fillna(0); g=lambda c,n:np.where(J[n]>0,J[c]/J[n],np.nan)
J['fj']=g('j_fc','j_n'); J['sj']=g('j_fs','j_n'); J['yj']=g('j_y','j_n'); J['suerte']=J.j_y/J.j_esp.clip(lower=.2); J['ya_arb']=g('a_y','a_n'); J['fa_arb']=g('a_fc','a_n'); J['yl']=g('l_y','l_n'); J['fl']=g('l_fc','l_n')
J['cal']=np.where((J.e_n>=8)&(J.r_n>=8),J.e_y/J.e_n+J.r_y/J.r_n,np.nan); J['rfc']=np.where(J.r_n>=8,J.r_fc/J.r_n,np.nan); J['rfs']=np.where(J.r_n>=8,J.r_fs/J.r_n,np.nan)
# regateador rival: el titular rival que más faltas recibe (de su banda si el nuestro es lateral)
t=J[(J.tit==1)&(J.j_n>=8)][['ev','eq','lado','gp','sj']]; mx=t.groupby(['ev','eq']).sj.max(); ml=t[t.gp.isin(['ban','del','lat','med'])].groupby(['ev','eq','lado']).sj.max(); op={'I':'D','D':'I'}
J['reg']=[ (ml.get((e,r,op.get(z)),np.nan) if gp=='lat' else mx.get((e,r),np.nan)) for e,r,gp,z in zip(J.ev,J.riv,J.gp,J.lado)] if len(J)<4e5 else np.nan
if J.reg.isna().all():
    a=J[['ev','riv','lado','gp']].copy(); a['z']=a.lado.map(op); a=a.merge(ml.rename('ml').reset_index().rename(columns={'eq':'riv','lado':'z'}),on=['ev','riv','z'],how='left').merge(mx.rename('mx').reset_index().rename(columns={'eq':'riv'}),on=['ev','riv'],how='left'); J['reg']=np.where(a.gp=='lat',a.ml,a.mx)
def cuart(c,n=None):   # cuarto alto de su liga, medido con lo anterior a cada mes
    d=J.drop_duplicates('ev')[['ev','l','f',c]].dropna(); d['m']=d.f.str[:7]; o={}
    for (l,m),x in d.groupby(['l','m']): 
        p=d[(d.l==l)&(d.f<m)][c]; p=p if len(p)>=30 else d[d.f<m][c]; o[l,m]=p.quantile(.75) if len(p)>=30 else np.nan
    return np.array([o.get((l,f[:7]),np.nan) for l,f in zip(J.l,J.f)])
J['qa']=cuart('ya_arb'); J['qf']=cuart('fa_arb'); J['qc']=cuart('cal'); r=J.groupby('l').rfc.transform(lambda s:s.quantile(.75)); J['qr']=r
X=K.merge(J[J.tit==1].drop(columns=['l','f']),on=['ev','a']); X['fase']=np.where(X.f<'2026-10-01','E',np.where(X.f<'2026-11-01','L','C')); X=X[(X.c>1.02)&(X.c<60)]
X['w']=np.where(X.k=='T',X.y==1,np.where(X.k=='F',X.fc>=X.tc,X.fs>=X.tc)).astype(int); X=X[(X.k=='T')|X.ok]; X['wo']=np.where(X.k=='T',X.y==1,np.where(X.k=='F',X.fc>=X.to,X.fs>=X.to)).astype(int)
X.to_pickle(D+'/X.pkl')
def roi(d,c='c',w='w',m=1.):
    if len(d)<2: return np.nan,np.nan,len(d)
    u=d[w]*((d[c]-1)*m+1)-1; r=u.mean(); e=(u-r).groupby(d.ev.values).sum(); s=(e**2).sum()**.5; return 100*r,(r*len(d)/s if s>1e-6 else -len(d)**.5),len(d)
S={'S1 mala suerte':(X.j_n>=10)&(X.fj>=1.5)&(X.suerte<=.6),'S2 regateador':X.gp.isin(['cen','lat','med'])&(X.reg>=2.5),'S3 árbitro':(X.a_n>=10)&(X.ya_arb>=X.qa),'S4 caliente':X.cal>=X.qc,'S5 duro':(X.j_n>=10)&(X.fj>=2)}
s1,s2,s3,s4,s5=S.values(); AF=(X.a_n>=10)&(X.fa_arb>=X.qf); RR=(X.j_n>=10)&(X.sj>=2.5); RI=X.rfc>=X.qr
V={'T':{'todo':X.c>0,**S,'S1+S2':s1&s2,'S1+S3':s1&s3,'S2+S3':s2&s3,'S3+S4':s3&s4,'S5+S3':s5&s3,'S5+S2':s5&s2,'S2+S3+S4':s2&s3&s4,'S1+S3+S4':s1&s3&s4},
   'F':{'todo':X.c>0,'S2 regateador':s2,'S5 duro':s5,'árbitro pita':AF,'S5+árbitro':s5&AF,'S2+S5':s2&s5},'R':{'todo':X.c>0,'recibe mucho':RR,'rival comete mucho':RI,'árbitro pita':AF,'recibe+rival':RR&RI,'recibe+árbitro':RR&AF,'rival+árbitro':RI&AF}}
nv=0; f=lambda d,**k:'{:+6.1f}% z {:+5.2f} n {:5d}'.format(*roi(d,**k)) if len(d)>4 else f'n {len(d)}'
fa='ELC' if CIE else 'EL'
for k in 'TFR':
    for nl,ln in ([('',None)] if k=='T' else [(' 1+',1),(' 2+',2)]):
        for n,c in V[k].items():
            d=X[(X.k==k)&c&((X.tc==ln) if ln else True)]; nv+=n!='todo'; e=[roi(d[d.fase==p]) for p in fa]; pasa=n!='todo' and all(z[1]>1 for z in e[:2])
            q=d if CIE else d[d.fase!='C']; print(f"{k}{nl:3s} {n:20s} acierta {q.w.mean()*100:5.1f}% cuota {q.c.mean():5.2f} pide {100*(1/q.c).mean():5.1f}% |",' | '.join(p+' '+f(d[d.fase==p]) for p in fa),'| apertura',f(q[q.o>1],c='o',w='wo'),'PASA' if pasa else '')
# modelo con la cuota
from sklearn.linear_model import LogisticRegression
lo=lambda p:np.log(p/(1-p)); L=lambda s:np.log(s.clip(lower=.05))
for k,ls in (('T',[None]),('F',[1,2]),('R',[1,2])):
    for ln in ls:
        d=X[(X.k==k)&((X.tc==ln) if ln else True)&(X.c<41)&(X.gp!='por')].copy(); n=d.j_n.clip(0,40); fl=d.fl.fillna(24)/22; yl=d.yl.fillna(4.2)/22
        P=pd.DataFrame({'q':lo((1/d.c).clip(.01,.95)),'f':np.log((d.j_fc.fillna(0)+5*fl)/(d.j_n+5)/fl),'s':np.log((d.j_fs.fillna(0)+5*fl)/(d.j_n+5)/fl),'y':np.log((d.j_y.fillna(0)+15*yl)/(d.j_n+15)/yl),'su':np.log((d.j_y.fillna(0)+2)/(d.j_esp.fillna(0)+2)),
            'a':np.log((d.a_y.fillna(0)+15*yl*22)/(d.a_n.fillna(0)+15)/(yl*22)),'af':np.log((d.a_fc.fillna(0)+15*fl*22)/(d.a_n.fillna(0)+15)/(fl*22)),'reg':d.reg.fillna(1.3),'cal':d.cal.fillna(4),'rf':d.rfc.fillna(12),'rs':d.rfs.fillna(12),
            **{'p_'+g:(d.gp==g)*1. for g in ('cen','lat','med','ban')}}); mu,sd=P[d.fase=='E'].mean(),P[d.fase=='E'].std()+1e-9; Z=((P-mu)/sd).values; m=LogisticRegression(C=.05,max_iter=500).fit(Z[d.fase=='E'],d.w[d.fase=='E']); d['p']=m.predict_proba(Z)[:,1]
        print('\nMODELO',k,ln or '',{c:round(b,2) for c,b in zip(P,m.coef_[0])})
        for um in (1.,1.05,1.1):
            nv+=1; b=d[d.p*d.c>=um]; print('   umbral',um,' | '.join(p+' '+f(b[b.fase==p]) for p in fa),'| esperado',round(100*((b.p*b.c).mean()-1),1))
        for lo_,hi in ((0,.6),(.6,.7),(.7,.8),(.8,.9),(.9,1),(1,9)):
            b=d[(d.p*d.c>=lo_)&(d.p*d.c<hi)]; print(f'     p×cuota {lo_}-{hi}',' | '.join(p+' '+f(b[b.fase==p]) for p in fa))
print('variantes',nv)
# pregunta literal
d=X[(X.k=='T')&X.ok]; print('\nPREGUNTA LITERAL (no se puede saber antes): faltas al acabar → tarjeta y dinero a la cuota previa')
for a,b in((0,0),(1,1),(2,2),(3,3),(4,4),(5,99)): q=d[d.fc.between(a,b)]; print(f'  {a}{"+" if b==99 else ""} faltas: n {len(q)} tarjeta {q.w.mean()*100:.1f}% cuota media {q.c.mean():.2f} rinde {f(q)} → {50*(q.w*q.c-1).sum():+.0f} € a 50 €')
