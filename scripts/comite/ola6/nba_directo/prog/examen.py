"""Las 60 variantes. Sin argumento: ENTRENO y ELEGIR. «abrir»: además el CIEGO de las que pasan."""
import pandas as pd,numpy as np,pickle,sys,math
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/ola4/directo'); import base as bb; from base import reg,est
D='/home/user/ag_datos/ola6/nba_directo/'; AB='abrir' in sys.argv
CUT,med,A,B=pickle.load(open(D+'dat/cut.pkl','rb')); S=pd.read_parquet(D+'dat/S.parquet'); F=pd.read_parquet(D+'dat/fotos.parquet')
pay=lambda p,g:g/(p+.07*p*(1-p))-1
S['y']=(S.fin>S.L).astype(float)
for c in ('2','3'): S['mas'+c]=np.where(S.juega,pay(S['a'+c]/100,S.y),np.nan); S['men'+c]=np.where(S.juega,pay(1-S['b'+c]/100,1-S.y),np.nan)
GC={'M1':(1.5,3),'M2':(1.5,3),'M3':(1,2),'M4':(1,2)}; LIB={}
def V(nom,d,u,**k):
    LIB[nom]=(d,np.asarray(u,float)); reg(nom,u,d.fa.values,d.dia.values,nmin=100,abrir=AB,anyo=d.ses.values)
MM=['M1','M2','M3','M4']; X={m:S[S.m==m].reset_index(drop=True) for m in MM}
lado=lambda d,s:np.where(s>0,d.mas2,np.where(s<0,d.men2,np.nan))
if __name__=='__main__':
    for m in MM: d=X[m]; c=CUT[m]['E']; V(f'1 {m} E alto → Más',d,lado(d,(d.E>=c[1])*1)); V(f'1 {m} E bajo → Menos',d,lado(d,-1*(d.E<=c[0])*1))
    for m in MM: d=X[m]; c=GC[m][0]; V(f'2 {m} modelo ≥ precio +{c} → Más',d,lado(d,(d.G>=c)*1)); V(f'2 {m} modelo ≤ precio −{c} → Menos',d,lado(d,-1*(d.G<=-c)*1))
    for m in MM: d=X[m]; c=GC[m][1]; V(f'3 {m} |modelo − precio| ≥ {c}',d,lado(d,(d.G>=c)*1-(d.G<=-c)*1))
    for m in MM: d=X[m]; c=CUT[m]['s3']; V(f'4 {m} triples con suerte → Menos',d,lado(d,-1*(d.s3>=c[1])*1)); V(f'4 {m} triples sin suerte → Más',d,lado(d,(d.s3<=c[0])*1))
    for m in MM: d=X[m]; c=CUT['trio']; V(f'5 {m} trío pita mucho + ritmo → Más',d,lado(d,((d.trio>=c[1])&(d.rit>0))*1)); V(f'5 {m} trío pita poco + lento → Menos',d,lado(d,-1*((d.trio<=c[0])&(d.rit<0))*1))
    for m in ('M3','M4'): d=X[m]; V(f'6 {m} paliza ≥18 → Más',d,lado(d,(d.am>=18)*1)); V(f'6 {m} paliza ≥18 → Menos',d,lado(d,-1*(d.am>=18)*1))
T=F[(F.s=='TOTAL')&F.a1.notna()&F.b1.notna()&F.a2.notna()&F.b2.notna()].copy(); T['mid']=(T.a1+T.b1)/2; T=T[(T.a1-T.b1<=5)&(T.a2-T.b2<=5)&(T.b2>=1)&(T.a2<=99)&(T.v10>0)]; T['yy']=(T.fin>T.L).astype(float)
def cola(m):
    d=X[m]; q=T[(T.m==m)&T.mid.between(8,30)].copy(); q['d']=(q.mid-18).abs(); q=q.sort_values('d').drop_duplicates('id').set_index('id'); d=d.copy(); i=d.id
    d['ta']=i.map(q.a2); d['tb']=i.map(q.b2); d['ty']=i.map(q.yy); ap=d.am<=5
    return d,np.where(ap,pay(d.ta/100,d.ty),np.nan),np.where(ap,pay(1-d.tb/100,1-d.ty),np.nan)
BIN=[-1,3,7,12,18,99]
def dist(m):
    P=pd.read_parquet(D+'dat/pred.parquet',columns=['m','ses','z','pf','am','rem']); H=P[(P.m==m)&P.ses.between(2013,2025)]; e=H.z-H.pf; h=pd.cut(H.am,BIN,labels=False).values; ER={k:np.sort(e.values[h==k]) for k in range(5)}
    d=X[m]; q=T[T.m==m].merge(d[['id','Fm','am','pt1']],on='id'); k=pd.cut(q.am,BIN,labels=False).values
    q['P']=[1-np.searchsorted(ER[a],l-(f-med[m]),side='right')/len(ER[a]) for a,l,f in zip(k,q.L,q.Fm)]
    o=[]
    for s in (1,-1):
        p=(q.a1 if s>0 else 100-q.b1)/100; ed=(q.P if s>0 else 1-q.P)-p-.07*p*(1-p); z=q[(ed>=.03)&p.between(.05,.35)].assign(ed=ed).sort_values('ed',ascending=False).drop_duplicates('id'); p2=(z.a2 if s>0 else 100-z.b2)/100; g=z.yy if s>0 else 1-z.yy; o.append(d.id.map(dict(zip(z.id,pay(p2,g)))).values)
    return d,o,q
