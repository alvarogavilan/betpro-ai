import gzip,json,glob,pandas as pd,datetime as dt
MK={'To Receive a Card':'T','Fouls Committed Milestones':'F','Fouls Milestones':'R','First To Receive a Card':'P'}
r=[]
for fn in ['/home/user/ag_datos/ideas/dk.gz']+sorted(glob.glob('/home/user/ag_datos/ola2_faltas_tarjeta/dk_*.gz')):
    for l in gzip.open(fn,'rt'):
        d=json.loads(l); f=dt.datetime.fromisoformat(d['f'].replace('Z','+00:00'))
        for p in d.get('ps') or []:
            if p['k'] in MK and p.get('a'):
                u=dt.datetime.fromisoformat(p['u'].replace('Z','+00:00')) if p.get('u') else None; c=p.get('current') or {}; o=p.get('open') or {}
                r.append((d['ev'],d['l'],d['f'],MK[p['k']],p['a'],(u-f).total_seconds()/60 if u else None,c.get('over'),c.get('target'),o.get('over'),o.get('target'),'0' if 'ideas' in fn else '1'))
r=pd.DataFrame(r,columns='ev l f k a min c tc o to src'.split()); r.to_pickle('/home/user/ag_datos/ola2_faltas_tarjeta/dk.pkl')
print(r.groupby('src').agg(n=('ev','nunique'),a=('f','min'),b=('f','max')));print(r.groupby([r.f.str[:7],'k']).ev.nunique().unstack()); print(r.groupby('k')[['c','o']].count(), r.groupby('k').size()); print(pd.cut(r['min'],[-1e6,-1000,-60,-5,0,5,60,120,1e7]).value_counts())
print(r[r.k=='F'].tc.value_counts().head(8)); print('misma línea',(r.tc==r.to).groupby(r.k).mean()); print(r.duplicated(['ev','k','a','tc','src']).mean())
x=r[(r.k=='T')]; print((x.c/x.o).describe()); print(r[r.src=='1'].ev.isin(r[r.src=='0'].ev).mean())
