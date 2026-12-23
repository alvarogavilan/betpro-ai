"""¿Salta la oferta en las 15 ligas de fuera tanto como dice el modelo (entrenado solo con Europa)? Escrito antes de ver los goles (23/12/2026).
 Goles de ESPN desde jul-2012. A) todos los partidos, cuota media del cierre: previsto y real por época y por liga. B) las ELEGIDAS por la regla (cuota de Bet365, desde ago-2025): ganancia real completa.
 C) regla con la cuota MÁXIMA no: solo Bet365. La ampliación se mantiene si en A real/previsto ≥ 0,85 y su cota baja (1,65 errores) ≥ 0,75. Las ligas no se quitan una a una.
 Uso: python3 ligas_mundo_oferta.py <pp.pkl> <carpeta XXX.csv> <carpeta espn>"""
import sys,os,json,gzip
AQ=os.path.dirname(os.path.abspath(__file__)); s=open(AQ+'/ligas_mundo.py').read().replace('os.path.dirname(os.path.abspath(__file__))','AQ',1); exec(s[:s.index("print(f'{len(R)//2} partidos con")])
L=dict(ARG='arg.1',AUT='aut.1',BRA='bra.1',CHN='chn.1',DNK='den.1',FIN='fin.1',IRL='irl.1',JPN='jpn.1',MEX='mex.1',NOR='nor.1',POL='pol.1',ROU='rou.1',SWE='swe.1',SWZ='sui.1',USA='usa.1'); E=[]
for c,e in L.items():
    p=f'{sys.argv[3]}/pago_anticipado__espn_{e}.jsonl.gz'
    if not os.path.exists(p): continue
    for l in gzip.open(p,'rt'): o=json.loads(l); E.append(dict(Div=c,id=o['id'],f=o['f'],l=o['l'],v=o['v'],gl=o['gl'],gv=o['gv'],seq=''.join(g[1] for g in o['g'])))
E=pd.DataFrame(E).drop_duplicates(['Div','id'],keep='last'); E['fecha']=pd.to_datetime(E.f,utc=True).dt.tz_localize(None).dt.normalize(); E['completo']=(E.seq.str.len()==E.gl+E.gv)&(E.seq.str.count('l')==E.gl)
T=[]
for c in L:
    d=pd.read_csv(f'{sys.argv[2]}/{c}.csv',encoding='utf-8-sig',encoding_errors='replace'); d['Div']=c; T.append(d[[x for x in d if not x.startswith('Unnamed')]])
T=pd.concat(T,ignore_index=True); T['Date']=pd.to_datetime(T.Date,dayfirst=True); T=T[(T.Date>='2012-07-01')&T.HG.notna()&T.AG.notna()].rename(columns=dict(Home='HomeTeam',Away='AwayTeam',HG='FTHG',AG='FTAG')).reset_index(drop=True); T['idx']=np.arange(len(T))
M,_=f.cruzar(T,E); M=M[M.marcador_ok&M.completo].reset_index(drop=True); u=[f.dos_arriba(x) for x in M.seq]; M['uH']=[a for a,_ in u]; M['uA']=[b for _,b in u]; print(f'partidos {len(T)} · casados con todos los goles {len(M)} ({100*len(M)/len(T):.0f}%)')
V=[]
for l,o,r in(('H','A','H'),('A','H','A')):
    g=M[['AvgC'+l,'AvgCD','AvgC'+o]].apply(pd.to_numeric,errors='coerce').values.T; ok=np.isfinite(g).all(0)&(g.min(0)>1.01); q=1/g[:,ok]; q=q/q.sum(0); pm=m.predict_proba((rasgos(rap(q[0],q[2]),q[0],np.full(ok.sum(),l=='H'))-mu)/sd)[:,1]
    V.append(pd.DataFrame(dict(Div=M.Div[ok],fecha=M.Date[ok],idx=M.idx[ok],pm=pm,y=(M['u'+l][ok]&(M.Res[ok]!=r)).astype(int))))
V=pd.concat(V); ra=V.y.mean()/V.pm.mean(); se=np.sqrt(V.y.mean()/len(V))/V.pm.mean(); print(f'A) todos: previsto {100*V.pm.mean():.2f}% real {100*V.y.mean():.2f}% · real/previsto {ra:.2f} (cota baja {ra-1.65*se:.2f}) → {"SE MANTIENE" if ra>=.85 and ra-1.65*se>=.75 else "NO se mantiene"}')
print(V.groupby(pd.cut(V.fecha.dt.year,[2011,2016,2020,2024,2026])).agg(n=('y','size'),previsto=('pm','mean'),real=('y','mean')).mul([1,100,100]).round(2).T.to_string()); print(V.groupby('Div').agg(n=('y','size'),previsto=('pm','mean'),real=('y','mean')).mul([1,100,100]).round(2).T.to_string())
R['ev']=R.O*(R.p+R.pm)-1; Z=R[(R.ev>=.01)&(R.O<=12)].copy(); k=M.set_index(['Div','Date','HomeTeam','AwayTeam'])[['uH','uA']]; k=k[~k.index.duplicated()]; j=k.reindex(pd.MultiIndex.from_arrays([Z.pais,Z.fecha,Z.Home,Z.Away])); Z['u']=np.where(Z.lado=='H',j.uH.values,j.uA.values); W=Z[Z.u.notna()].copy(); W['u']=W.u.astype(bool); W['pn']=np.where(W.gana|W.u,W.O-1,-1); n=len(W)
print(f'B) elegidas con goles {n} de {len(Z)} · la oferta salta sin ganar {100*(W.u&~W.gana).mean():.2f}% (previsto {100*W.pm.mean():.2f}%) · esperado {100*W.ev.mean():+.2f}% · real {100*W.pn.mean():+.2f}% (z {W.pn.mean()/W.pn.std()*n**.5:+.2f}; frente a lo esperado {(W.pn-W.ev).mean()/W.pn.std()*n**.5:+.2f})')
W.to_pickle(sys.argv[3]+'/elegidas.pkl')