if __name__=='__main__':
    for m in ('M3','M4'): d,u,v=cola(m); V(f'7 {m} apretado ≤5: cola del Más',d,u); V(f'7 {m} apretado ≤5: Menos de esa cola',d,v)
    d=X['M4']; V('7 M4 apretado ≤5: Más central',d,lado(d,(d.am<=5)*1)); V('7 M4 apretado ≤5: Menos central',d,lado(d,-1*(d.am<=5)*1))
    for m in ('M3','M4'): d,o,_=dist(m); V(f'8 {m} cola del modelo → Más',d,o[0]); V(f'8 {m} cola del modelo → Menos',d,o[1])
    for m in ('M2','M4'): d=X[m]; V(f'9 {m} muchas faltas en el cuarto → Más',d,lado(d,(d.d_q>=CUT[m]['d_q'][1])*1))
    a=pd.concat([X[m].assign(s=lambda d,m=m:np.where(d.G>=GC[m][1],1,np.where(d.G<=-GC[m][1],-1,0))) for m in MM]); a=a[(a.s!=0)&a.juega].sort_values(['id','w']).drop_duplicates('id'); V('10 primera señal |modelo − precio| fuerte',a,lado(a,a.s))
    a=pd.concat([X[m].assign(s=lambda d,m=m:np.where(d.E>=CUT[m]['E'][3],1,np.where(d.E<=CUT[m]['E'][2],-1,0))) for m in MM]); a=a[(a.s!=0)&a.juega].sort_values(['id','w']).drop_duplicates('id'); V('10 primera señal E 10 % extremo',a,lado(a,a.s))
    # equipos
    q=F[(F.s=='TEAMTOTAL')&F.a1.notna()&F.b1.notna()&F.a2.notna()&F.b2.notna()].copy(); q['mid']=(q.a1+q.b1)/2; q['eq']=q.cod.str.extract(r'^([A-Z]+)')[0]; q=q[(q.a1-q.b1<=5)&(q.a2-q.b2<=5)&q.mid.between(35,65)&(q.v10>0)&q.a2.between(5,95)&q.b2.between(5,95)]; q['d']=(q.mid-50).abs(); q=q.sort_values('d').drop_duplicates(['id','m','eq'])
    TT=pd.read_parquet(D+'dat/T.parquet',columns=['id','m','ses','tpm0','tpa0','tpm1','tpa1','p3']); K=pd.read_parquet(D+'dat/K.parquet'); AU={'GS':'GSW','NY':'NYK','SA':'SAS','NO':'NOP','UTAH':'UTA','WSH':'WAS'}
    import json,gzip,glob
    hab={}
    for f in glob.glob(D+'tmp/espn_*.jsonl.gz'):
        for l in gzip.open(f,'rt'): r=json.loads(l[:l.index(',"k":')]+'}'); h=r['eq'].get('home') or {}; hab[int(r['id'])]=AU.get(h.get('ab'),h.get('ab'))
    for m in ('M1','M3'):
        t=TT[TT.m==m]; h=t[t.ses.between(2013,2025)]; c=pd.concat([3*(h[f'tpm{l}']-h.p3*h[f'tpa{l}']) for l in (0,1)]).quantile([.25,.75]).values
        x=q[q.m==m].merge(t[['id','tpm0','tpa0','tpm1','tpa1','p3']],on='id'); loc=(x['eq']==x.id.map(hab)).values; s3=3*(np.where(loc,x.tpm0,x.tpm1)-x.p3*np.where(loc,x.tpa0,x.tpa1)); x['dia']=pd.to_datetime(x.f).dt.strftime('%Y-%m-%d'); x['fa']=np.where(x.dia<'2026-10-31',1,np.where(x.dia<'2026-11-25',2,3))
        u=np.where(s3>=c[1],pay(1-x.b2/100,1-x.y),np.where(s3<=c[0],pay(x.a2/100,x.y),np.nan)); V(f'11 equipo {m}: triples con suerte → Menos, sin suerte → Más',x,u)
    # SBR
    U=pd.read_pickle('/home/user/ag_datos/basket_vivo/un.pkl'); U['id']=U.id.astype(int); P=pd.read_parquet(D+'dat/pred.parquet'); h=P[P.m=='MH'].merge(U.drop_duplicates('id')[['id','l2','fecha','temp']],on='id'); h=h[h.l2.notna()&(h.l2>70)]; h['zt']=h.rem-h.l2; print('SBR descansos',len(h),'puntos − línea',round(h.zt.mean(),2)); h['fa']=np.where(h.temp<=2015,1,np.where(h.temp<=2019,2,3)); h['dia']=h.fecha.astype(str).str[:10]; h['ses']=h.temp; h['E']=h.pf-h.pn; h['GG']=h.to_f+h.pf-h.l2
    for n,c in (('E','E'),('modelo − línea','GG')): lo,hi=h[h.fa==1][c].quantile([.1,.9]); V(f'12 SBR {n} 10 % alto → Más',h,np.where(h[c]>=hi,bb.paga(h.zt),np.nan)); V(f'12 SBR {n} 10 % bajo → Menos',h,np.where(h[c]<=lo,bb.paga(-h.zt),np.nan))
    bb.fin()
    ok=[r[0] for r in bb.RES if r[3]]; print('llegan al CIEGO:',ok)
