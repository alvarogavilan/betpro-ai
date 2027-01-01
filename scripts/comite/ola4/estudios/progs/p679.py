import sys,re; sys.path.insert(0,'/home/user/ag_datos/ola4/estudios/progs')
from comun import *
B=pd.read_pickle(D+'mapa/base.pkl'); M=pd.read_pickle(D+'verano/mlb_ap.pkl'); M=M[(M.tipo=='R')]
# --- MLB unida: SBR 2011-16 + base 2017-26
ven=M.groupby('loc_n')[['v_lat','v_lon','v_techo']].agg(lambda s:s.mode().iloc[0] if s.notna().any() else np.nan); print(ven.v_techo.value_counts().to_dict())
a=M[M.temp<=2016]; a=pd.DataFrame({'t':a.t,'hn':a.loc_n,'tot':a.runs,'to':a.sbr_linea,'qo':a.sbr_c_mas,'qu':a.sbr_c_menos,'lat':a.v_lat,'lon':a.v_lon,'mh':np.nan,'ma':np.nan,'te':a.v_techo})
c=B[(B.liga=='mlb')&(B.tipo==2)&~B.neu.astype(bool)]; 
cl={str(k).split()[-1]:k for k in ven.index}; key=lambda s:cl.get(str(s).split()[-1]); k=c.hn.map(key); print('sin campo',c.hn[k.isna()].unique())
V=ven.reindex(k).set_index(c.index); c=pd.DataFrame({'t':c.t,'hn':k,'tot':c.ph+c.pa,'to':c.to,'qo':c.qo,'qu':c.qu,'lat':V.v_lat,'lon':V.v_lon,'mh':c.mh,'ma':c.ma,'te':V.v_techo,'ciu':c.ciu}); c=c[~c.ciu.isin(['Tampa','Sacramento','Buffalo','Dunedin'])]
X=pd.concat([a,c]).dropna(subset=['to','lat']); X['y']=X.t.dt.year; X['d']=(X.t-pd.Timedelta(hours=8)).dt.date; X['oc']=ocaso(X.t,X.lat,X.lon); X['ep']=epoca(X.y,2016,2020)
ab=~X.te.astype(str).str.contains('Dome|Retract|dome|retract',regex=True); print(X.te.value_counts().to_dict())
U=pd.read_pickle(D+'ola3_uni_mercados/t.pkl'); U=U[U.lat.notna()&U.to.notna()&~U.neu.astype(bool)].copy(); U['oc']=ocaso(U.t,U.lat,U.lon); U['ep']=epoca(U.y,2024,2025); U['d']=U.dd
k=ab&X.oc.between(15,90); x=X[k]; prueba('6a MLB atardecer Menos',x.assign(r=liq(x.to-x.tot,x.qu)),0); v=x[x.ep<2]; w=X[ab&~X.oc.between(15,90)&(X.ep<2)]; print('  carreras − línea: atardecer',round((v.tot-v.to).mean(),3),'resto',round((w.tot-w.to).mean(),3))
k=U.oc.between(15,90); u=U[k]; prueba('6b uni atardecer Menos',u.assign(r=liq(u.to-u.pts,u.cu)),0); v=u[u.ep<2]; w=U[~k&(U.ep<2)]; print('  carreras − línea: atardecer',round((v.pts-v.to).mean(),3),'resto',round((w.pts-w.to).mean(),3))
# 9
def debil(to,mh,ma):
    p=(1/mh)/(1/mh+1/ma); p=np.maximum(p,1-p); r=(p/(1-p))**(1/1.83); return to/(1+r)
mm=pd.read_pickle(D+'verano/mlb_ap.pkl'); print([c for c in mm.columns if 'sbr' in c or c.startswith('ml') or 'mom' in c])
X['db']=debil(X.to,X.mh,X.ma); z=X[X.db.notna()]; print('MLB con cuota de ganador por año',z.groupby('y').size().to_dict())
# la cuota de ganador solo existe desde 2017: épocas de la 9a por el mismo criterio de tercios de calendario 2017-19 / 2020-22 / 2023-26
z=z.assign(ep=epoca(z.y,2019,2022)); c=z[z.ep==0].db.quantile(.1); print('corte',round(c,3)); x=z[z.db<=c]; prueba('9a MLB débil ≤ corte → Más',x.assign(r=liq(x.tot-x.to,x.qo)),0)
ho=U.mh_u.where(U.mh_u.notna(),U.mh_a); ao=U.ma_u.where(U.ma_u.notna(),U.ma_a); U['db']=debil(U.to,ho,ao); print('uni con ganador',U.db.notna().sum()); c=U[U.ep==0].db.quantile(.1); print('corte',round(c,3)); u=U[U.db<=c]; prueba('9b uni débil ≤ corte → Más',u.assign(r=liq(u.pts-u.to,u.co)),0)
# 7
FE={'uefa.champions':['2017-12-05','2017-12-06','2018-12-11','2018-12-12','2019-12-10','2019-12-11','2020-12-08','2020-12-09','2021-12-07','2021-12-08','2021-12-09','2022-11-01','2022-11-02','2023-12-12','2023-12-13','2025-01-29','2026-01-28'],
'uefa.europa':['2018-12-13','2019-12-12','2020-12-10','2021-12-09','2022-11-03','2023-12-14','2025-01-30','2026-01-29'],'uefa.europa.conf':['2021-12-09','2022-11-03','2023-12-14','2024-12-19','2025-12-18','2026-12-17'],
'conmebol.libertadores':['2022-05-24','2022-05-25','2022-05-26','2023-06-27','2023-06-28','2023-06-29','2024-05-28','2024-05-29','2024-05-30','2025-05-27','2025-05-28','2025-05-29','2026-05-26','2026-05-27','2026-05-28'],'conmebol.sudamericana':['2022-05-24','2022-05-25','2022-05-26','2023-06-27','2023-06-28','2023-06-29','2024-05-28','2024-05-29','2024-05-30','2025-05-27','2025-05-28','2025-05-29','2026-05-26','2026-05-27','2026-05-28']}
S=B[B.liga.isin(FE)&B.to.notna()].copy(); S['dl']=S.t.dt.tz_convert('America/Sao_Paulo').dt.date.astype(str); S=S[[d in FE[l] for d,l in zip(S.dl,S.liga)]]; S['d']=S.dl; S['ep']=epoca(S.t.dt.year,2021,2023); print(S.groupby(['liga']).size().to_dict()); g=S.ph+S.pa
prueba('7a última jornada de grupo Más',S.assign(r=liq(g-S.to,S.qo)),0); prueba('7b última jornada de grupo Menos',S.assign(r=liq(S.to-g,S.qu)),0)
