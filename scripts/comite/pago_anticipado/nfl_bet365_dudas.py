"""Intento de tumbar nfl_nba_bet365.py: ¿la cuota guardada de Bet365 es de la misma hora que las demás? Si es vieja, «ventaja» = movimiento de línea ya conocido (trampa). Mismos argumentos (24/12/2026)."""
import sys,os; AQ=os.path.dirname(os.path.abspath(__file__)); sys.argv=sys.argv[:5]; s=open(AQ+'/nfl_nba_bet365.py').read(); s=s[:s.index("    F=[]; k1=None")]; exec(s.replace("tabla(X,'NFL')","pass"))
Z={}
for l in gzip.open(sys.argv[1],'rt'):
    d=json.loads(l); o=next((o for o in d['odds'] if re.sub(r'\W','',o['provider']['name']).lower()=='bet365'),None)
    if not o: continue
    t=(o.get('bettingOdds') or {}).get('teamOdds') or {}; v=lambda k:(t.get(k) or {}).get('value')
    try: sp=float(v('preMatchSpreadHandicapHome'))
    except Exception: sp=np.nan
    ot=[-float(x['spread'])*-1 for x in d['odds'] if x.get('spread') is not None and not MAL.search(x['provider']['name']) and 'ET' not in x['provider']['name']]
    Z[d['game_id']]=(sp,np.median(ot) if ot else np.nan,fr(v('liveMoneyLineHome')),fr(v('liveMoneyLineAway')),fr(v('preMatchMoneyLineHome')),fr(v('preMatchMoneyLineAway')))
z=pd.DataFrame(Z,index=['sp','otras','lh','la','ph','pa']).T; g=G.set_index('game_id'); z=z.join(g[['season','spread_line','result']]); z['cierre']=-z.spread_line
print('cuota de Bet365 «live» = «prematch»:',round(100*((z.lh==z.ph)&(z.la==z.pa)).mean()),'% · margen Bet365',round(100*(1/z.ph+1/z.pa-1).median(),1),'%')
print('hándicap de Bet365 frente al cierre: igual',round(100*(z.sp==z.cierre).mean()),'% · dif media abs',round((z.sp-z.cierre).abs().mean(),2)); print('hándicap de las otras casas frente al cierre: igual',round(100*(z.otras==z.cierre).mean()),'% · dif',round((z.otras-z.cierre).abs().mean(),2))
print(z.groupby('season').apply(lambda d:pd.Series(dict(n=len(d),b365=(d.sp-d.cierre).abs().mean(),otras=(d.otras-d.cierre).abs().mean()))).round(2).T.to_string())
X=X[(X.O<=12)&(np.abs(X.O*X.p-1)<.15)].copy(); X['pn']=X.cobra*X.O-1; X['pn0']=X.gana*X.O-1; X['ev']=X.O*(X.p+X.pm)-1; X['evc']=X.O*(X.pc+X.pm)-1; X['dif']=(z.sp-z.cierre).reindex(X.g).values
def ln(t,d): print(f"  {t:46} n {len(d):4} · EV {100*d.ev.mean():+.1f}% · cierre {100*d.evc.mean():+.1f}% · sin oferta: real {100*d.pn0.mean():+.1f}% · real {100*d.pn.mean():+.1f}% (z {d.pn.mean()/d.pn.std()*max(len(d),1)**.5:+.2f}) · {len(d)/X.s.nunique():.0f}/temporada")
E=X[X.ev>=.01]; print(); ln('EV≥1 % todas',E); ln('… misma línea que el cierre',E[E.dif==0]); ln('… línea distinta',E[E.dif.abs()>0]); ln('todas las apuestas, misma línea',X[X.dif==0]); [ln(f'temporada {y}',E[E.s==y]) for y in sorted(E.s.unique())]; [ln(f'cuota {a}-{b}, misma línea',E[(E.dif==0)&(E.O>a)&(E.O<=b)]) for a,b in((1,1.5),(1.5,2),(2,3),(3,12))]
print('\n¿Y la otra foto de Bet365 («live»)?'); Q={}
for l in gzip.open(sys.argv[1],'rt'):
    d=json.loads(l); o=next((o for o in d['odds'] if re.sub(r'\W','',o['provider']['name']).lower()=='bet365'),None)
    if not o: continue
    t=(o.get('bettingOdds') or {}).get('teamOdds') or {}; v=lambda k:(t.get(k) or {}).get('value')
    try: sp=float(v('liveSpreadHandicapHome'))
    except Exception: sp=np.nan
    Q[d['game_id']]=(sp,fr(v('liveMoneyLineHome')),fr(v('liveMoneyLineAway')),casas(d['odds'])[1])
q=pd.DataFrame(Q,index=['sp','h','a','p']).T.join(g[['season','spread_line','result']]); q['cierre']=-q.spread_line; w=q[q.h.notna()&q.a.notna()]; print('con moneyline «live»:',len(w),'· margen',round(100*(1/w.h+1/w.a-1).median(),1),'% · hándicap = cierre',round(100*(w.sp==w.cierre).mean()),'% · dif media abs',round((w.sp-w.cierre).abs().mean(),2),'· cuota del ganador <1,1:',round(100*(np.where(w.result>0,w.h,w.a)<1.1).mean()),'%')
w=w[w.p.notna()&((w.sp-w.cierre).abs()<=.5)]; Y=L[L.g.isin(w.index)].copy(); Y['O']=[w.h[k] if l=='h' else w.a[k] for k,l in zip(Y.g,Y.lado)]; Y['p']=[w.p[k] if l=='h' else 1-w.p[k] for k,l in zip(Y.g,Y.lado)]; Y['pm']=m.predict_proba(fx(Y.p.values))[:,1]; Y=Y[(Y.O<=12)&(np.abs(Y.O*Y.p-1)<.15)]; Y['pn']=Y.cobra*Y.O-1; Y['pn0']=Y.gana*Y.O-1; Y['ev']=Y.O*(Y.p+Y.pm)-1; Y['evc']=Y.O*(Y.pc+Y.pm)-1
ln('«live», línea a ≤ 0,5 del cierre: todas',Y); ln('EV≥1 %',Y[Y.ev>=.01]); ln('EV≥2 %',Y[Y.ev>=.02])
