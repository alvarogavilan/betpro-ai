"""H5: AFL y NRL (hombres y mujeres), líneas de Betfair (GitHub oficial de betfair-datascientists): (total−|hándicap|)/2 en el 5 % más bajo → Más. Precio de compra 60 min antes, comisión 5 %."""
import os,sys,tempfile,urllib.request,urllib.error,numpy as np,pandas as pd
U='https://raw.githubusercontent.com/betfair-datascientists/betfair-datascientists.github.io/master/docs/data/assets/'; O='/home/user/ag_datos/ola3_estudios_mundo/aus.pkl'; M=60
def prin(x):
    b,l,w=f'BEST_BACK_PRICE_{M}_MIN_PRIOR',f'BEST_LAY_PRICE_{M}_MIN_PRIOR','IS_WINNER'
    p=x.pivot_table(index=['EVENT_ID','LIN'],columns='L',values=[b,l],aggfunc='first').reindex(columns=pd.MultiIndex.from_product([[b,l],['A','B']]))
    e=lambda o:o/(o-1); A=np.fmax(p[(b,'A')],e(p[(l,'B')])); B=np.fmax(p[(b,'B')],e(p[(l,'A')])); q=pd.DataFrame(dict(oA=A,oB=B)).dropna(); ov=1/q.oA+1/q.oB-1; q=q[(ov<=.10)&(ov>-.02)]; q['mid']=(1/q.oA/(1/q.oA+1/q.oB)-.5).abs(); q=q[q.mid<=.08]
    return q.reset_index().sort_values('mid').drop_duplicates('EVENT_ID').set_index('EVENT_ID')
R=[]
if not os.path.exists(O):
    for lg in('AFL','NRL','AFLW','NRLW'):
        for y in range(2021,2027):
            f=tempfile.mktemp(suffix='.csv')
            try: urllib.request.urlretrieve(U+f'{lg}_{y}_All_Markets.csv',f)
            except urllib.error.HTTPError as e: print(lg,y,e.code); continue
            D=pd.read_csv(f,low_memory=False); os.remove(f); D['EVENT_DATE']=D.EVENT_DATE.astype(str)
            t=D[D.MARKET_NAME.isin(['Total Points','COMBINED_TOTAL'])].copy(); t['LIN']=t.HANDICAP; t['L']=t.RUNNER_NAME.map({'Over':'A','Under':'B'}); t=t[t.L.notna()&(t.LIN%1==.5)]
            h=D[D.MARKET_NAME.isin(['Handicap','HANDICAP'])].copy(); pr=h.RUNNER_NAME.astype(str); h['L']=np.where(pr==h.HOME_TEAM.astype(str),'A',np.where(pr==h.AWAY_TEAM.astype(str),'B',None))
            v=h.L.isna(); h.loc[v,'L']=[('A' if str(a).split()[0]==r.split()[0] else 'B' if str(b).split()[0]==r.split()[0] else None) for r,a,b in zip(pr[v],h.HOME_TEAM[v],h.AWAY_TEAM[v])]
            h=h[h.L.notna()]; h['LIN']=np.where(h.L=='A',h.HANDICAP,-h.HANDICAP); h=h[h.LIN%1==.5]
            if not len(t) or not len(h): print(lg,y,'sin mercados',len(t),len(h)); continue
            e=D.groupby('EVENT_ID').agg(d=('EVENT_DATE','first'),h=('HOME_TEAM','first'),a=('AWAY_TEAM','first'),gh=('HOME_SCORE','first'),ga=('AWAY_SCORE','first')).join(prin(t)[['LIN','oA','oB']]).join(prin(h)[['LIN']].rename(columns={'LIN':'sp'})); e['lg']=lg; e['y']=y; R.append(e.reset_index()); print(lg,y,len(e),e.LIN.notna().sum(),e.sp.notna().sum(),flush=True)
    pd.concat(R,ignore_index=True).to_pickle(O)
X=pd.read_pickle(O); X=X[X.LIN.notna()&X.sp.notna()&X.gh.notna()].copy(); X['I']=(X.LIN-X.sp.abs())/2; X['t']=X.gh+X.ga; X['u']=np.where(X.t>X.LIN,(X.oA-1)*.95,-1); X['f']=np.where(X.y<=2023,1,np.where(X.y==2024,2,3))
c=X[X.f==1].groupby('lg').I.quantile(.05); m=X.I<=X.lg.map(c); print('cortes',c.round(1).to_dict())
def est(x):
    n=len(x); 
    if n<2: return f'n {n}'
    r=x.u.mean(); return f'n {n:4d} ROI {100*r:+.1f}% z {r/np.sqrt(((x.u-r).groupby(x.d).sum()**2).sum())*n:+.2f} puntos−línea {(x.t-x.LIN).mean():+.1f}'
for k,nm in((1,'ENTRENO'),(2,'ELEGIR')): print(nm,'señal',est(X[m&(X.f==k)]),'| todos',est(X[X.f==k]))
