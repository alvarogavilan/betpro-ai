import sys,os,json,gzip,re; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from base import *
N='/home/user/datos/nvp/'; NV='/tmp/claude-0/s/121186258727/scratchpad/nvp/'
G=pd.read_csv(N+'games.csv',low_memory=False); G=G[(G.season>=2006)&G.total.notna()&G.total_line.notna()].copy(); G['aire']=G.roof.isin(['outdoors','open'])&(G.location!='Neutral')
VIVOS='BUF MIA NE NYJ NYG BAL CIN CLE PIT JAX TEN DEN KC PHI WAS CHI GB CAR TB SF SEA'.split()
J=lambda f:{x['game_id']:x.get('h') for x in map(json.loads,gzip.open(NV+f,'rt'))}
e5,pv,ru=J('era5.jsonl.gz'),J('prev.jsonl.gz'),J('runs.jsonl.gz'); g0=lambda d,i,c:((d.get(i) or {}).get(c) or [None])[0]
G['era']=[g0(e5,i,'wind_speed_10m') for i in G.game_id]; G['f0']=[g0(pv,i,'wind_speed_10m') for i in G.game_id]
for k in range(1,7): G[f'f{k}']=[g0(ru,i,f'wind_speed_10m_previous_day{k}') for i in G.game_id]
G['r0']=[g0(ru,i,'wind_speed_10m') for i in G.game_id]; am=lambda a:(np.nan if a!=a or not a else 1+a/100 if a>0 else 1-100/a); G['qu']=G.under_odds.map(am)
O={}
def fr(v):
    try: a,b=str(v).split('/'); return 1+float(a)/float(b)
    except Exception: return np.nan
def tl(d):
    v=((d or {}).get('total') or {}); v=v.get('american') or v.get('alternateDisplayValue')
    try: return float(re.sub('[oOuU]','',str(v)))
    except Exception: return np.nan
for l in gzip.open(N+'espn_odds.jsonl.gz','rt'):
    x=json.loads(l); d=dict(ls=[])
    for o in x['odds']:
        c=o['provider']['name']
        if 'Live' in c or c in('accuscore','teamrankings','numberfire','consensus','Betradar'): continue
        if c=='Bet 365':
            t=(o.get('bettingOdds') or {}).get('teamOdds') or {}; a=(t.get('preMatchTotalHandicap') or {}).get('value'); q=fr((t.get('preMatchTotalUnder') or {}).get('value'))
            try: d['b365'],d['qb']=float(a),q
            except Exception: pass
            continue
        if o.get('overUnder'): d['ls'].append(o['overUnder'])
        if o.get('open') and 'ap' not in d and c in('DraftKings','ESPN BET'): d['ap'],d['ci']=tl(o['open']),tl(o.get('close'))
    O[x['game_id']]=d
for c in('b365','qb','ap','ci'): G[c]=[O.get(i,{}).get(c,np.nan) for i in G.game_id]
G['mn']=[min(O.get(i,{}).get('ls') or [np.nan]) for i in G.game_id]; G['md']=[np.median(O.get(i,{}).get('ls') or [np.nan]) for i in G.game_id]
G['dia']=pd.to_datetime(G.gameday); G['q']=G.qu.where(G.qu.between(1.6,2.3),1.87); G.to_pickle(S+'nfl.pkl')
A=G[G.aire]; R=lambda x,l='total_line',q=1.87:r(liq(x.total,x[l],q))
print('partidos al aire libre',len(A),'| viento nflverse que falta por temporada',A.wind.isna().groupby(A.season).mean().round(2).loc[2018:].to_dict())
F={'2006-15':A.season<=2015,'2016-20':A.season.between(2016,2020),'2021-26':A.season>=2021}
for s in('wind','era'):
    print(f'a) señal {s} ≥10 al cierre, 1,87:',' | '.join(f'{n} {R(A[k&(A[s]>=10)])}' for n,k in F.items()))
