"""Aguante de B1 (penúltima jornada, pase asegurado, apercibido). Todo es posterior al ciego: diagnóstico, no prueba. Uso: robustez_b1.py <J.pkl.e> <dir tm>"""
import sys,numpy as np,pandas as pd
J=pd.read_pickle(sys.argv[1]); ids=set(J[J.pen==1].game_id); d=pd.concat([c[(c.type=='Cards')&c.game_id.isin(ids)] for c in pd.read_csv(sys.argv[2]+'/game_events.csv.gz',usecols=['game_id','type','player_id','description','minute'],chunksize=400000)]).drop_duplicates(['game_id','player_id']); J=J.merge(d[['game_id','player_id','description']],on=['game_id','player_id'],how='left')
f=lambda a,m:f'n {len(a):3d} real {a[f"y{m}"].sum():2d} esp {a[f"e{m}"].sum():4.1f} ×{a[f"y{m}"].sum()/max(a[f"e{m}"].sum(),1e-9):.2f} z {(a[f"y{m}"].sum()-a[f"e{m}"].sum())/np.sqrt(max((a[f"e{m}"]*(1-a[f"e{m}"])).sum(),1e-9)):+.1f} acierto {a[f"y{m}"].mean()*100:.0f}%'
rng=np.random.default_rng(1); viejo=J.season<=2023
for m in(70,80):
    s=(J.pen==1)&(J[f'dentro{m}']==1)&J[f'en{m}']; b=J[s&J.ap]; print(f'\n== desde el {m}: partidos',b.game_id.nunique(),'clubes',b.club.nunique()); print('formato grupos',f(b[b.season<=2023],m),'| liguilla',f(b[b.season>2023],m)); print('por competición',{c:f(z,m) for c,z in b.groupby('competition_id')})
    q=(b[f'y{m}']-b[f'e{m}']).groupby(b.club).sum().nlargest(3).index; print('sin los 3 clubes que más suman',f(b[~b.club.isin(q)],m)); print('ya estaba dentro antes de empezar',f(b[b.dentro0==1],m),'| se mete con el marcador',f(b[b.dentro0==0],m)); print('marcador',{k:f(b[l],m) for k,l in(('gana',b[f'm{m}']>0),('empata',b[f'm{m}']==0),('pierde',b[f'm{m}']<0))})
    print('testigo: apercibido, penúltima, SIN pase asegurado',f(J[(J.pen==1)&(J[f'dentro{m}']==0)&J[f'en{m}']&J.ap&viejo],m)); c=b[b[f'y{m}']==1]; print('motivo de las tarjetas',c.description.str.replace(r'^\d+\. Yellow card\s*,?\s*','',regex=True).replace('','sin motivo').value_counts().to_dict(),'minutos',sorted(c.mam.astype(int)))
    Z=J[s&(J.libre|J.ap)]; g=[z for _,z in Z.groupby(['game_id','club']) if z.ap.any()]; real=b[f'y{m}'].sum()/b[f'e{m}'].sum(); r=[]
    M=[(z[f'y{m}'].values,z[f'e{m}'].values,int(z.ap.sum())) for z in g]
    for _ in range(2000):
        a=e=0
        for y,p,n in M: w=rng.choice(len(y),n,replace=False); a+=y[w].sum(); e+=p[w].sum()
        r.append(a/e)
    print('azar (otro compañero del mismo partido hace de apercibido): media',round(np.mean(r),2),'iguala al real',round(np.mean(np.array(r)>=real)*100,2),'%')
s=(J.pen==1)&(J.dentro0==1)&J.tit&J.ap&viejo; a=J[s]; print('\npartido entero, ya dentro antes de empezar, formato grupos (incluye 2022-23, posterior al ciego)',len(a),'tarjetas',a.y.sum(),'esperadas',round(a.e.sum(),1),'por mitad: antes del 45',int((a.mam<=45).sum()),'46-69',int(a.mam.between(46,69).sum()),'70-90',int(a.mam.between(70,90).sum()))
print('\n== liguilla 2024-26, 7.ª jornada, según los puntos que llevaría en el minuto m (elegido después de mirar)')
L=(J.pen==1)&(J.season>=2024)&J.competition_id.isin(['CL','EL'])
for m in(70,80):
    p=J.ptos+np.select([J[f'm{m}']>0,J[f'm{m}']==0],[3,1],0)
    for a,b in((0,10),(11,14),(15,21),(16,21),(18,21)): print(m,f'{a}-{b} puntos: apercibidos',f(J[L&p.between(a,b)&J[f'en{m}']&J.ap],m),'| los demás',f(J[L&p.between(a,b)&J[f'en{m}']&J.libre],m))
v=(J.pen==1)&J.dentro80.eq(1)&J.en80&J.ap; print('\napercibidos por equipo y partido (desde el 80)',J[v].groupby(['game_id','club']).size().value_counts().to_dict(),'· partidos con al menos una tarjeta de apercibido',J[v].groupby('game_id').y80.max().mean().round(3))
