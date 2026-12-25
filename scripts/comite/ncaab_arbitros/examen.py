# Uso: examen.py <dir espn> <ncaab.pkl (líneas unidas)> <dir registro en papel>
import sys,glob,gzip,json,os,numpy as np,pandas as pd
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','nba_estructural')); from arbitros import tendencias,percentil_previo
ESP,PK,PAP=sys.argv[1:4]; rng=np.random.default_rng(7)
def par(s):
    try: return float(str(s).split('-')[1])
    except Exception: return np.nan
def num(x):
    try: return float(x)
    except Exception: return np.nan
R=[]
for f in sorted(glob.glob(ESP+'/nbaest__espn_ncaab_*.jsonl.gz')):
    for l in gzip.open(f,'rt'):
        r=json.loads(l); b=r.get('box') or {}; h,a=b.get('home') or {},b.get('away') or {}
        R.append((str(r['id']),'|'.join(o['n'] for o in r.get('ofic') or [] if o.get('n')),par(h.get('freeThrowsMade-freeThrowsAttempted'))+par(a.get('freeThrowsMade-freeThrowsAttempted')),num(h.get('fouls'))+num(a.get('fouls'))))
R=pd.DataFrame(R,columns=['id','ofic_s','fta','fouls']).drop_duplicates('id')
D=pd.read_pickle(PK); D['id']=D.id.astype(str); D=D.merge(R,on='id',how='left'); D['fecha']=pd.to_datetime(D.fecha); D=D.sort_values(['fecha','t']).reset_index(drop=True)
D.loc[D.fta<=0,'fta']=np.nan; D.loc[D.fouls<=0,'fouls']=np.nan; D['pts']=D.ph+D.pa
def mp(c):
    g=D.groupby(['temp','fecha'])[c].agg(['sum','count']).groupby(level=0).cumsum().groupby(level=0).shift(1); return D.join((g['sum']/g['count']).rename('x'),on=['temp','fecha'])['x']
D['r_fta']=D.fta-mp('fta'); D['r_fou']=D.fouls-mp('fouls')
T=tendencias(D,['r_fta','r_fou'],k=20.0,lam=.98); ok=(T.r_fta_nmin>=15).values
for m in('r_fta','r_fou'): D['p_'+m]=percentil_previo(T[m+'_rec'].where(ok).values,D.fecha.values,w=6000)
D['regla']=(D.p_r_fta<=.10)|(D.p_r_fou<=.10); D['alto']=(D.p_r_fta>=.90)|(D.p_r_fou>=.90); D['valida']=D.p_r_fta.notna()&D.to.notna()&D.to.between(90,220)&(D.pts>=70)
D['q']=D.qu.where(D.qu.between(1.5,2.5),1/1.1+1); D['u']=np.where(D.pts<D.to,D.q-1,np.where(D.pts>D.to,-1,0))
D['q2']=D.qo.where(D.qo.between(1.5,2.5),1/1.1+1); D['o']=np.where(D.pts>D.to,D.q2-1,np.where(D.pts<D.to,-1,0))
V=D[D.valida].copy(); c1,c2,c3=[pd.Timestamp(x) for x in('2015-11-24','2018-12-16','2021-08-01')]
V['f']=np.select([V.fecha<c1,V.fecha<c2,V.fecha<c3],['1 entreno','2 elegir','3 ciego 18-21'],'4 fuera 21-26')
def inf(x,c='u'):
    x=x[c].values; return f'n {len(x):5d} acierta {100*(x>0).sum()/max((x!=0).sum(),1):.1f}% ROI {100*x.mean():+.1f}% z {x.mean()/(x.std(ddof=1)/len(x)**.5):.2f}'
