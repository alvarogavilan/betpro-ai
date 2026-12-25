# Precio real (Kalshi, ~30 min antes) de «no favorito con más margen» en la NFL: comprar el NO de «el favorito gana por más de k».
import sys,gzip,json,re,numpy as np,pandas as pd
g=pd.read_csv(sys.argv[1]); g=g[g.season>=2024].dropna(subset=['result','spread_line','total_line'])
AL={'LA':'LAR','JAC':'JAX','WSH':'WAS','ARZ':'ARI','BLT':'BAL','CLV':'CLE','HST':'HOU'}; n=lambda x:AL.get(x,x)
M='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
G={}
for r in g.itertuples():
    y,m,d=r.gameday.split('-'); G[(y[2:]+M[int(m)-1]+d,n(r.away_team)+n(r.home_team))]=r
rows=[];sin=set();ev=set()
for l in gzip.open(sys.argv[2],'rt'):
    if '"KXNFLSPREAD"' not in l: continue
    r=json.loads(l); p=r.get('pre') or {}; e=r['event_ticker'].split('-')[1]; f,eq=e[:7],e[7:]
    k=None
    for a in range(2,4):
        c=(f,n(eq[:a])+n(eq[a:])); 
        if c in G: k=c
    if not k: sin.add(e); continue
    x=G[k]; ev.add(e); t=n(re.sub(r'\d+$','',r['ticker'].split('-')[-1])); fav=n(x.home_team) if x.spread_line>0 else n(x.away_team)
    if t!=fav or x.spread_line==0: continue
    if not p.get('bid') or p.get('ask') is None: continue
    s=abs(x.spread_line); m=(-x.result if x.spread_line>0 else x.result)   # margen del no favorito
    c=1-p['bid']; fee=.07*c*(1-c); rows.append(dict(e=e,y=x.season,s=s,t=x.total_line,k=r['floor_strike'],ex=r['floor_strike']-s,c=c,c2=c+fee,w=m+r['floor_strike']>0,anch=p['ask']-p['bid']))
d=pd.DataFrame(rows); print('partidos con precio',len(ev),'sin cruzar',len(sin),list(sin)[:5],'filas',len(d)); d=d[d.anch<=.06]
def inf(q,nom):
    if not len(q): print(nom,'sin datos'); return
    b=np.where(q.w,1/q.c-1,-1); b2=np.where(q.w,1/q.c2-1,-1); print(f"{nom:44s} n {len(q):4d} acierta {100*q.w.mean():.1f}% cuota media {(1/q.c).mean():.3f} sin comisión {100*b.mean():+.1f}% con comisión {100*b2.mean():+.1f}% z {b.mean()/(b.std()/len(q)**.5):.2f} | cuota>=1,29: {100*(q.c<=1/1.29).mean():.0f}%")
q=d[d.s.between(1.5,2.5)]
for nom,m in (('PRINCIPAL total<45',q.t<45),('mismo, total>=45',q.t>=45),('todo',q.t>0)):
    for lo,hi in((5,5.9),(6,6.9),(7,8)): inf(q[m&q.ex.between(lo,hi)],f'+1,5/+2,5 {nom} extra {lo}-{hi}')
q=d[d.s.between(1,3)&(d.t<45)]; inf(q[q.ex.between(5,7)],'+1 a +3 total<45 extra 5-7')
print(d[d.s.between(1.5,2.5)&(d.t<45)&d.ex.between(6,6.9)].groupby('y').agg(n=('w','size'),acierto=('w','mean'),cuota=('c',lambda c:(1/c).mean())).round(3).to_string())
