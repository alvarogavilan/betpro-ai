# tabla del descanso (reutiliza cruce.py y vivo_kalshi.py tal cual) → des.pkl y desk.pkl (Kalshi por peldaños)
import sys,os
C='/home/user/betpro-ai/scripts/comite/basket_vivo'; sys.path.insert(0,C); G={'__file__':C+'/cruce.py','__name__':'x'}
exec(compile(open(C+'/cruce.py').read(),'c','exec'),G)
pd,np,B,D,q0,alto,f=[G[k] for k in('pd','np','B','D','q0','alto','f')]; print('q0',q0,'alto',alto,list(B.columns)[:60])
B=B.copy(); B['sel']=((B.trio>=alto)&(B.pm>=q0[1])).fillna(False); B['u']=np.where(B.z>0,1/1.1,np.where(B.z<0,-1.,0.)); B[['id','fecha','temp','trio','pm','z','u','sel']].to_pickle('des.pkl')
D=D.copy(); D['sel']=((D.trio>=alto)&(D.pm>=q0[1])).fillna(False); R=[]
for i,t,p,fe,z,s,ml in zip(D.id,D.trio,D.pm,D.fecha,D.z,D.sel,D.ml):
    r=dict(id=i,trio=t,pm=p,fecha=fe,z=z,sel=s,ml=ml)
    for k in(0,1,2,3,4,5,6):
        c=G['compra'](i,60,1,k)
        if c: r.update({f'p{k}':c[0],f'g{k}':c[1],f'u{k}':c[2],f'L{k}':c[3]})
    R.append(r)
K=pd.DataFrame(R); K.to_pickle('desk.pkl'); print(K[K.sel].u0.describe())
