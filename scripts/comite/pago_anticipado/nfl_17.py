"""Pago anticipado en NFL (17 puntos arriba): cuánto vale por banda de cuota, 2006-2025. Uso: python3 nfl_17.py <dir pbp parquet> <games.csv>
Ventaja máxima = marcador tras cada jugada del jugada a jugada de nflverse; cuota justa = moneyline de nflverse sin margen (potencia)."""
import sys,glob,numpy as np,pandas as pd
from concurrent.futures import ThreadPoolExecutor
def lee(f):
    d=pd.read_parquet(f,columns=['game_id','total_home_score','total_away_score']); d['m']=d.total_home_score-d.total_away_score; return d.groupby('game_id').m.agg(['max','min'])
with ThreadPoolExecutor(4) as e: M=pd.concat(e.map(lee,sorted(glob.glob(sys.argv[1]+'/p*.parquet'))))
g=pd.read_csv(sys.argv[2],low_memory=False); g=g[g.home_score.notna()&g.home_moneyline.notna()&g.away_moneyline.notna()].merge(M,left_on='game_id',right_index=True)
dec=lambda a: np.where(a>0,1+a/100,1+100/np.abs(a)); H,A=dec(g.home_moneyline.values),dec(g.away_moneyline.values); r=g.home_score.values-g.away_score.values
lo,hi=np.full(len(g),.8),np.full(len(g),1.6)
for _ in range(50): k=(lo+hi)/2; s=H**-k+A**-k; lo=np.where(s>1,k,lo); hi=np.where(s>1,hi,k)
X=pd.concat([pd.DataFrame(dict(s=g.season.values,O=O,p=O**-k,gana=r*sg>0,emp=r==0,v=v)) for O,sg,v in((H,1,g['max'].values),(A,-1,-g['min'].values))])
print('partidos',len(g),'margen medio',round(float((1/H+1/A).mean()-1)*100,2),'%')
for T in (17,):
    X['promo']=(X.v>=T)&~X.gana&~X.emp; X['cobra']=X.gana|(X.v>=T)
    print(f'\n{T} arriba y no gana: {X.promo.mean()*100:.2f} % de las apuestas'); print(f'{"cuota":>10} {"n":>6} {"salta %":>8} {"vale (pts ROI)":>14} {"ROI sin":>8} {"ROI con":>8} {"z":>6}')
    for a,b in ((1,1.2),(1.2,1.5),(1.5,2),(2,3),(3,6),(6,30),(1,30)):
        d=X[(X.O>a)&(X.O<=b)]; w=d.cobra*d.O-1+d.emp; s0=(d.gana*d.O-1+d.emp).mean(); print(f'{a:>5}-{b:<4} {len(d):>6} {d.promo.mean()*100:>8.2f} {(d.promo*d.O).mean()*100:>14.2f} {s0*100:>8.1f} {w.mean()*100:>8.1f} {w.mean()/w.std()*len(d)**.5:>6.2f}')
    X['era']=pd.cut(X.s,[2005,2012,2019,2026]); print(X.groupby('era',observed=True).promo.mean().mul(100).round(2).to_dict())
