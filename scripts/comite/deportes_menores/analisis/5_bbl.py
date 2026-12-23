import pandas as pd,numpy as np,glob,re,os,math
from math import erfc,sqrt
C=.05; R=[]; L=[]
for f in sorted(glob.glob('bfds/docs/data/assets/*BBL*_All_Markets.csv')):
    m=re.match(r'(W?BBL)(\d+)',os.path.basename(f)); d=pd.read_csv(f,low_memory=False); d['lg']=m[1]; s=int(m[2])+(4 if m[1]=='WBBL' else 0)   # WBBL06=BBL10
    d['f']='T' if s<=11 else 'E' if s<=13 else 'C'; L.append(d)
D=pd.concat(L,ignore_index=True)
def add(n,d,o,w):
    d=pd.DataFrame({'ev':d.EVENT_ID.values,'f':d.f.values,'o':np.asarray(o,float),'w':np.asarray(w,float)}).dropna(); d['ret']=np.where(d.w==1,(d.o-1)*(1-C),np.where(d.w==.5,0,-1)); R.append((n,d))
COL={1:None,4:'FOUR',6:'SIX',10:'TEN',15:'FIFTEEN',20:'TWENTY'}
b,l='BEST_BACK_PRICE_1_MIN_PRIOR','BEST_LAY_PRICE_1_MIN_PRIOR'
print(D.groupby(['lg','f']).EVENT_ID.nunique())
for N,c in COL.items():
    if not c: continue
    col=f'FIRST_INNINGS_{c}_OVER_RUNS'
    x=D[D.MARKET_NAME.astype(str).str.match(rf'1st Innings {N} Overs? Line')&D[b].notna()&D[l].notna()&D[col].notna()].copy()
    x['hi']=x[[b,l]].max(axis=1); x['lo']=x[[b,l]].min(axis=1); x=x[(x.hi-x.lo<=max(3,N*.25))&(x.lo>N*2)]
    if len(x): print(N,'n',len(x),x.groupby('lg').size().to_dict(),'linea',round(((x.hi+x.lo)/2).mean(),1),'real',round(x[col].mean(),1),'mediana real-linea',(x[col]-(x.hi+x.lo)/2).median())
    for g,y in [('BBL',x[x.lg=='BBL']),('WBBL',x[x.lg=='WBBL']),('ambas',x)]:
        q=y[y.f=='T']; 
        for tag,z in(('',y),(' linea alta',y[y.hi>q.hi.quantile(.67)]),(' linea baja',y[y.hi<q.hi.quantile(.33)])):
            add(f'{g} 1.a entrada {N} overs Mas{tag}',z,[2]*len(z),(z[col]>z.hi)*1.); add(f'{g} 1.a entrada {N} overs Menos{tag}',z,[2]*len(z),(z[col]<z.lo)*1.)
n=D.MARKET_NAME.astype(str); D['g']=n.str.replace(r'^Top .* Batter$','Top Batter',regex=True)
k=D.g=='1st Innings Runs'; um=D.RUNNER_NAME.astype(str).str.extract(r'^(\d+)')[0].astype(float); D.loc[k,'IS_WINNER']=np.where(D.FIRST_INNINGS_TWENTY_OVER_RUNS[k].isna()|um[k].isna(),np.nan,(D.FIRST_INNINGS_TWENTY_OVER_RUNS[k]>=um[k])*1.)
print('ganadores por mercado',D[D.g.isin(['Top Batter','Most Sixes','Total Sixes','Total Fours','Tied Match','Completed Match','Match Odds'])].groupby(['g','f','MARKET_ID']).IS_WINNER.sum().groupby(['g','f']).mean().unstack().round(2))
B=[1,1.2,1.5,2,3,5,8,13,21,51,1001]
for g in('Top Batter','Most Sixes','Total Sixes','Total Fours','Tied Match','Completed Match','Match Odds','Match Odds (Inc. Tie)','To Win the Toss','1st Innings Runs'):
    x=D[D.g==g]
    for i in range(len(B)-1):
        y=x[x[b].between(B[i],B[i+1],inclusive='left')&(x[b]>1.01)]
        if y.EVENT_ID.nunique()>=60: add(f'{g} a favor [{B[i]},{B[i+1]})',y,y[b],y.IS_WINNER)
        y=x[x[l].between(B[i],B[i+1],inclusive='left')&(x[l]>1.01)]
        if y.EVENT_ID.nunique()>=60: add(f'{g} en contra [{B[i]},{B[i+1]})',y,1+1/(y[l]-1),1-y.IS_WINNER)
def est(x):
    if not len(x): return (0,0,np.nan,np.nan)
    s=x.groupby('ev').ret.agg(['sum','size']); m=s['sum'].sum()/s['size'].sum(); r=s['sum']-m*s['size']; se=math.sqrt((r**2).sum())/s['size'].sum()
    return (len(s),len(x),m,m/se if se else np.nan)
T=pd.DataFrame([[n]+[z for f in 'TEC' for z in est(d[d.f==f])]+[d.o.mean()] for n,d in R],columns=['regla']+[a+f for f in 'TEC' for a in('p','n','roi','z')]+['cuota'])
T['cand']=(T.roiT>0)&(T.roiE>0)&(T.zT>1)&(T.zE>1)&(T.pT>=15)&(T.pE>=15); T.to_pickle('T_bbl.pkl')
pd.set_option('display.width',250); pd.set_option('display.max_colwidth',60)
print(len(T)); print(T[(T.roiT>0)&(T.roiE>0)][['regla','pT','roiT','zT','pE','roiE','zE','cuota','cand']].round(3).to_string(index=False))

import pickle
print(T[T.cand].regla.tolist()); print('--- ciego')
T['p']=[.5*erfc(z/sqrt(2)) if z==z and p>=40 else np.nan for z,p in zip(T.zC,T.pC)]; q=T.p.dropna().sort_values().values; m=len(T)
print('ciego>=40',len(q),'z>1.65',(T.zC[T.pC>=40]>1.65).sum(),'BH',any(q[i]<=(i+1)*.1/m for i in range(len(q))),q[:3])
print(T[T.pC>=40].sort_values('zC',ascending=False).head(8)[['regla','pT','roiT','zT','pE','roiE','zE','pC','roiC','zC']].round(3).to_string(index=False))
print(T[T.regla.str.contains('WBBL 1.a entrada 20|Total Fours en contra|Total Sixes en contra')][['regla','pC','roiC','zC']].round(3).to_string(index=False))
