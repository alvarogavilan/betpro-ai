import pandas as pd,numpy as np
D=pd.read_pickle('C.pkl'); g=pd.read_csv('/home/user/datos/nvp/games.csv',low_memory=False).drop_duplicates('game_id').set_index('game_id'); o=pd.read_csv('/home/user/datos/nvp/sbr_nfl.csv').drop_duplicates('game_id').set_index('game_id')
x=D[(D.dep=='nfl')&(D.casa=='Bet365 (otra hora)')&D.to.notna()&D.Cto.notna()].copy(); x['ci']=x.id.map(g.total_line); x['ap']=x.id.map(o.to_o); x['r']=x.h+x.a
print('NFL totales: Bet365 − mediana / − cierre / − apertura SBR, por año'); print(x.assign(dm=x.to-x.Cto,dc=x.to-x.ci,da=x.to-x.ap,cap=x.ci-x.ap,rc=x.r-x.to).groupby('y')[['dm','dc','da','cap','rc']].mean().round(2).join(x.groupby('y').size().rename('n')).to_string())
print('igual a la mediana',(x.to==x.Cto).mean().round(2),'más baja ≥1',(x.to<=x.Cto-1).mean().round(2),'más alta ≥1',(x.to>=x.Cto+1).mean().round(2)); print('meses', x.assign(m=x.dia.str[5:7],dm=x.to-x.Cto).groupby('m').dm.mean().round(2).to_dict())
sp=D[(D.dep=='nfl')&(D.casa=='Bet365 (otra hora)')&D.sp.notna()&D.Csp.notna()]; print('hándicap: igual',(sp.sp==sp.Csp).mean().round(2),'media |dif|',(sp.sp-sp.Csp).abs().mean().round(2))
print('\nBet365 contra Betfair casa (ESPN), por deporte: totales')
def nom(c): k=c.lower(); return 'B' if k=='bet365' else 'F' if 'betfair' in k else None
D['n']=D.casa.map(nom); E=D[D.n.notna()]
for d in('mlb','nhl','prim'):
    p=E[E.dep==d].pivot_table(index='id',columns='n',values=['to','qo','qu','mh','ma'],aggfunc='first'); q=p.dropna(subset=[('to','B'),('to','F')]); ig=q[q.to.B==q.to.F]
    ven=lambda a,b:f'Bet365 mejor {100*(a>b+.004).mean():.0f}% · igual {100*(np.abs(a-b)<=.004).mean():.0f}% · Betfair mejor {100*(b>a+.004).mean():.0f}% · cuota media {a.mean():.3f}/{b.mean():.3f}, cogiendo la mejor {np.maximum(a,b).mean():.3f}'
    print(d,'n',len(q),'línea igual',round((q.to.B==q.to.F).mean(),2),'Bet365 más baja',round((q.to.B<q.to.F).mean(),2),'más alta',round((q.to.B>q.to.F).mean(),2)); print('  Más:',ven(ig.qo.B,ig.qo.F)); print('  Menos:',ven(ig.qu.B,ig.qu.F))
    w=p.dropna(subset=[('mh','B'),('mh','F')])
    if len(w)>50: a=np.r_[w.mh.B,w.ma.B];b=np.r_[w.mh.F,w.ma.F]; f=np.minimum(a,b)<2; print('  Ganador n',len(w),'favorito:',ven(a[f],b[f]),'| no favorito:',ven(a[~f],b[~f]))
