"""J02 con cuota de DraftKings, mayo de 2026. Uso: python3 -I pichichi.py <dir tarj_mercado> <dir tm>"""
import sys,gzip,json,glob,unicodedata,numpy as np,pandas as pd
A,TM=sys.argv[1:3]; J=lambda f:[json.loads(l) for l in gzip.open(f,'rt')]; nr=lambda s:unicodedata.normalize('NFKD',str(s)).encode('ascii','ignore').decode().lower().strip()
S={d['ev']:d for f in glob.glob(A+'/hist_*.gz') for d in J(f)}; D={d['ev']:d for f in glob.glob(A+'/dk_*.gz') for d in J(f)}
g=pd.read_csv(TM+'/games.csv.gz',usecols=['game_id','competition_id','season','round','date'],low_memory=False); C={'GB1':'eng.1','ES1':'esp.1','IT1':'ita.1','L1':'ger.1','FR1':'fra.1'}; g=g[(g.season.astype(int)==2025)&g.competition_id.isin(C)]; g['j']=pd.to_numeric(g['round'].str.extract(r'^(\d+)')[0]); a=pd.read_csv(TM+'/appearances.csv.gz',usecols=['game_id','player_name','goals','date'],low_memory=False).merge(g[['game_id','competition_id','j']],on='game_id'); L=[]
for c,l in C.items():
    M=a[a.competition_id==c].j.max()
    for jj in(M,M-1):
        t=a[(a.competition_id==c)&(a.j<jj)].groupby('player_name').goals.sum().sort_values(ascending=False); ok={nr(p):n for p,n in t.items() if n>=t.iloc[0]-1}; di=set(a[(a.competition_id==c)&(a.j==jj)].date); print(l,jj,ok,sorted(di)[:3])
        for e,d in S.items():
            if d['l']==l and d['f'][:10] in di:
                o={p['a']:p['current']['over'] for p in D.get(e,{}).get('ps',[]) if p['k']=='Anytime Goalscorer' and p.get('a') and (p.get('current') or {}).get('over')}
                for x in d['j']:
                    if x[4]==1 and nr(x[1]) in ok: L.append((d['f'],l,x[1],o.get(x[0]),int((x[12] or 0)>0)))
L=pd.DataFrame(L,columns='f l nom o y'.split()); print(L.to_string()); x=L[L.o.notna()]; print('titulares',len(L),'marcan',L.y.sum(),'| con cuota',len(x),'marcan',x.y.sum(),'unidades',round(np.where(x.y==1,x.o-1,-1).sum(),2))
