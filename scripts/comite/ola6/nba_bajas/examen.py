import sys; sys.argv=['x']; exec(open('estudio.py').read().split("if __name__=='__main__':")[0])
L=np.where(baj&(et>=3),1,np.where(baj&(et<=-3),-1,0)); E=tt-to
def u_(l,pe=0.): w=pagos(sp,to,pe); return np.where(l>0,w['O'],np.where(l<0,w['U'],np.nan))
f=lambda r:'n {} {:+.1f}% z{:+.2f}'.format(*r)
u=u_(L); print('ENTRENO',f(res(u,epo==1)),'ELEGIR',f(res(u,epo==2)),'CIEGO',f(res(u,epo==3)),'TODO',f(res(u,epo>0)))
for p in(.5,1.): print('peor',p,[f(res(u_(L,p),epo==e)) for e in(1,2,3)])
print('Más',[f(res(np.where(L>0,u,np.nan),epo==e)) for e in(1,2,3)]); print('Menos',[f(res(np.where(L<0,u,np.nan),epo==e)) for e in(1,2,3)])
T=X.temp.values
for y in range(2007,2027): print(y,f(res(u,T==y)),end=' · ')
print()
print('fase regular',[f(res(np.where(X.season_type.values==2,u,np.nan),epo==e)) for e in(1,2,3)])
for pc in(1.5,2,3):
    for c in(2,3,4,5):
        bj=(hp>=pc)|(ap_>=pc); l=np.where(bj&(et>=c),1,np.where(bj&(et<=-c),-1,0)); print(f'pérdida {pc} dif {c}',[f(res(u_(l),epo==e)) for e in(1,2,3)])
mov=(X.to_c-X.to_o).values
for e in(1,2,3): k=(L!=0)&(epo==e)&np.isfinite(E); print('época',e,'error a favor nuestro',(L*E)[k].mean().round(2),'movimiento salida→cierre a favor',np.nanmean((L*mov)[k]).round(2))
k=(epo==3)&np.isfinite(u)&(L!=0); d=pd.DataFrame(dict(u=u[k],h=X.h_e.values[k],a=X.a_e.values[k],d=dia[k]))
eq=pd.concat([d[['h','u']].set_axis(['e','u'],axis=1),d[['a','u']].set_axis(['e','u'],axis=1)]).groupby('e').u.sum().nlargest(3).index; x=d[~d.h.isin(eq)&~d.a.isin(eq)]; print('sin 3 mejores equipos',len(x),round(100*x.u.mean(),1)); dd=d.groupby('d').u.sum().nlargest(5).index; x=d[~d.d.isin(dd)]; print('sin 5 mejores días',len(x),round(100*x.u.mean(),1))