B=V[V.regla]; print('partidos con trío y línea',len(V)); 
for f,g in B.groupby('f'): print(f,inf(g),'| todos los Menos',inf(V[V.f==f]))
P=B[B.fecha>=c2]; print('POSTERIOR A LA ELECCIÓN',inf(P)); dia=P.groupby('fecha').u.agg(['sum','size']); m=P.u.mean(); e=dia['sum']-m*dia['size']; print('z por días',round(m/(np.sqrt((e**2).sum())/len(P)),2))
print('espejo (trío que pita mucho → Más) posterior',inf(V[V.alto&(V.fecha>=c2)],'o'))
print('por temporada',' '.join(f"{t}:{100*g.u.mean():+.0f}%({len(g)})" for t,g in B.groupby('temp')))
print('por mes (posterior)',' '.join(f"{t}:{100*g.u.mean():+.0f}%({len(g)})" for t,g in P.groupby(P.fecha.dt.month)))
print('los dos percentiles <=10%:',inf(P[(P.p_r_fta<=.1)&(P.p_r_fou<=.1)]),'| <=5% alguno',inf(P[(P.p_r_fta<=.05)|(P.p_r_fou<=.05)]))
# azar: mismos números de apuestas por mes, elegidas al azar entre los válidos
W=V[V.fecha>=c2].copy(); W['ym']=W.fecha.dt.to_period('M').astype(str); k=W[W.regla].groupby('ym').size(); S=np.zeros(3000)
for ym,g in W.groupby('ym'):
    n=k.get(ym,0)
    if n: u=g.u.values; S+=u[np.argsort(rng.random((3000,len(u))),axis=1)[:,:n]].sum(1)
S/=len(P); print('azar: media',round(100*S.mean(),2),'% · veces que iguala',(S>=m).mean())
sem=P.groupby(P.fecha.dt.to_period('W')).u.sum().sort_values(ascending=False).index[:3]; print('sin 3 mejores semanas',inf(P[~P.fecha.dt.to_period('W').isin(sem)]))
x=P.assign(r=P.ofic_s.str.split('|')).explode('r').groupby('r').u.sum().sort_values(ascending=False).index[:10]; print('sin los 10 árbitros más rentables',inf(P[~P.ofic_s.apply(lambda s:any(r in s.split('|') for r in x))])); x=P.groupby('h').u.sum().sort_values(ascending=False).index[:15]; print('sin los 15 locales más rentables',inf(P[~P.h.isin(x)]))
print('puntos − línea: con la regla',round((P.pts-P.to).mean(),2),'resto',round((W[~W.regla].pts-W[~W.regla].to).mean(),2))
# ---------- ejecutable: precio real de compra al avisar
rows=[]
for l in open(PAP+'/picks.jsonl'):
    p=json.loads(l); lp=(p.get('linea_pre') or {}).get('total'); lv=(p.get('linea_vivo') or {}).get('total')
    for z in p.get('mercados',[]):
        if z.get('f')=='kalshi' and lp and z.get('no_ask') and 0<z['no_ask']<1 and z.get('linea'): rows.append((p['id'],lp,lv,z['linea']-lp,z['no_ask'],1-(z.get('yes_ask') or np.nan)))
K=pd.DataFrame(rows,columns='id pre vivo x c b'.split()); print('partidos en papel con precio Kalshi',K.id.nunique(),'| línea en directo − previa',(K.drop_duplicates('id').vivo-K.drop_duplicates('id').pre).dropna().describe()[['count','mean']].round(2).to_dict())
# línea justa implícita de Kalshi al avisar, frente a la previa
def jus(g): g=g.sort_values('x'); mid=((g.c+g.b)/2).values; return np.interp(.5,mid,g.x.values) if mid.min()<.5<mid.max() else np.nan
j=K.groupby('id').apply(jus,include_groups=False).dropna(); print('línea justa Kalshi − previa: media',round(j.mean(),2),'mediana',round(j.median(),2),'n',len(j))
for ex in(0,2,4,6,8,10):
    q=K[(K.x-ex).abs()<=1]; c=q.groupby('id').c.mean(); fee=.07*c*(1-c); cost=(c+fee).mean(); out=[]
    for f in sorted(V.f.unique())+['post']:
        g=P if f=='post' else B[B.f==f]; w=(g.pts<g.to+ex); n=(g.pts!=g.to+ex); out.append(f'{f[:7]} {100*w.sum()/n.sum():.1f}%')
    w=(P.pts<P.to+ex).sum()/(P.pts!=P.to+ex).sum(); print(f'+{ex}: precio Kalshi con comisión {cost:.3f} (cuota {1/cost:.2f}, {len(c)} partidos) | aciertos',' '.join(out),f'| equilibrio cuota {1/w:.2f} | ROI posterior {100*(w/cost-1):+.1f}%')
