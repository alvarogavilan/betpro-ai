"""Precio real de las líneas alternativas en Kalshi: NFL y NCAAF (última vela antes del partido) y MLB (12 h y 3 h antes). Uso: kalshi.py"""
import sys,json,gzip,glob,numpy as np,pandas as pd,warnings; warnings.filterwarnings('ignore')
sys.path.insert(0,'/home/user/ag_datos/ola6/escalones'); from escalones import *
from escalones import estimada
SC='/tmp/claude-0/s/121186258727/scratchpad/'; AD='/home/user/ag_datos/'
k=pd.read_pickle(SC+'eeuu/kal.pkl'); k=k[k.s.isin(['KXNFLTOTAL','KXNCAAFTOTAL'])].copy(); k['k']=pd.to_numeric(k.k); k['y']=k.y.astype(bool); k=k[(k.age<=7200)&(k.bid>0)&(k.ask<1)&(k.ask-k.bid<=.0601)]; k['mid']=(k.bid+k.ask)/2; k['tt']=pd.to_datetime(k.t,unit='s',utc=True)
print('Kalshi',k.groupby('s').j.nunique().to_dict(),k.groupby('s').tt.agg(['min','max']).astype(str).values.tolist())
L={}   # j → lado, tabla
for (s,j),x in k.groupby(['s','j']):
    x=x.sort_values('k')
    if len(x)<3 or x.mid.max()<.5 or x.mid.min()>.5: continue
    L[j]=dict(s=s,t=x.tt.iat[0],med=float(np.interp(-.5,-x.mid.values,x.k.values)),lo=x.k[x.y].max() if x.y.any() else -1,hi=x.k[~x.y].min() if (~x.y).any() else 999,x=x)
g=pd.read_csv(SC+'nvp/games.csv',low_memory=False).drop_duplicates('game_id'); g=g[(g.season>=2025)&g.total_line.notna()&g.total.notna()]; AB={'LA':'LA','WAS':'WAS','JAX':'JAC'}; PAR=[]
f=lambda a:AB.get(a,a)
idx={}
for r in g.itertuples(): d=pd.Timestamp(r.gameday).strftime('%y%b%d').upper(); idx[d+f(r.away_team)+f(r.home_team)]=r; idx[d+r.away_team+r.home_team]=r
for j,v in L.items():
    if v['s']=='KXNFLTOTAL' and j in idx: r=idx[j]; PAR.append((j,'viento',r.game_id,r.gameday,r.total_line,r.total))
print('NFL casados',len(PAR),'de',sum(v['s']=='KXNFLTOTAL' for v in L.values()))
sys.path.insert(0,'/home/user/betpro-ai/scripts/comite/estudios_eeuu'); import comun; c=comun.cfb(); c=c[(c.temp>=2025)&c['T'].notna()]; n0=0
for j,v in L.items():
    if v['s']!='KXNCAAFTOTAL': continue
    n0+=1; z=c[((c.t-v['t']).abs()<=pd.Timedelta('45min'))&(c.pts>v['lo'])&(c.pts<v['hi'])&((c['T']-v['med']).abs()<=3)]
    if len(z)==1: r=z.iloc[0]; PAR.append((j,'cero',r.gid,r.D,r['T'],r.pts))
