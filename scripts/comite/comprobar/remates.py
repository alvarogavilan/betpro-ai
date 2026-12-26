"""¿Cuánto dicen los remates que se ven en la captura? StatsBomb (datos abiertos): goles que faltan en la parte o el partido
frente a lo previsto por equipos y marcador, según remates, remates a puerta y córners hasta ese minuto. Mitad de ligas-temporada ajusta, mitad comprueba."""
import pandas as pd,numpy as np
from scipy.optimize import minimize
D='biblioteca_datos/futbol/'; s=pd.read_parquet(D+'statsbomb_partidos.parquet'); e=pd.read_parquet(D+'statsbomb_eventos_minuto.parquet',columns=['match_id','period','minute','type'])
s['g']=s.home_score+s.away_score; s['grupo']=s.competition+'|'+s.season.astype(str)+'|'+s.gender; s=s[s.groupby('grupo').g.transform('size')>=20].reset_index(drop=True)
s['gm']=(s.groupby('grupo').g.transform('sum')-s.g)/(s.groupby('grupo').g.transform('size')-1)
def fuerza(r):                      # goles por partido de cada equipo en los demás partidos, encogidos a la liga
    t=pd.concat([s[['grupo','home','g','gm']].set_axis(['l','t','g','m'],axis=1),s[['grupo','away','g','gm']].set_axis(['l','t','g','m'],axis=1)]).groupby(['l','t']).g.agg(['sum','size']); return t
t=fuerza(0); 
def tq(c): z=t.reindex(pd.MultiIndex.from_arrays([s.grupo,s[c]])); return ((z['sum'].values-s.g+10*s.gm)/(z['size'].values-1+10))
s['lam']=tq('home')*tq('away')/s.gm
e=e[e.period<=2]; e=e.merge(s[['match_id']],on='match_id'); ix={m:i for i,m in enumerate(s.match_id)}; e['i']=e.match_id.map(ix); n=len(s)
def cuenta(tipos,per,hasta): 
    q=e[e.type.isin(tipos)&((e.period<per)|((e.period==per)&(e.minute<hasta)))]; return np.bincount(q.i,minlength=n)
GOL=['goal','goal_og']; h1=cuenta(GOL,1,999); tot=cuenta(GOL,2,999); ajuste=(s.grupo.map({g:k%2 for k,g in enumerate(sorted(s.grupo.unique()))})==0).values
print('partidos',n,'¿sot dentro de shot?',e.type.value_counts().to_dict())
for per,mins in ((1,(15,20,25,30)),(2,(55,60,70,75))):
    for m in mins:
        g=cuenta(GOL,per,m); r=(h1 if per==1 else tot)-g; T=cuenta(['shot'],per,m); U=cuenta(['sot'],per,m); C=cuenta(['corner'],per,m); lb=np.log(s.lam.values)
        def f(b,sel,var): l=np.exp(b[0]+b[1]*lb[sel]+sum(bb*(v[sel]-v.mean())/v.std() for bb,v in zip(b[2:],var))); return (l-r[sel]*np.log(l)).mean()
        out=[]
        for nom,var in (('nada',[g]),('remates',[g,T]),('a puerta',[g,U]),('córners',[g,C]),('todo',[g,T,U,C])):
            b=minimize(f,np.r_[np.log(r.mean()),.5,np.zeros(len(var))],args=(ajuste,var)).x; out.append((nom,2*n/2*(-f(b,~ajuste,var)),b[2:]))
        print(f'min {m}: mejora fuera de muestra (unidades de -2logL) '+', '.join(f'{k} {v-out[0][1]:+.1f}' for k,v,_ in out[1:]),'| efecto por desviación típica (goles, remates, puerta, córners):',np.round(out[-1][2],3),f'media remates {T.mean():.1f}±{T.std():.1f}, puerta {U.mean():.1f}±{U.std():.1f}')
