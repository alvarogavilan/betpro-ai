import gzip,json; from com import *
R=pickle.load(open('res_mlb.pkl','rb')); rows=[]
for a in('20240320','20250320','20260320'):
    for l in gzip.open(f'rel_espn_mlb_{a}.jsonl.gz','rt'):
        r=json.loads(l)
        if r['temp']==1: continue
        h=[c[1] for c in r['cab'] if c[0]=='home'][0]; y=R.get((r['e'],'','F5dif'))
        if y is None: continue
        for pv,ps in r['props'].items():
            m={}
            for x in ps:
                if x[0]=='1st 5 Innings Moneyline' and x[2]: m.setdefault('h' if x[1]=='e'+h else 'a',x[2])
            if len(m)==2 and 1.01<1/m['h']+1/m['a']<1.15:
                o=next((q[2] for q in r['odds'] if q[0]==pv),{}); f=lambda k:(((o.get(k) or {}).get('open') or {}).get('moneyLine') or {}).get('value')
                rows.append((r['e'],r['t'][:10],m['h'],m['a'],f('homeTeamOdds'),f('awayTeamOdds'),y))
d=pd.DataFrame(rows,columns='e f oh oa mh ma y'.split()); d['fase']=np.where(d.f<'2026-01-01','E',np.where(d.f<'2026-07-01','L','C')); print(d.groupby('fase').size().to_dict())
d['ph']=(1/d.oh)/(1/d.oh+1/d.oa); d['mh']=pd.to_numeric(d.mh,errors='coerce'); d['ma']=pd.to_numeric(d.ma,errors='coerce'); d['pm']=(1/d.mh)/(1/d.mh+1/d.ma); d['df']=d.ph-d.pm
A=pd.concat([d.assign(p=d.oh,g=np.where(d.y==0,0,np.where(d.y>0,d.oh-1,-1)),c='local',dd=d.df,q=d.ph),d.assign(p=d.oa,g=np.where(d.y==0,0,np.where(d.y<0,d.oa-1,-1)),c='visit',dd=-d.df,q=1-d.ph)])
V={'local':A.c=='local','visitante':A.c=='visit','favorito':A.q>.5,'no fav':A.q<.5,'fav>=.6':A.q>=.6,'no fav<=.4':A.q<=.4,'local no fav':(A.c=='local')&(A.q<.5),'visit fav':(A.c=='visit')&(A.q>.5),'F5 mejor que partido >=2pt':A.dd>=.02,'F5 peor que partido >=2pt':A.dd<=-.02}
for k,m in V.items(): print(f'{k:28s}',' '.join('%s %d %+.1f z%.1f'%(f,*(lambda x:(x[0],x[1]*100,x[2]))(z(A.g[m&(A.fase==f)],A.e[m&(A.fase==f)]))) for f in 'EL'))
