# Escalera de líneas seguras con precio real de Kalshi aplicado a todos los partidos. Uso: escalera.py games.csv kal.pkl <dir cfb>
import sys,re,numpy as np,pandas as pd
from math import erf
GAMES,KAL,CFB=sys.argv[1:4]
# ---------- partidos: s = puntos que recibe el no favorito, m = margen del no favorito, t = total de cierre, tot = puntos
g=pd.read_csv(GAMES).dropna(subset=['result','spread_line','total_line']); g=g[g.spread_line!=0]
nfl=pd.DataFrame(dict(dep='NFL',y=g.season,s=g.spread_line.abs(),t=g.total_line,m=np.where(g.spread_line>0,-g.result,g.result),tot=g.home_score+g.away_score))
L=pd.read_csv(CFB+'/o_cfb_line_odds.csv.gz',low_memory=False); T=L[(L.market_type=='total')&L.lines.notna()].groupby('game_id').lines.median()
P=L[(L.market_type=='spread')&L.lines.notna()].copy(); ab=pd.concat([P[['abbr','home_team_id']].rename(columns={'home_team_id':'tid'}),P[['abbr','away_team_id']].rename(columns={'away_team_id':'tid'})])
amap=ab.dropna().groupby('abbr').tid.agg(lambda s:s.value_counts().index[0]); P['tid']=P.abbr.map(amap); P=P[P.tid==P.home_team_id]; H=P.groupby('game_id').lines.median()
import glob
C=pd.concat([pd.read_csv(f,low_memory=False)[['game_id','season','home_points','away_points']] for f in glob.glob(CFB+'/s2*.csv')]).dropna().drop_duplicates('game_id').set_index('game_id')
C['h']=H; C['t']=T; C=C.dropna(); C=C[(C.h!=0)&C.t.between(25,95)]; r=C.home_points-C.away_points
print('NCAAF',len(C),'el local cubre',round(((r+C.h)>0).mean(),3),'corr',round(np.corrcoef(-C.h,r)[0,1],2))
ncaa=pd.DataFrame(dict(dep='NCAAF',y=C.season.astype(int),s=C.h.abs(),t=C.t,m=np.where(C.h<0,-r,r),tot=C.home_points+C.away_points))
D=pd.concat([nfl,ncaa],ignore_index=True); D['s']=(D.s*2).round()/2; D['t']=(D.t*2).round()/2
D['f']=np.where(D.y<=2013,'E',np.where(D.y<=2019,'L','C'))
# ---------- precios reales
k=pd.read_pickle(KAL); k=k[k.s.isin(['KXNFLSPREAD','KXNFLTOTAL','KXNCAAFSPREAD','KXNCAAFTOTAL'])&(k.age<=7200)].copy(); k['k']=pd.to_numeric(k.k); k['mid']=(k.bid+k.ask)/2; k=k[(k.ask-k.bid<=.06)&(k.bid>=0)&(k.ask<=1)]
def med(x):
    x=x.sort_values('k'); return np.nan if len(x)<3 or x.mid.max()<.5 or x.mid.min()>.5 else float(np.interp(-.5,-x.mid.values,x.k.values))
k['eq']=k['tk'].str.extract(r'-([A-Z]+)\d+$')[0].fillna('')
tt=k[k.s.str.endswith('TOTAL')]; Tm=tt.groupby('j').apply(med,include_groups=False)
sp=k[k.s.str.endswith('SPREAD')].copy(); Sm=sp.groupby(['j','eq']).apply(med,include_groups=False).dropna().rename('S').reset_index(); sp=sp.merge(Sm,on=['j','eq']); sp['T']=sp.j.map(Tm); tt=tt.assign(T=tt.j.map(Tm)); sd=Sm.groupby('j').S.max(); tt['S']=tt.j.map(sd).fillna(3)
sp=sp.dropna(subset=['T']); tt=tt.dropna(subset=['T'])
fee=lambda c:.07*c*(1-c)
PX={}
def precio(dep,merc,lado,s,t,kk):   # coste medio (con comisión) de partidos con línea parecida
    key=(dep,merc,lado,s if merc=='H' else round(s/7),round(t/2),kk)
    if key in PX: return PX[key]
    x=(sp if merc=='H' else tt); x=x[x.dep==dep]
    if merc=='H': w=np.exp(-.5*((x.S-s)/.8)**2-.5*((x['T']-t)/5)**2-.5*((x.k-x.S-(kk-s))/.6)**2-.5*((x.k-kk)/.4)**2)
    else: w=np.exp(-.5*((x['T']-t)/3)**2-.5*((x.k-x['T']-(kk-t))/.7)**2-.5*((x.S-s)/8)**2)
    c=(1-x.bid) if lado in('dog','menos') else x.ask
    n=w.sum()**2/max((w**2).sum(),1e-12); v=np.nan
    if n>=6 and w.sum()>=3: v=float((w*c).sum()/w.sum()); v+=fee(v)
    PX[key]=v; return v
