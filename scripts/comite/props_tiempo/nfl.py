"""Examen NFL 10-12 (ENTRENO y ELEGIR con cuota real de ESPN BET). Uso: nfl.py <dir ag_datos>"""
import sys,pickle,numpy as np,pandas as pd
D=sys.argv[1]; O=D+'/ola3_props_tiempo/'; rng=np.random.default_rng(7)
g=pd.read_pickle(O+'nfl_v.pkl'); g['e']=g.espn.astype(str).str.replace('.0','',regex=False); g['w']=np.minimum(g.w1,g.w2)
F={'10 pase':['Total Passing Yards','Total Passing Touchdowns','Total Receiving Yards','Total Receptions'],'11 pateador':['Total Field Goals Made','Total Kicking Points'],'12 parciales':['Team Total Points','1st Half Total','Team 1st Half Total Points','1st Quarter Total','2nd Quarter Total','3rd Quarter Total']}
T={t:v for v,l in F.items() for t in l}
p=pd.read_pickle(O+'pares_nfl.pkl'); p=p[p.tipo.isin(T)&p.e.isin(g.e)&p.lo.notna()].copy(); p=p[(1/p.oo+1/p.ou-1).between(.01,.20)]; p['v']=p.tipo.map(T); p['q']=p.quien.fillna('').astype(str).str.replace('.0','',regex=False); p['bal']=(1/p.oo-1/p.ou).abs(); p=p.sort_values('bal').drop_duplicates(['tipo','e','q'])
R=pickle.load(open(D+'/ola2_inventor_deportes/eeuu/res_nfl.pkl','rb')); p['y']=[R.get((a,b,c),np.nan) for a,b,c in zip(p.e,p.q,p.tipo)]; print('con cuota',len(p),'con resultado',p.y.notna().sum()); p=p[p.y.notna()].merge(g[['e','season','gameday','w','w1','w2']],on='e')
p['fase']=np.where(p.season==2024,'ENTRENO',np.where((p.season==2025)&(p.gameday<'2025-12-01'),'ELEGIR','-')); p=p[p.fase!='-']
def G(d,s): z=(d.y-d.lo)*s; return np.where(z>0,(d.oo if s>0 else d.ou)-1,np.where(z<0,-1.,0.))
def tx(u,k,dia):
    u,x=u[k],dia[k]
    if len(u)<8: return f'n {len(u)}'
    m=u.mean(); a=pd.Series(u-m).groupby(np.asarray(x)).sum(); return f'n {len(u):4d} ({len(a):3d} días) ac {100*(u>0).mean():4.1f}% ROI {100*m:+6.1f}% z {m*len(u)/np.sqrt((a**2).sum()):+5.2f}'
for v,d in p.groupby('v'):
    print(f'\n## {v}')
    for fa in('ENTRENO','ELEGIR'):
        z=d[d.fase==fa].reset_index(drop=True); s=(z.w>=10).values; u,m=G(z,-1),G(z,1); dd=z.gameday.values
        print(f'  {fa:8s} viento → Menos',tx(u,s,dd),f'({z.e[s].nunique()} partidos) | contrario Más',tx(m,s,dd)); print('     sin viento: Menos',tx(u,~s,dd),'| Más',tx(m,~s,dd))
        r=(z.y/z.lo).clip(0,5); print(f'     resultado/línea con viento {r[s].mean():.2f}, sin viento {r[~s].mean():.2f}')
        for t,k in z.groupby('tipo').groups.items(): i=np.zeros(len(z),bool); i[k]=True; print(f'       {t:28s}',tx(u,s&i,dd))
        E=z.drop_duplicates('e')[['e','gameday','w']].reset_index(drop=True); ip=z.e.map({a:i for i,a in enumerate(E.e)}).values; P=[]; orden=np.argsort(E.gameday.values,kind='stable'); fg=E.gameday.values[orden]
        for _ in range(500): o=np.lexsort((rng.random(len(E)),fg)); per=np.empty(len(E),int); per[orden]=orden[o]; P.append(u[E.w.values[per][ip]>=10].mean())
        print(f'     placebo (viento de otro estadio el mismo día): media {100*np.mean(P):+.1f}%, iguala o supera al real el {100*np.mean(np.array(P)>=u[s].mean()):.1f}%')
