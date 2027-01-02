"""Examen (PROTOCOLO.md). Sin 'abrir' solo enseña cuántas apuestas habría. Uso: examen.py [abrir]"""
import sys,pickle,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore'); sys.dont_write_bytecode=True
D='/home/user/ag_datos/ola6/vivo_ligas/'; A='/home/user/ag_datos/'; ABRIR='abrir' in sys.argv
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/ola4/directo'); from base import est
def mediana(L,mid):
    o=np.argsort(L); L,mid=L[o],mid[o]; i=np.flatnonzero((mid[:-1]>=50)&(mid[1:]<50))
    if len(i): i=i[0]; return L[i]+(mid[i]-50)/(mid[i]-mid[i+1])*(L[i+1]-L[i])
    j=np.argmin(abs(mid-50)); return L[j]+(mid[j]-50)/3. if abs(mid[j]-50)<=12 else np.nan
def une(l):
    P=pd.read_parquet(D+f'dat/pred_{l}.parquet'); C=pickle.load(open(D+f'dat/cut_{l}.pkl','rb')); F=pd.read_parquet(D+f'dat/fotos_{l}.parquet'); F=F[F.a1.notna()&F.b1.notna()].copy(); F['mid']=(F.a1+F.b1)/2; F['sp1']=F.a1-F.b1
    ml={k:mediana(g.L.values,g.mid.values) for k,g in F[F.sp1<=12].groupby(['id','m'])}
    c=F[(F.mid.between(35,65))&(F.sp1<=5)&(F.v>0)].copy(); c['d']=(c.mid-50).abs(); c=c.sort_values(['d','v'],ascending=[True,False]).drop_duplicates(['id','m'])
    P=P.drop(columns=['w']).merge(c[['id','ev','m','w','L','y','b1','a1','b2','a2','b3','a3','v']],on=['id','m'],how='inner'); P['ml']=[ml.get(k,np.nan) for k in zip(P.id,P.m)]; P['liga']=l
    P['lo']=P.m.map(lambda m:C[m][0]); P['hi']=P.m.map(lambda m:C[m][1]); P['s']=np.where(P.E>=P.hi,1,np.where(P.E<=P.lo,-1,0)); P['alo']=P.m.map(lambda m:C[('ap',m)][0]); P['ahi']=P.m.map(lambda m:C[('ap',m)][1]); P['sap']=np.where(P.ap>=P.ahi,1,np.where(P.ap<=P.alo,-1,0))
    P['dia']=pd.to_datetime(P.f).dt.strftime('%Y-%m-%d'); return P
def precio(P,s,c='2'):
    b,a=P['b'+c],P['a'+c]; p=np.where(s>0,a,100-b)/100.; ok=a.notna()&b.notna()&(a-b<=5)&(p>=.05)&(p<=.95); return np.where(ok,p,np.nan)
def paga(P,s,c='2'):
    p=precio(P,s,c); g=np.where(s>0,P.y,~P.y.astype(bool)); k=p+.07*p*(1-p); return np.where(g,1/k-1,-1.)*np.where(np.isnan(p),np.nan,1)
def primera(P,col='s',c='2'):
    x=P[(P[col]!=0)].copy(); x['p']=precio(x,x[col],c); x=x[x.p.notna()].sort_values(['id','m']).drop_duplicates(['id','liga']); x['u']=paga(x,x[col],c); return x
if __name__=='__main__':
    T=pd.concat([une(l) for l in('m','w','wn')],ignore_index=True)
    e=pd.read_pickle(A+'basket_vivo/ext.pkl'); tr=dict(zip(e['t'].id.astype(int),e['t'].trio)); T['trio']=T.id.map(tr).where(T.liga=='m'); T['activa']=(T.liga=='m')&(T.trio<=-1.1218)
    k=pd.read_pickle(A+'cruces/c_kalshi.pkl'); k['id']=k.id.astype(int); T['desc']=(T.liga=='m')&T.id.isin(k.id[(k.trio>=1.7896)&(k.pm>=1.5375)]); T.to_parquet(D+'dat/T.parquet')
    R=primera(T); print('partidos con foto y previsión por liga',T.groupby('liga').id.nunique().to_dict()); V={}
    for l,n in (('m','masculino'),('w','femenino'),('wn','WNBA')): V[f'P · {n}']=R[R.liga==l]
    V['P · las tres']=R; V['Masc. sin partidos de las reglas activas']=primera(T[(T.liga=='m')&~T.activa&~T.desc])
    for m in (10,20,30): x=T[(T.liga=='m')&(T.m==m)]; V[f'Masc. solo minuto {m}']=primera(x)
    V['Tres ligas → Más']=R[R.s>0]; V['Tres ligas → Menos']=R[R.s<0]; V['Tres ligas, a pelo (ritmo+faltas)']=primera(T,'sap'); V['Tres ligas, comprando ≥210 s']=primera(T,c='3')
    assert len(V)==12
    for n,x in V.items():
        if not ABRIR: print(f'{n:45s} n {len(x):5d} días {x.dia.nunique()}'); continue
        r=est(x.u.values,x.dia.values); cs='sap' if 'pelo' in n else 's'
        print(f'{n:45s} n {r[0]:5d} días {x.dia.nunique():3d} ROI {r[1]:+6.1f}% z {r[2]:+5.2f} · cuota {1/x.p.mean():.2f} acierto {(x.u>0).mean():.1%} (esperado {x.p.mean():.1%}) · Más {(x[cs]>0).mean():.0%}')
    if ABRIR: R.to_parquet(D+'dat/apuestas.parquet')
