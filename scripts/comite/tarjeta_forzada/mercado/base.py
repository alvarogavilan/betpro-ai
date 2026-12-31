"""Prepara la tabla de cuotas de tarjeta de titulares. Uso: base.py <dir ideas> <dir tarj_mercado>"""
import sys,gzip,json,glob,re,numpy as np,pandas as pd
from collections import defaultdict
I,D=sys.argv[1:3]; o1=lambda p,k:(p.get(k) or {}).get('over')
DK={}
for f in [I+'/dk.gz',*sorted(glob.glob(D+'/dk_*.gz'))]:
    for l in gzip.open(f,'rt'):
        d=json.loads(l); c={}
        for p in d.get('ps') or []:
            if p['k']=='To Receive a Card' and p.get('a') and o1(p,'current'): c[p['a']]=(float(o1(p,'current')),float(o1(p,'open') or np.nan),p.get('u'))
        m=d.get('m') or {}; h=(m.get('homeTeamOdds') or {}); a=(m.get('awayTeamOdds') or {}); dec=lambda q:((q.get('open') or {}).get('moneyLine') or {}).get('decimal') or ((q.get('close') or {}).get('moneyLine') or {}).get('decimal')
        if c or d['ev'] not in DK: DK[d['ev']]=(c,dec(h),dec(a),(d.get('ref') or [None])[0])
S={}
for f in [*sorted(glob.glob(D+'/hist_*.gz')),I+'/sus.gz']:
    for l in gzip.open(f,'rt'): d=json.loads(l); S[d['ev']]=d
R=[]; ac=defaultdict(int); nj=defaultdict(int); tot=defaultdict(lambda:[0,0]); ult={}; el=defaultdict(lambda:1500.); A=defaultdict(lambda:[0,0.]); jor=defaultdict(int); LM=[0,0.]
for d in sorted(S.values(),key=lambda d:d['f']):
    j=d['j']; eq={x[2]:x[3] for x in j}; h,a=eq.get('home'),eq.get('away')
    if not h or not a: continue
    l=d['l']; te=l+('26' if d['f']>='2026-07-15' else '25'); c,mh,ma,ref=DK.get(d['ev'],({},None,None,None)); gh,ga=[sum((x[12] or 0) for x in j if x[3]==t) for t in(h,a)]; jor[te,h]+=1; jor[te,a]+=1
    ra=A[ref]; rt=(ra[1]+8*(LM[1]/LM[0] if LM[0] else 4))/(ra[0]+8) if ref else np.nan; nt=0; salio={x[7]:x for x in j if x[7]}
    for x in j:
        y,r=int(bool(x[14])),int(bool(x[15])); nt+=y+r; riv=a if x[3]==h else h; o=c.get(x[0]); t=tot[x[0]]; s=salio.get(x[0])
        if o and x[4]==1:
            R.append((d['ev'],l,te,d['f'],x[3],riv,x[0],x[1],x[5],x[2]=='home',*o,int(y or r),int(y or r or bool(s and (s[14] or s[15]))),ac[te,x[0]],nj[te,x[0]],t[0],t[1],ult.get(x[0]),el[x[3]],el[riv],mh if x[2]=='home' else ma,ma if x[2]=='home' else mh,rt,ra[0],jor[te,x[3]]))
        ac[te,x[0]]+=y and not r; nj[te,x[0]]+=1; t[0]+=1; t[1]+=int(y or r); ult[x[0]]=int(y or r)
    if ref: A[ref]=[ra[0]+1,ra[1]+nt]
    LM=[LM[0]+1,LM[1]+nt]; s=1 if gh>ga else .5 if gh==ga else 0; k=30*(s-1/(1+10**(-(el[h]+65-el[a])/400))); el[h]+=k; el[a]-=k
R=pd.DataFrame(R,columns='ev l te f c riv a nom pos casa o op u y ys ac nj t0 t1 ult ec er mc mr rt rn jor'.split()); R=R[R.o.between(1.05,60)].copy()
R['fase']=np.where(R.f<'2026-10-01','ENTRENO',np.where(R.f<'2026-11-15','ELEGIR','CIEGO')); R.loc[R.l.isin(['fifa.world']),'fase']='ENTRENO'
def P(p):
    p=(p or '').split('-')[0]
    return 'portero' if p=='G' else 'central' if p in('CD','SW') else 'lateral' if p in('LB','RB','LWB','RWB') else 'delantero' if p in('F','CF','LF','RF','S','ST') else 'mediapunta/extremo' if p in('AM','LM','RM','LW','RW') else 'medio' if p in('CM','DM','M') else 'otro'
R['pu']=R.pos.map(P); R.to_pickle(D+'/R.pkl'); print(len(R),R.ev.nunique(),R.groupby('fase').size().to_dict()); print(R.pos.value_counts().head(40).to_dict()); print(R.pu.value_counts().to_dict())
# comprobación de fuga
q=R[R.op.notna()]; m=np.log(q.o/q.op); print('con apertura',len(q),'· sin mover',round((m.abs()<.005).mean(),3))
for n,k in(('con tarjeta',q.y==1),('sin tarjeta',q.y==0)): print(n,'movimiento medio',round(m[k].mean(),4),'percentiles',m[k].quantile([.01,.05,.25,.5,.75,.95,.99]).round(3).tolist())
b=lambda s,o:(s.y/1).mean(),; imp=lambda s,c:(1/s[c]).mean(); print('baja>7 %: sale',round(q[m<-.07].y.mean(),3),'impl. última',round(imp(q[m<-.07],'o'),3),'impl. apertura',round(imp(q[m<-.07],'op'),3),'n',(m<-.07).sum()); print('última hora de cambio frente al saque (h):',((pd.to_datetime(R.u,utc=True)-pd.to_datetime(R.f,utc=True)).dt.total_seconds()/3600).describe().round(2).to_dict()); from sklearn.linear_model import LogisticRegression; lo=lambda c:np.log(1/q[c].clip(1.05)/(1-1/q[c].clip(1.05))); L=LogisticRegression(C=1e6).fit(np.c_[lo('op'),lo('o')],q.y); print('logística y ~ apertura + última',L.coef_.round(2))
