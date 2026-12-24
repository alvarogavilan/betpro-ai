"""Pago anticipado en NFL (17 puntos) y NBA (20 puntos) con cuotas REALES de Bet365 (archivo de ESPN, 2019-2024). Escrito antes de mirar resultados (24/12/2026).
 Justa p = mediana de las casas (menos Bet365) sin margen por potencia, ≥ 3 casas. pm = P(llega a la ventaja y no gana): logística en x=logit(p), x², ajustada con otros años (NFL: 2006-2018 jugada a jugada; NBA: tabla por banda ya medida 2007-23).
 Regla congelada, la del fútbol: EV = O·(p+pm) − 1 ≥ 1 %, cuota ≤ 12, y |diferencia de cuota Bet365/justa| < 15 % (dato roto fuera). Se da también EV con la línea de cierre de nflverse (NFL), que no elige.
 Uso: python3 -W ignore nfl_nba_bet365.py <espn_odds.jsonl.gz> <games.csv> <dir pbp> <dir nbaest>"""
import sys,gzip,json,glob,re,numpy as np,pandas as pd
from concurrent.futures import ThreadPoolExecutor
def fr(v):
    try: a,b=str(v).split('/'); return 1+float(a)/float(b)
    except Exception: return np.nan
def am(v):
    try: v=float(str(v).replace('+','')); return 1+v/100 if v>=100 else 1+100/-v if v<=-100 else np.nan
    except Exception: return np.nan
def pot2(h,a):
    if not(h>1 and a>1): return np.nan
    lo,hi=.5,2.
    for _ in range(45): k=(lo+hi)/2; lo,hi=(k,hi) if h**-k+a**-k>1 else (lo,k)
    return h**-k
MAL=re.compile('live|accuscore|numberfire|teamrankings|consensus|Betradar',re.I)
def casas(os_):
    b=None; q=[]; vistos=set()
    for o in os_:
        n=o['provider']['name']
        if MAL.search(n): continue
        if re.sub(r'\W','',n).lower()=='bet365':
            t=(o.get('bettingOdds') or {}).get('teamOdds') or {}; g=lambda k:fr((t.get(k) or {}).get('value')); h,a=g('preMatchMoneyLineHome'),g('preMatchMoneyLineAway')
            if h>1 and a>1 and 1<1/h+1/a<1.15: b=(h,a)
            continue
        f=lambda s:am(((o.get(s) or {}).get('moneyLine'))); h,a=f('homeTeamOdds'),f('awayTeamOdds'); fam=n.split()[0]
        if h>1 and a>1 and 1<1/h+1/a<1.12 and fam not in vistos: vistos.add(fam); q.append(pot2(h,a))
    return b,(np.median(q) if len(q)>=3 else np.nan),len(q)
def tabla(X,nm,extra=None):
    X=X[(X.O<=12)&(np.abs(X.O*X.p-1)<.15)].copy(); X['ev']=X.O*(X.p+X.pm)-1; X['pn']=X.cobra*X.O-1; print(f"\n{nm}: {len(X)//2} partidos con Bet365 · margen medio {100*(1/X.O).groupby(X.g).sum().mean()-100:.1f} % · la oferta vale {100*(X.pm*X.O).mean():.1f} puntos (real {100*((X.cobra-X.gana)*X.O).mean():.1f}) · todas: EV {100*X.ev.mean():+.1f}% real {100*X.pn.mean():+.1f}%")
    for u in(.01,.02,.03):
        d=X[X.ev>=u]
        if len(d)<20: print(f'  EV≥{u:.0%}: n {len(d)}'); continue
        print(f"  EV≥{u:.0%}: n {len(d)} ({len(d)/X.s.nunique():.0f} por temporada) cuota {d.O.mean():.2f} · EV {100*d.ev.mean():+.1f}% · "+(f"con el cierre independiente {100*(d.O*(d.pc+d.pm)-1).mean():+.1f}% (z {(d.O*(d.pc+d.pm)-1).mean()/(d.O*(d.pc+d.pm)-1).std()*len(d)**.5:+.1f}) · " if 'pc' in d else '')+f"real {100*d.pn.mean():+.1f}% (z {d.pn.mean()/d.pn.std()*len(d)**.5:+.2f}) · por temporada a 100 €: EV {100*d.ev.sum()/X.s.nunique():+.0f} €")
if __name__=='__main__':
    lee=lambda f:(lambda d:(d.total_home_score-d.total_away_score).groupby(d.game_id).agg(['max','min']))(pd.read_parquet(f,columns=['game_id','total_home_score','total_away_score']))
    with ThreadPoolExecutor(4) as e: M=pd.concat(e.map(lee,sorted(glob.glob(sys.argv[3]+'/p*.parquet'))))
    G=pd.read_csv(sys.argv[2],low_memory=False); G=G[G.home_score.notna()&G.home_moneyline.notna()].merge(M,left_on='game_id',right_index=True); G['pc']=[pot2(am(h),am(a)) for h,a in zip(G.home_moneyline,G.away_moneyline)]
    r=(G.home_score-G.away_score).values
    L=pd.concat([pd.DataFrame(dict(g=G.game_id.values,s=G.season.values,lado=l,pc=p,gana=(r*sg>0).astype(int),cobra=((r*sg>0)|(v>=17)).astype(int))) for l,sg,p,v in(('h',1,G.pc.values,G['max'].values),('a',-1,1-G.pc.values,-G['min'].values))]).dropna()
    from sklearn.linear_model import LogisticRegression
    fx=lambda p:np.c_[np.log(p/(1-p)),np.log(p/(1-p))**2]; t=L[L.s<=2018]; m=LogisticRegression(C=1e6).fit(fx(t.pc.values),t.cobra-t.gana)
    B={}
    for l in gzip.open(sys.argv[1],'rt'):
        d=json.loads(l); b,p,n=casas(d['odds'])
        if b and p==p: B[d['game_id']]=(b[0],b[1],p)
    X=L[L.g.isin(B)].copy(); X['O']=[B[g][0 if l=='h' else 1] for g,l in zip(X.g,X.lado)]; X['p']=[B[g][2] if l=='h' else 1-B[g][2] for g,l in zip(X.g,X.lado)]; X['pm']=m.predict_proba(fx(X.p.values))[:,1]; tabla(X,'NFL')
    F=[]; k1=None
    for f in sorted(glob.glob(sys.argv[4]+'/nbaest__espn_nba_20*.gz')):
        for l in gzip.open(f,'rt'):
            d=json.loads(l); k1=k1 or list(d); b,p,n=casas(d.get('core') or [])
            if b and p==p: F.append((f[-13:-9],b[0],b[1],p,d))
    print('\nNBA: claves',k1,'· partidos con Bet365 y ≥3 casas',len(F)); print(pd.Series([x[0] for x in F]).value_counts().sort_index().to_dict()); print({k:(str(v)[:200]) for k,v in F[0][4].items() if k!='core'} if F else '')