P=pd.DataFrame(PAR,columns=['j','m','id','dia','lin','pts']); d2=P[P.m=='cero'].id.duplicated(keep=False); P=P.drop(P[P.m=='cero'][d2].index); print('NCAAF casados sin duda',(P.m=='cero').sum(),'de',n0)
B=c.set_index('gid'); P['hand']=[B.H.abs().get(i,np.nan) if m=='cero' else np.nan for m,i in zip(P.m,P.id)]
if __name__=='__main__':
    sel=set(T.id[T.m.isin(['viento','cero'])].astype(str)); P['bet']=P.id.astype(str).isin(sel); print(P.groupby(['m','bet']).size().to_dict())
    def compra(p,m,k0):   # escalón a precio real: marca de Kalshi más cercana a la línea del motor sin mejorarla (hasta 2 puntos)
        l=float(linea(m,[p.lin],k0)[0]); x=L[p.j]['x']
        if m=='viento': y=x[(x.k<=l)&(x.k>=l-2)]; 
        else: y=x[(x.k>=l)&(x.k<=l+2)]
        if not len(y): return None
        y=y.iloc[-1] if m=='viento' else y.iloc[0]; c=1-y.bid if m=='viento' else y.ask; c+=.07*c*(1-c); w=(not y.y) if m=='viento' else y.y; return dict(k=k0,q=1/c,w=w,u=(1/c-1) if w else -1.,dif=abs(y.k-l))
    for m in('viento','cero'):
        X=[]; 
        for p in P[P.m==m].itertuples():
            for k0,qm in ES[m]:
                r=compra(p,m,k0)
                if r: X.append(dict(r,id=p.id,dia=p.dia,bet=p.bet,hand=p.hand,qm=qm,lin=p.lin))
        X=pd.DataFrame(X); print(f'\n== {m}: precio real de Kalshi, comisión incluida')
        for nom,y in(('todos los partidos',X),('apuestas del método',X[X.bet])):
            n=y.groupby('id').k.transform('size'); y=y[n==3]; print(' ',nom,'con los tres escalones:',y.id.nunique())
            for k0,qm in ES[m]:
                z=y[y.k==k0]; print(f"    {k0}: n {len(z)} cuota mediana {z.q.median():.2f} (llega a {qm:.2f} en {100*(z.q>=qm-.005).mean():.0f} %) acierta {100*z.w.mean():.0f} % ganancia {100*z.u.mean():+.1f} % z {zdia(z.u,z.dia) if len(z)>2 else 0:+.2f} racha {racha(z.sort_values('dia').u.values):.1f}")
    # MLB calor 2026
    M=T[(T.m=='calor')&(T.y==2026)].copy(); b2=pd.read_pickle(AD+'verano/mlb_b2.pkl'); b2['pk']=b2.pk.astype(str); b2=b2.drop_duplicates('pk').set_index('pk'); M=M[M.id.isin(b2.index)]; KX={}; dup=set()
    for i in b2.index[b2.t.dt.year==2026]: q=(str(b2.t[i].tz_convert('America/New_York').date()),b2.vis[i]+b2['loc'][i]); dup|={q} if q in KX else set(); KX[q]=i
    R=[]
    for fn in sorted(glob.glob(AD+'verano/verano__mlb_kalshi_*.gz')):
        for l in gzip.open(fn,'rt'):
            r=json.loads(l); s=r['e'].split('-')[1]; q=(str(pd.Timestamp(r['t'],unit='s',tz='UTC').tz_convert('America/New_York').date()),s[11:])
            if q not in KX or q in dup: continue
            i=KX[q]; t0=b2.t[i].timestamp()
            if abs(t0-r['t'])>5400: continue
            for hh in(12,3):
                for m_ in r['m']:
                    v=[x for x in m_['v'] if t0-(hh+6)*3600<x[0]<=t0-hh*3600 and x[1] and x[2]]
                    if v and m_['y'] in('yes','no'):
                        bi,a=float(v[-1][1]),float(v[-1][2])
                        if 0<bi<a<1 and a-bi<=.0601: R.append((i,hh,m_['k'],a+.07*a*(1-a),m_['y']=='yes'))
    R=pd.DataFrame(R,columns=['id','hh','s','c','y']); m1=pd.read_pickle(AD+'ola5/adelantador/m1_tiempo.pkl'); m1=m1[m1.temp==2026]; ap=dict(zip(m1.pk.astype(str),m1.eap)); pt=dict(zip(m1.pk.astype(str),m1.runs)); dd=dict(zip(m1.pk.astype(str),m1.fecha.astype(str)))
    R['lin']=R.id.map(ap); R=R[R.lin.notna()]; R['bet']=R.id.isin(set(M.id)); mal=(R.y!=(R.id.map(pt)>R.s)); print('\nMLB 2026: resultado de Kalshi distinto del acta',mal.mean().round(4)); R=R[~mal]
    for hh in(12,3):
        print(f'== calor MLB, {hh} h antes, línea EXACTA del motor sobre la apertura')
        for nom,y in(('todos',R[R.hh==hh]),('apuestas',R[(R.hh==hh)&R.bet])):
            o=[]
            for k0,qm in ES['calor']: z=y[y.s==linea('calor',y.lin,k0)]; o.append(z.assign(k=k0,qm=qm,u=np.where(z.y,1/z.c-1,-1),q=1/z.c))
            z=pd.concat(o); z=z[z.groupby('id').k.transform('size')==3]; z['dia']=z.id.map(dd)
            for ent in(None,False,True):
                w=z if ent is None else z[(z.lin%1==0)==ent]; print(f"  {nom} {'línea '+('entera' if ent else 'media') if ent is not None else 'todas'}: "+' | '.join(f"-{k0} n {len(a)} cuota {a.q.median():.2f} (≥{qm:.2f} en {100*(a.q>=qm-.005).mean():.0f} %) ac {100*a.y.mean():.0f} % {100*a.u.mean():+.1f} % z {zdia(a.u,a.dia):+.2f} racha {racha(a.sort_values('dia').u.values):.1f}" for k0,qm in ES['calor'] for a in[w[w.k==k0]] if len(a)>4))
