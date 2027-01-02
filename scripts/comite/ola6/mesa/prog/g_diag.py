import sys; sys.argv=['x']
exec(open('/home/user/ag_datos/ola6/mesa/prog/f_prueba.py').read().split("if __name__")[0])
print('solo ENTRENO+ELEGIR, partidos',len(D),'| gana el favorito',D.y.where(fav[:,0],1-D.y)[S].mean().round(3),'precio decía',qm.max(1)[S].mean().round(3))
for a,b in((.5,.55),(.55,.6),(.6,.65),(.65,.7),(.7,.8),(.8,1)):
    m=S&(qm.max(1)>=a)&(qm.max(1)<b); print(a,b,m.sum(),'precio',qm.max(1)[m].mean().round(3),'real',np.where(fav[:,0],D.y,1-D.y)[m].mean().round(3))
b=apuestas('F5'); print('F5 por grupo',{k+' '+e:(len(x),round(100*x.g.mean(),1)) for (k,e),x in b.groupby(['gr','ep'])})
e=pd.read_pickle(B+'enlace.pkl'); c=e.s0.str.contains(',')&e.s1.str.contains(','); v=(e.o0<e.cubo)
print('con foto previa',v.sum(),'sin resultado',(v&(e.nc==0)).sum(),'de ellos nombres checos/polacos',(v&(e.nc==0)&c).sum())
