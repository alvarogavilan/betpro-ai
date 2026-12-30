"""¿Vale la previsión en directo (Open-Meteo, 1 día antes) para la regla? Escalera prudente. Uso: directo.py <dir trara> <dir beis>"""
import sys,json,numpy as np,pandas as pd
T,B=sys.argv[1:3]; U=pd.read_pickle(T+'/uni_x.pkl'); W=json.load(open(B+'/beisuni2__tiempo26.json')); h=U.t.dt.hour; aj=(U.Tf-U.nor).groupby(h).mean(); print('ajuste por hora UTC',aj.round(2).to_dict())
U['O']=[((W.get(i[1:]) or {}).get('dia1') or {}).get('temperature_2m_previous_day1',[np.nan])[0] for i in U.id]; U['O']=U.O.astype(float); G=U[U.O.notna()].copy(); print('2026 con las dos previsiones',len(G),'corr',round(G.O.corr(G.Tf),3),'Open-Meteo − GFS',round((G.O-G.Tf).mean(),2),'desv',round((G.O-G.Tf).std(),2))
G['xo']=G.O-G.nor-h[G.index].map(aj); f=lambda d,q=1.87:(lambda u:f'n {len(u)} ac {(u>0).sum()/max((u!=0).sum(),1)*100:.1f}% ROI {u.mean()*100:+.1f}%')(pd.Series(np.where(d.ap.isna(),np.nan,np.where(d.pts<d.ap,q-1,np.where(d.pts>d.ap,-1,0)))).dropna())
a,b=G.x<=-7.8,G.xo<=-7.8; print('2026: GFS',f(G[a]),'| Open-Meteo',f(G[b]),'| las dos',f(G[a&b]),'| solo una',f(G[a^b]))
F=U[U.ap.notna()&U.x.notna()]; S=F[F.x<=-7.8]; ba=lambda d:np.floor(d.ap-.5)+.5
for p in range(4): s,t=(S.pts<ba(S)+p).mean(),(F.pts<ba(F)+p).mean(); pr=t+(s-t)/3; print(f'+{p}: señal {s:.1%} · todos {t:.1%} · prudente (un tercio) {pr:.1%} → cuota mínima con 3 % {1.03/pr:.2f}')
print('línea entera',(S.ap%1==0).mean().round(2),'· partidos al año',S.groupby('y').size().to_dict(),'| horas UTC',S.t.dt.hour.value_counts().head(8).to_dict())
