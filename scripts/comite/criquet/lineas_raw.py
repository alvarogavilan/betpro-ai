import pandas as pd,numpy as np,glob,re,os
L=[]
for f in sorted(glob.glob('dm/bfds/docs/data/assets/*BBL*_All_Markets.csv')):
    m=re.match(r'(W?BBL)(\d+)',os.path.basename(f)); d=pd.read_csv(f,low_memory=False)
    n=d.MARKET_NAME.astype(str); d=d[n.str.match(r'^(1st|2nd) Innings \d+ Overs? Line$')|n.isin(['Total Sixes','Total Fours'])|n.str.match(r'^U/O .* (Sixes|Fours)$')].copy()
    d['lg']=m[1]; d['s']=int(m[2])+(4 if m[1]=='WBBL' else 0); L.append(d)
D=pd.concat(L,ignore_index=True); D['fecha']=D.EVENT_DATE.astype(str).str[:10]
D.to_pickle('crq/lineas_raw.pkl')
print(D[D.MARKET_NAME.str.contains('Sixes|Fours')].groupby(['s','MARKET_NAME']).size().unstack(0).to_string())
x=D[(D.MARKET_NAME=='Total Sixes')]; print(x[x.EVENT_ID==x.EVENT_ID.iloc[0]][['RUNNER_NAME','HANDICAP','BEST_BACK_PRICE_1_MIN_PRIOR','BEST_LAY_PRICE_1_MIN_PRIOR','IS_WINNER']].to_string())
D['hi']=D[['BEST_BACK_PRICE_1_MIN_PRIOR','BEST_LAY_PRICE_1_MIN_PRIOR']].max(axis=1);D['lo']=D[['BEST_BACK_PRICE_1_MIN_PRIOR','BEST_LAY_PRICE_1_MIN_PRIOR']].min(axis=1)
D['sp']=D.hi-D.lo; D['two']=D.BEST_BACK_PRICE_1_MIN_PRIOR.notna()&D.BEST_LAY_PRICE_1_MIN_PRIOR.notna()
q=D[D.MARKET_NAME.str.contains('Line')].copy(); q['mk']=q.MARKET_NAME.str.replace('Overs','Over'); print(q[q.two].groupby('mk').agg(n=('sp','size'),sp=('sp','median'),p75=('sp',lambda z:z.quantile(.75)),v=('MATCHED_VOLUME_1_MIN_PRIOR','median'),mid=('hi','mean')))
print(D.EVENT_DATE.iloc[:3].tolist())
m=pd.read_csv('dm/bfds/docs/data/assets/BBL14_Match_Odds.csv'); print(m.head(2).T)
