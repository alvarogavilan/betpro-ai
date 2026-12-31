"""Junta: tabla G de futbol_memoria/datos.py (football-data + Transfermarkt), descanso y hándicap medio anterior a 2019,
modelo deportivo sin cuotas y onces por partido. Uso: python3 -I base.py <dir trabajo con G.pkl> <dir tm> <partidos.pkl>"""
import sys,numpy as np,pandas as pd
W,TM,PP=sys.argv[1:4]
G=pd.read_pickle(W+'/G.pkl'); G=G.drop_duplicates(['div','fecha','h','a']).sort_values(['fecha','div','h']).reset_index(drop=True)
P=pd.read_pickle(PP)[['div','fecha','local','visit','HTHG','HTAG','BbAHh','BbAvAHH','BbAvAHA','HY','AY','HR','AR']]
P=P.rename(columns={'local':'h','visit':'a'}); P['fecha']=pd.to_datetime(P.fecha); P=P.drop_duplicates(['div','fecha','h','a'])
G=G.merge(P,on=['div','fecha','h','a'],how='left')
# modelo deportivo: ataque y defensa con olvido, aditivo, sin cuotas
at={};de={};bh={};ba={};n={}; LH=np.full(len(G),np.nan);LA=LH.copy();NN=np.zeros(len(G),int)
for i,(dv,h,a,x,y) in enumerate(zip(G['div'],G.h,G.a,G.gh,G.ga)):
    p=dv if dv.startswith('X_') else dv[:-1] if dv[-1].isdigit() else dv
    H,A=(p,h),(p,a); mh=bh.get(dv,1.5); ma=ba.get(dv,1.15)
    l=max(.15,mh+at.get(H,0)-de.get(A,0)); m=max(.15,ma+at.get(A,0)-de.get(H,0)); LH[i],LA[i]=l,m; NN[i]=min(n.get(H,0),n.get(A,0))
    e=min(x,6)-l; f=min(y,6)-m; k=.045
    at[H]=at.get(H,0)+k*e; de[A]=de.get(A,0)-k*e; at[A]=at.get(A,0)+k*f; de[H]=de.get(H,0)-k*f; bh[dv]=mh+.004*e; ba[dv]=ma+.004*f; n[H]=n.get(H,0)+1; n[A]=n.get(A,0)+1
G['mH'],G['mA'],G['nn']=LH,LA,NN
ok=G.nn>=20; mg=(G.gh-G.ga).clip(-5,5); b=np.polyfit((G.mH-G.mA)[ok],mg[ok],1); t=(G.gh+G.ga); c=np.polyfit((G.mH+G.mA)[ok],t[ok],1)
print('margen real = %.2f x modelo %+.2f · goles = %.2f x modelo %+.2f'%(*b,*c),'corr',np.corrcoef((G.mH-G.mA)[ok],mg[ok])[0,1].round(3),np.corrcoef((G.mH+G.mA)[ok],t[ok])[0,1].round(3))
G['rM']=(mg-np.polyval(b,G.mH-G.mA)).where(ok); G['rG']=(t-np.polyval(c,G.mH+G.mA)).where(ok)
# empate esperado por el modelo: logística sencilla en |margen| y goles
from numpy.linalg import lstsq
X=np.c_[np.ones(len(G)),(G.mH-G.mA).abs(),(G.mH-G.mA)**2,G.mH+G.mA]; w=lstsq(X[ok],(G.gh==G.ga)[ok].astype(float),rcond=None)[0]; G['rE']=((G.gh==G.ga)-X@w).where(ok)
G.to_pickle(W+'/B.pkl'); print(G.shape,G.tm.notna().sum())
# onces
g=pd.read_csv(TM+'/games.csv.gz',low_memory=False,parse_dates=['date']); g.to_pickle(W+'/games.pkl')
l=pd.read_csv(TM+'/game_lineups.csv.gz',usecols=['game_id','club_id','player_id','type','position','team_captain'],low_memory=False)
l['tit']=(l.type=='starting_lineup'); l['gk']=l.position.eq('Goalkeeper'); l=l.drop(columns=['type','position']).drop_duplicates(['game_id','club_id','player_id']); l.to_pickle(W+'/onces.pkl'); print(l.shape)
e=pd.read_csv(TM+'/game_events.csv.gz',usecols=['game_id','date','minute','type','club_id','player_id','description','player_in_id'],low_memory=False,parse_dates=['date']); e['type']=e.type.astype('category'); e.to_pickle(W+'/ev.pkl'); print(e.shape)