print('   medido ≥10 o previsto si falta, 2021-26',R(A[F['2021-26']&(A.wind.fillna(A.f0)>=10)]),'| contraste <10 todas las épocas',R(A[A.wind.fillna(A.f0)<10]))
x=A[(A.season>=2019)&(A.wind.fillna(A.f0)>=10)&A.b365.between(28,65)]; print('   total de nflverse menos otras casas (2019+):',(x.total_line-x.b365).mean().round(2),'Bet365;',(x.total_line-x.md).mean().round(2),'mediana de casas; por temporada (mediana)',(x.total_line-x.md).groupby(x.season).mean().round(2).to_dict()); print('   mismos partidos: nflverse',R(x),'| Bet365',R(x,'b365'),'| Bet365 cuota real',r(liq(x.total,x.b365,x.qb.where(x.qb.between(1.6,2.3),1.9))),'| mediana',R(x[x.md.notna()],'md'),'| peor',R(x[x.mn.notna()],'mn'))
y=A[(A.season>=2019)&A.md.notna()]; print('   en todos los partidos nflverse − mediana casas',(y.total_line-y.md).mean().round(3),'· |dif|>1.5',((y.total_line-y.md).abs()>1.5).mean().round(3))
# señal real del aviso
Q=A[A.f2.notna()&A.f1.notna()].copy(); Q['av']=Q[['f2','f1','r0']].max(axis=1); Q['lin']=Q.md.fillna(Q.total_line)
print('\nb) señal que se tenía (previous-runs), partidos',len(Q),Q.groupby('season').size().to_dict())
for n,k in(('−2 días ≥10',Q.f2>=10),('−1 día ≥10',Q.f1>=10),('día 0 ≥10',Q.r0>=10),('primer aviso (−2, −1 ó 0 llega a 10)',Q.av>=10),('−2 y −1 las dos ≥10',(Q.f2>=10)&(Q.f1>=10)),('llega a 10 solo en una',(Q.av>=10)&~((Q.f2>=10)&(Q.f1>=10))),('−2 ≥12',Q.f2>=12),('−2 ≥8',Q.f2>=8),('ninguna ≥10',Q.av<10)):
    x=Q[k]; a=x[x.ap.notna()]; print(f'  {n:38s} cierre {R(x)} | apertura {R(a,"ap")} | a mitad de camino {r(liq(a.total,(a.ap+a.ci)/2,1.87))} | mov {(a.ci-a.ap).mean():+.2f} | puntos−cierre {(x.total-x.total_line).mean():+.2f} | por temp',{t:f'{100*np.mean(liq(g.total,g.total_line,1.87)):+.0f}' for t,g in x.groupby('season')})
# dilución: puntos−línea esperado según el viento de verdad × reparto del viento de verdad cuando la previsión −2 da ≥10
H=A[A.season<=2023].copy(); H['v']=H.era; b=[-1,5,7.5,10,12.5,15,99]; H['t']=pd.cut(H.v,b); H['z']=H.total-H.total_line; H['w']=np.where(H.total<H.total_line,1.,np.where(H.total>H.total_line,0,np.nan)); ef=H.groupby('t',observed=False).agg(z=('z','mean'),w=('w','mean'),n=('z','size')); print('\nc) efecto por viento real (ERA5) 2006-23\n',ef.round(3).T.to_string())
for n,k in(('−2 días ≥10',Q.f2>=10),('primer aviso',Q.av>=10),('dos avisos',(Q.f2>=10)&(Q.f1>=10))): w=pd.cut(Q.era[k],b).value_counts(normalize=True).reindex(ef.index); print(f'  {n}: viento real medio {Q.era[k].mean():.1f}, ≥10 de verdad {(Q.era[k]>=10).mean():.0%} → acierto esperado {100*(w*ef.w).sum():.1f}% y {(w*ef.z).sum():+.2f} puntos')
# escalera
print('\nd) escalera, precio justo = curva de todos los partidos sin viento (centrada en 50 %)')
C0=G[~G.aire|(G.wind.fillna(G.era)<10)]; d=(C0.total-C0.total_line).values; base=(d<0).sum()/(d!=0).sum(); lo=lambda p:np.log(p/(1-p))
W1=A[A.wind.fillna(A.f0)>=10]; W2=Q[Q.av>=10]
for k in(0,1,2,3,4,5,6,7,10):
    p=(d<k).sum()/(d!=k).sum(); p=1/(1+np.exp(-(lo(p)-lo(base)))); q=1/p/1.05; ac=lambda x:(x.total<x.total_line+k).sum()/(x.total!=x.total_line+k).sum(); u=liq(W1.total,W1.total_line+k,q); print(f'  +{k:<2d} justa {1/p:.2f} casa(5%) {q:.2f} | viento medido 2006-26 acierta {ac(W1):.1%} {r(u)} | 2021-26 {r(u[(W1.season>=2021).values])} | aviso real 2024-26 acierta {ac(W2):.1%} {r(liq(W2.total,W2.total_line+k,q))} | equilibrio {1/ac(W1):.2f}')
