"""Ciego de la variante 12 (NFL parciales) en Kalshi + el total del partido en los mismos partidos. Uso: nfl_ciego.py <dir ag_datos>"""
import sys,gzip,json,re,numpy as np,pandas as pd
D=sys.argv[1]; g=pd.read_pickle(D+'/ola3_props_tiempo/nfl_v.pkl'); rng=np.random.default_rng(7); g['w']=np.minimum(g.w1,g.w2)
A={'JAC':'JAX','LAR':'LA','WSH':'WAS','ARZ':'ARI','LVR':'LV'}; S={'KXNFLTEAMTOTAL':'equipo','KXNFL1HTEAMTOTAL':'equipo 1.ª mitad','KXNFL1HTOTAL':'1.ª mitad','KXNFL1QTOTAL':'1.er cuarto','KXNFL2QTOTAL':'2.º cuarto','KXNFL3QTOTAL':'3.er cuarto','KXNFL4QTOTAL':'4.º cuarto','KXNFLTOTAL':'PARTIDO'}
K={}
for r in g.itertuples(): K[(r.gameday,frozenset((r.away_team,r.home_team)))]=r.game_id
eq=set(g.home_team)|set(g.away_team)|{'LA','LAC','MIN','DET','NO','LV','IND','ATL','DAL','HOU','ARI'}; X=[]; mal=0; tarde=0
def par(s):
    for i in(2,3):
        a,b=A.get(s[:i],s[:i]),A.get(s[i:],s[i:])
        if a in eq and b in eq: return a,b
for l in gzip.open(D+'/ola2_inventor_deportes/eeuu/kalshi_eeuu.jsonl.gz','rt'):
    r=json.loads(l)
    if r['series'] not in S or not r.get('pre'): continue
    q=r['pre']; m=re.match(r'[^-]+-(\d\d[A-Z]{3}\d\d)([A-Z]+)-?(.*)',r['ticker']); t=m and par(m[2])
    if not t: mal+=1; continue
    d=pd.to_datetime(m[1],format='%y%b%d').strftime('%Y-%m-%d'); i=K.get((d,frozenset(t)))
    if i is None: continue
    if q['ts']>r['start']: tarde+=1; continue
    if not(q.get('bid') and q.get('ask')) or q['ask']>=1 or q['ask']-q['bid']>.10 or (q.get('vol_hasta') or 0)<20 or r['result'] not in('yes','no'): continue
    e=re.sub(r'\d.*','',m[3]) if 'TEAM' in r['series'] else ''; X.append((i,d,r['series'],e,r['floor_strike'],q['bid'],q['ask'],r['result']=='yes',r['start']-q['ts']))
x=pd.DataFrame(X,columns='game_id,d,s,e,k,bid,ask,si,edad'.split(',')); print('sin equipos',mal,'vela tardía',tarde,'filas',len(x),x.d.min(),x.d.max(),'antigüedad mediana s',x.edad.median(),'máx',x.edad.max())
x=x[x.d>='2025-12-01']; x['bal']=((x.bid+x.ask)/2-.5).abs(); x=x.sort_values('bal').drop_duplicates(['game_id','s','e']); x=x[x.bal<=.2].merge(g[['game_id','w']],on='game_id').reset_index(drop=True)
f=lambda c:1/(c+.07*c*(1-c)); x['no']=np.where(x.si,-1.,f(1-x.bid)-1); x['yes']=np.where(x.si,f(x.ask)-1,-1.); v=(x.w>=10).values; T=(x.s=='KXNFLTOTAL').values
def tx(u,k):
    k=np.asarray(k); u=u.values[k]; d=x.d.values[k]
    if len(u)<5: return f'n {len(u)}'
    m=u.mean(); a=pd.Series(u-m).groupby(d).sum(); return f'n {len(u):4d} ({x.game_id[k].nunique():3d} partidos, {len(a):3d} días) ac {100*(u>0).mean():4.1f}% ROI {100*m:+6.1f}% z {m*len(u)/np.sqrt((a**2).sum()):+5.2f}'
print('VIENTO → Menos, parciales',tx(x.no,v&~T)); print('  contrario Más',tx(x.yes,v&~T)); print('  sin viento Menos',tx(x.no,~v&~T)); print('  PARTIDO ENTERO, mismos partidos: Menos',tx(x.no,v&T&x.game_id.isin(x.game_id[v&~T]).values))
for s,n in S.items(): print(f'    {n:18s}',tx(x.no,v&(x.s==s).values))
z=x[~T]; E=z.drop_duplicates('game_id')[['game_id','d','w']].reset_index(drop=True); ip=z.game_id.map({a:i for i,a in enumerate(E.game_id)}).values; o0=np.argsort(E.d.values,kind='stable'); fg=E.d.values[o0]; P=[]
for _ in range(500): o=np.lexsort((rng.random(len(E)),fg)); per=np.empty(len(E),int); per[o0]=o0[o]; P.append(z.no.values[E.w.values[per][ip]>=10].mean())
print(f'  placebo: media {100*np.mean(P):+.1f}%, iguala o supera el {100*np.mean(np.array(P)>=x.no[v&~T].mean()):.1f}%')
u=x.no[v&~T&(x.d>='2026-01-01').values]; print(f'  2026: {len(u)} apuestas, {50*u.sum():+.0f} € a 50 € (parciales)'); u=x.no[v&T&(x.d>='2026-01-01').values]; print(f'  2026 partido entero: {len(u)} apuestas, {50*u.sum():+.0f} €')
print('  parciales a un 3 % peor',round(100*np.where(x.no[v&~T]>0,(x.no[v&~T]+1)*.97-1,-1).mean(),1),'| sin los 3 mejores días',tx(x.no,v&~T&~x.d.isin(x[v&~T].groupby('d').no.sum().nlargest(3).index).values))
