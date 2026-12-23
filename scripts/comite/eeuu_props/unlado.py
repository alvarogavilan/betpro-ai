import sys; from com import *
l,c1,c2=sys.argv[1:4]; d,R=carga(l); d=d[d.ou.isna()&d.oo.notna()].copy()
M={'nhl':{'Anytime Goalscorer':('Total Goals',.5),'Goals Milestones':('Total Goals',0),'Points Milestones':('Total Points',0),'Assists Milestones':('Total Assists',0),'Shots on Goal Milestones':('Total Shots on Goal',0),'To Score 2+ Goals':('Total Goals',1.5),'Blocked Shots Milestones':('Total Blocked Shots',0)},
'nfl':{'Anytime Touchdown Scorer':('TDanota',.5),'Player to score 2 or more touchdowns':('TDanota',1.5)},
'mlb':{'Home Runs Milestones':('Total Home Runs Hit',0),'Hits Milestones':('Total Hits',0),'Total Bases Milestones':('Total Bases',0),'RBIs Milestones':('Total RBIs',0),'Runs Milestones':('Total Runs Scored',0),'Singles Milestones':('Total Singles Hit',0),'Doubles Milestones':('Total Doubles Hit',0),'Stolen Bases Milestones':('Total Stolen Bases',0),'Strikeouts (Batter) Milestones':('Kb',0),'Walks (Batter) Milestones':('Total Walks (Batter)',0),'Strikeouts Thrown Milestones':('Total Strikeouts',0)}}[l]
d['fase']=np.where(d.f<c1,'E',np.where(d.f<c2,'L','C')); n=0
raw=pd.read_csv(f'pares_{l}.csv.gz',dtype=str,usecols=['e','prov','tipo','quien','lo','oo']) if 0 else None
for tp,(b,L) in M.items():
    g=d[d.tipo==tp].copy()
    if not len(g): continue
    g['y']=[R.get((e,q,b)) for e,q in zip(g.e,g.quien)]; g=g[g.y.notna()]
    if l=='mlb': g=g[[R.get((e,q,'tit'),1) is not False for e,q in zip(g.e,g.quien)]]
    if L==0: g['k']=g.lo; g=g[g.k.notna()]; w=g.y>=g.k
    else: w=g.y>L
    g['r']=np.where(w,g.oo-1,-1.)
    for a,bb in((1,1.6),(1.6,2.5),(2.5,5),(5,10),(10,1000)):
        h=g[(g.oo>a)&(g.oo<=bb)]; x=[z(h.r[h.fase==f],h.e[h.fase==f]) for f in 'EL']; n+=1
        if x[0][0]+x[1][0]>=200: print(f'{tp:32s} {a}-{bb}: '+' '.join(f'{f} {q[0]} {q[1]*100:+.1f} z{q[2]:+.1f}' for f,q in zip('EL',x)))
print('variantes',n)
