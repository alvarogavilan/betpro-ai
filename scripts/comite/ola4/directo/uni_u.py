import sys; from base import *
AB='abrir' in sys.argv
S=pd.read_pickle('/home/user/ag_datos/cruces/c_sbr.pkl'); S['id']=S.id.astype(int); print('partidos',len(S),'control zs',S.zs.mean().round(2),S.zs.std().round(1),'z',S.z.mean().round(2))
J=[]
for y in range(2009,2022):
    j=pd.read_parquet(f'/home/user/ag_datos/basket_vivo/t2/jm{y}.parquet'); u=pd.read_parquet(f'uni_{y}.parquet'); j['game_id']=j.game_id.astype(int); j['athlete_id_1']=j.athlete_id_1.astype(float); u['athlete_id_1']=u.athlete_id_1.astype(float); J.append(j.merge(u,on=['game_id','athlete_id_1'],how='left').assign(y=y))
J=pd.concat(J); FE=S.set_index('id')
# fechas de todos los partidos (también sin línea) para la media previa
import glob
F={}
for y in range(2009,2022):
    pass
fe=pd.read_pickle('/home/user/ag_datos/ncaab_lineas.pkl'); fe=fe[['id','fecha','h','a']].dropna(); fe['id']=fe.id.astype(int); fe=fe.drop_duplicates('id').set_index('id'); print('ids con fecha',J.game_id.isin(fe.index).mean().round(3))
J=J[J.game_id.isin(fe.index)]; J['fecha']=pd.to_datetime(J.game_id.map(fe.fecha)); J['e']=np.where(J.lado==0,J.game_id.map(fe.h),J.game_id.map(fe.a)); J=J.sort_values(['fecha','game_id']); g=J.groupby(['y','e','athlete_id_1']); J['np']=g.cumcount(); J['mp']=(g.pts.cumsum()-J.pts)/J.np.clip(lower=1)
K=J[J.np>=5].sort_values('mp').drop_duplicates(['game_id','lado'],keep='last')
K['les']=(K.mp>=12)&(K.n1>=1)&(K.u<=8)&(K.f1<=1); K['fr']=K.s1-K.mp/2; print('lesión probable',K.les.sum(),'puntos tras el descanso si lesión',(K.pts-K.s1)[K.les].mean().round(2),'normal',(K.pts-K.s1)[(K.mp>=12)&~K.les].mean().round(2))
w=K.set_index(['game_id','lado'])[['les','fr']].unstack(); w.columns=[a+'ha'[b] for a,b in w.columns]; d=S.merge(w,left_on='id',right_index=True,how='left')
p=J.drop_duplicates('game_id').set_index('game_id').ini2; d['ini2']=d.id.map(p); d['hh']=d.h.astype(float); d['aa']=d.a.astype(float)
f=np.where(d.temp<=2014,1,np.where(d.temp<=2017,2,3)); dia=d.fecha; yr=d.temp.values; T=lambda m,z:np.where(m,paga(z),np.nan); E=f==1
h,a=d.lesh.eq(True)&d.lesa.ne(True),d.lesa.eq(True)&d.lesh.ne(True); s=np.where(h,-1,1); reg('U1 mejor jugador desaparecido → contra',T(h|a,d.zs*s),f,dia,abrir=AB,anyo=yr); reg('U1 mejor jugador desaparecido → Menos',T(h|a,-d.z),f,dia,abrir=AB,anyo=yr)
x=d.frh-d.fra
for q in(.1,.05): lo,hi=x[E].quantile(q),x[E].quantile(1-q); s=np.where(x>=hi,-1,np.where(x<=lo,1,0)); reg(f'U2 estrella fría → a favor {int(q*100)} %',T(s!=0,d.zs*s),f,dia,abrir=AB,anyo=yr)
s=np.where(d.ini2==d.hh,1,np.where(d.ini2==d.aa,-1,0)); print('posesión identificada',(s!=0).mean().round(3)); reg('U3 primera posesión de la 2.ª → a favor',T(s!=0,d.zs*s),f,dia,abrir=AB,anyo=yr); fin()
