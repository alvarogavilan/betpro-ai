"""Uso: pasadores.py <dir nfl-viento-plus> <dir con stats_team_week AAAA.csv>"""
import os
s=open(os.path.dirname(os.path.abspath(__file__))+'/mas_partidos.py').read().replace("os.path.dirname(os.path.abspath(__file__))+'/../","AQ+'/../"); AQ=os.path.dirname(os.path.abspath(__file__)); exec(s[:s.index('def fila(')])
W=pd.concat([pd.read_csv(f'{sys.argv[2]}/{y}.csv',low_memory=False) for y in range(2008,2027)]); W['p']=(W.attempts+W.sacks_suffered)/(W.attempts+W.sacks_suffered+W.carries); W=W[W.p.notna()].sort_values(['season','week'])
sem=W.groupby(['season','week']).p.agg(['sum','count']); ac=sem.groupby('season').cumsum()-sem; prev=sem.groupby('season').sum()   # media de la liga con las semanas ya jugadas; semana 1: la temporada anterior
def liga(y,w): return ac.loc[(y,w),'sum']/ac.loc[(y,w),'count'] if (y,w) in ac.index and ac.loc[(y,w),'count']>=20 else (prev.loc[y-1,'sum']/prev.loc[y-1,'count'] if y-1 in prev.index else np.nan)
H={t:d for t,d in W.groupby('team')}; X={'OAK':'LV','SD':'LAC','STL':'LA'}
N=N.drop_duplicates('game_id').set_index('game_id'); SW=N.week
def eq(t,y,w):
    d=H.get(t if t in H else X.get(t,t)); 
    if d is None: return np.nan
    d=d[(d.season<y)|((d.season==y)&(d.week<w))].tail(16); return d.p.mean() if len(d)>=4 else np.nan
R=G[G.bruto>=10].copy(); R['r']=[(eq(N.away_team[g],y,SW[g])+eq(N.home_team[g],y,SW[g]))/2-liga(y,SW[g]) for g,y in zip(R.game_id,R.season)]; print('con viento ≥10:',len(R),'sin dato:',R.r.isna().sum()); R=R[R.r.notna()]
def linea(d,k,q):
    v=pd.Series(x(d,k,q),d.index); return f"n {len(d):3d} acierta {(v>0).sum()/(v!=0).sum():.1%} {100*v.mean():+.1f}% z {z(v):+.2f} ["+' '.join(f"{f} {100*v[d.fase==f].mean():+.1f} (z {z(v[d.fase==f]):+.2f}, {(d.fase==f).sum()})" for f in 'ELC')+']',v
for k,q in((5,1.48),(3,1.6),(0,1.87)):
    a,va=linea(R[R.r>=0],k,q); b,vb=linea(R[R.r<0],k,q); se=(va.var()/len(va)+vb.var()/len(vb))**.5
    print(f'+{k} a {q}\n  pasadores {a}\n  resto     {b}\n  diferencia {100*(va.mean()-vb.mean()):+.1f} puntos z {(va.mean()-vb.mean())/se:+.2f}')
    if k==5:
        fa=[(va[R.fase[va.index]==f].mean(),vb[R.fase[vb.index]==f].mean()) for f in 'ELC']; C=va[R.fase[va.index]=='C']; print('  →','APRUEBA' if all(i>0 and i>j for i,j in fa) and z(C)>1.65 and (va.mean()-vb.mean())/se>1.65 else 'NO APRUEBA'); t=va.groupby(R.season[va.index]).agg(['count','mean']); print('  por temporada:',' '.join(f'{y}:{int(n)}/{100*m:+.0f}%' for y,(n,m) in t.iterrows()))
