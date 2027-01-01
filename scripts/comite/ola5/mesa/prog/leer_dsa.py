import json,glob,collections,pandas as pd
R=[];K=collections.Counter()
for f in sorted(glob.glob('/home/user/ag_datos/ola5/mesa/datos/repos/tt/ztee*/data/raw/datasportsapi/fixtures*')):
    for p in json.load(open(f))['pages']:
        for m in (p['payload'].get('data') or []):
            h,a=m['homeScore'],m['awayScore']; ph,pa=h.get('periods') or {},a.get('periods') or {}
            s=[(ph.get(f'period{i}'),pa.get(f'period{i}')) for i in range(1,8)]; s=[x for x in s if None not in x]
            R.append(dict(id=m['id'],lig=m['league']['name'],cat=m['league']['category'],ini=m.get('startTime') or m.get('startTimestamp') or m.get('date'),fin=m.get('endTime'),est=str(m.get('status')),a=m['home']['name'],b=m['away']['name'],ida=m['home']['id'],idb=m['away']['id'],sa=h.get('current'),sb=a.get('current'),s=s))
            for k,v in m.items():
                if v not in (None,[],{}): K[k]+=1
D=pd.DataFrame(R).drop_duplicates('id'); D.to_pickle('/home/user/ag_datos/ola5/mesa/dsa.pkl')
if __name__=='__main__':
    print(len(D),K.most_common(60)); print(D.iloc[100].to_dict()); print(D.est.value_counts().head(8)); print(D.groupby('lig').size().sort_values(ascending=False).head(15)); print(D.s.map(len).value_counts())
