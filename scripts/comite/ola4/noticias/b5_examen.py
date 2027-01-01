import sys; sys.argv=['x','ncaab']; exec(open('/home/user/ag_datos/ola4/noticias/b_basket.py').read().split("if __name__")[0])
mn={(g,e):(sum(v[0] for v in j.values()),sum(v[1] for v in j.values())) for g,s,t,e,j in P}
bien=np.array([all((g,e) in mn and mn[g,e][0]>=195 and mn[g,e][1]==p for e,p in((h,ph),(a,pa))) for g,h,a,ph,pa in zip(D.id,D.h,D.a,D.ph,D.pa)])
a,b=Z['B5']; 
def regla(k,r=1,ex=None,pt=0,col='sp'):
    sH=(a>=k)&(b<=r)&bien; sA=(b>=k)&(a<=r)&bien
    m=D.ph-D.pa+D[col]; uA=liq((-m-pt).values,q(D.qa).values); uH=liq((m-pt).values,q(D.qh).values); M=sH|sA
    x=pd.DataFrame(dict(i=D.index,u=np.where(sH,uA,uH),mar=np.where(sH,-m,m),dia=D.dia,tem=D.tem,fase=D.fase,eq=np.where(sH,D.h,D.a),casa=D.casa))[M]; return x[x.u.notna()]
X=regla(3); X.to_pickle(W+'B5.pkl')
def l(n,x): print(f'{n:34s}',' | '.join('%5d %+6.1f%% z%+5.2f'%(c[0],100*c[1],c[2]) if c[0] else '    0' for c in(res(x[x.fase==f]) for f in(1,2,3))))
print('EXAMEN. columnas: ENTRENO | ELEGIR | CIEGO'); l('B5 ≥3 bajas contra',X); print('margen medio a favor de la apuesta',X.groupby('fase').mar.mean().round(2).to_dict()); print(X.groupby('tem').u.agg(['size','mean']).round(3).T.to_string()); print(X[X.fase==3].groupby('casa').u.agg(['size','mean']).round(3))
l('info: ≥2 (rival ≤0)',regla(2,0)); l('info: ≥2 (rival ≤1)',regla(2,1)); l('info: ≥4',regla(4)); l('info: un punto peor',regla(3,pt=1)); l('info: línea de apertura',regla(3,col='spo'))