med5=lambda x:np.floor(x)+.5
def apuestas(q,merc,lado,e):
    s,t=q.s.values,q.t.values
    if merc=='H':
        kk=s+e if lado=='dog' else s-e; kk=np.where(kk%1==0,kk-.5 if lado=='dog' else kk+.5,kk)   # siempre medio punto, el menos favorable
        w=(q.m.values+kk>0) if lado=='dog' else (q.m.values+kk<0)
    else:
        kk=t-e if lado=='mas' else t+e; kk=np.where(kk%1==0,kk+.5 if lado=='mas' else kk-.5,kk); w=(q.tot.values>kk) if lado=='mas' else (q.tot.values<kk)
    ok=(kk>0); c=np.array([precio(d,merc,lado,a,b,x) if o else np.nan for d,a,b,x,o in zip(q.dep,s,t,kk,ok)]); v=~np.isnan(c)&(c<.97)
    return w[v],c[v],q.f.values[v],q.y.values[v]
def r3(w,c): b=np.where(w,1/c-1,-1); return len(b),b.mean() if len(b) else 0,(b.mean()/(b.std(ddof=1)/len(b)**.5) if len(b)>5 and b.std()>0 else 0),w.mean() if len(b) else 0
if __name__=='__main__':
    out=[]
    for dep in('NFL','NCAAF'):
        X=D[D.dep==dep]; tm=X.t.median(); cel=[]
        for lado in('dog','fav'):
            for a,b in((1,2.5),(3,3),(3.5,6.5),(7,9.5),(10,16.5)):
                for tn,mm in(('bajo',X.t<45 if dep=='NFL' else X.t<52),('alto',X.t>=45 if dep=='NFL' else X.t>=52)):
                    for e in(4,5,6,7): cel.append((f'{lado} {a}-{b} total {tn} +{e}',X[X.s.between(a,b)&mm],'H',lado,e))
        qs=[-1,*X.t.quantile([.25,.5,.75]),200]
        for lado in('menos','mas'):
            for i in range(4):
                for sn,mm in(('corto',X.s<=6.5),('largo',X.s>6.5)):
                    for e in(3,5,7): cel.append((f'{lado} total {qs[i]:.0f}-{qs[i+1]:.0f} háncicap {sn} +{e}',X[(X.t>qs[i])&(X.t<=qs[i+1])&mm],'T',lado,e))
        for nom,q,merc,lado,e in cel:
            w,c,f,y=apuestas(q,merc,lado,e)
            if (f=='C').sum()<100: continue
            E,Lg,Ci=[r3(w[f==z],c[f==z]) for z in 'ELC']; EL=r3(w[f!='C'],c[f!='C']); To=r3(w,c); out.append((dep,nom,E,Lg,EL,Ci,To,(1/c).mean()))
    print('celdas con muestra',len(out)); pas=[o for o in out if o[2][1]>0 and o[3][1]>0 and o[4][2]>=1.65]; print('llegan a ciego',len(pas))
    F=lambda x:f'n{x[0]} {100*x[1]:+.1f}% z{x[2]:.2f} ac{100*x[3]:.0f}%'
    for o in sorted(pas,key=lambda o:-o[5][2]): print('PASA  ',o[0],o[1],'| E',F(o[2]),'| L',F(o[3]),'| CIEGO',F(o[5]),'| cuota',round(o[7],2))
    print('-- mejores en el total de los datos (informativo)')
    for o in sorted(out,key=lambda o:-o[6][2])[:18]: print(o[0],o[1],'| E',F(o[2]),'| L',F(o[3]),'| C',F(o[5]),'| todo',F(o[6]),'| cuota',round(o[7],2))
    pd.DataFrame([(o[0],o[1],*o[2],*o[3],*o[5]) for o in out]).to_csv('/dev/null')
    print('media de todas las celdas en ciego',round(100*np.mean([o[5][1] for o in out]),2),'%')
