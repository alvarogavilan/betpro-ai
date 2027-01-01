import io,contextlib,sys,numpy as np,pandas as pd
src=open('/home/user/betpro-ai/scripts/comite/suelo_cero/estudio.py').read().split("lo,hi=")[0]
with contextlib.redirect_stdout(io.StringIO()): exec(src)
t=pd.read_pickle('/home/user/ag_datos/ola3_uni_mercados/t.pkl').set_index('id'); u['dd']=pd.to_datetime(u.d).dt.strftime('%Y-%m-%d'); u['f0']=pd.to_datetime(u.dd); u['dv']=u.id.map(t.dv); u=u.sort_values(['f0','id']).reset_index(drop=True); u['campo']=np.where(u.neu.fillna(False).astype(bool),'n'+u.lat.round(1).astype(str)+u.lon.round(1).astype(str),u.hid.astype(str))
def rareza(col):
    o=pd.Series(np.nan,u.index)
    for _,q in u[u[col].notna()].groupby('campo'):
        f=q.f0.values; v=q[col].values
        for i in range(len(q)):
            k=(f<f[i])&(f>=f[i]-np.timedelta64(400,'D')); w=v[k][-20:]
            if len(w)>=8: o[q.index[i]]=v[i]-w.mean()
    return o
u['D']=rareza('ap'); u['Dc']=rareza('cl'); act=(u.x<=-7.8)|(u.dv<=-10)|((u.dv/10+u.x/7.8)<=-1)
if __name__=='__main__':
    print('con rareza',int(u.D.notna().sum()),u[u.D.notna()].groupby('y').size().to_dict(),'desv',u.D.std().round(2)); El={}
    for lado,s in(('Menos',1),('Más',-1)):
        for c in(1.5,2,2.5,3):
            k=(s*u.D>=c); q={y:u[k&(u.y==y)] for y in(2024,2025)}; x={y:g(q[y],s<0) for y in q}; zz=[float(r(x[y],q[y].dd).split('z ')[-1]) if len(q[y])>=60 else -9 for y in q]; El.setdefault(lado,[]).append((min(zz),c)); print(lado,'D',s*c,{y:r(x[y],q[y].dd) for y in q})
    for lado,s in(('Menos',1),('Más',-1)):
        z,c=max(El[lado]); print('\n###',lado,'corte elegido',c,'z mínima',z)
        if z<1: print('no pasa'); continue
        k=s*u.D>=c; q=u[k]; m=s<0; x=g(q,m); w=q[q.y==2026]; print('CIEGO 2026',r(g(w,m),w.dd),'| total',r(x,q.dd),'| acierta',round(100*((q.pts-q.ap)*s<0).sum()/(q.pts!=q.ap).sum(),1))
        kc=s*u.Dc>=c; h=u[kc].assign(ap=u.cl[kc]); print('cierre',r(g(h,m),h.dd),{y:r(g(h[h.y==y],m),h.dd) for y in(2024,2025,2026)})
        print('media peor',r(g(q.assign(ap=q.ap-.5*s),m),q.dd),'| una peor',r(g(q.assign(ap=q.ap-s),m),q.dd)); db=x.groupby(q.dd).sum().nlargest(5).index; hb=x.groupby(q.campo).sum().nlargest(3).index; a=~q.dd.isin(db)&~q.campo.isin(hb); print('sin mejores',r(x[a],q.dd),'| sin lo activo',r(x[~act[q.index]],q.dd),{y:r(x[~act[q.index]&(q.y==y)],q.dd) for y in(2024,2025,2026)})
        b=q[q.cl.notna()]; print('línea: rareza media',b.D.mean().round(2),'se corrige al cierre',(b.cl-b.ap).mean().round(2),'| resultado − línea',(q.pts-q.ap).mean().round(2),'| sin los que se mueven ≥1,5',r(g(b[(b.cl-b.ap).abs()<1.5],m),b.dd),'| casas',{n:r(x[q.casa==n],q.dd) for n,v in q.casa.value_counts().items() if v>=60})
        rg=np.random.default_rng(4); mes=u.f0.dt.strftime('%Y-%m'); G=g(u,m); base=u.D.notna(); idx=[v.index.values for _,v in u[base].groupby(mes[base])]; kk=k.values.copy(); sm=[]
        for _ in range(500):
            p=np.zeros(len(u),bool)
            for i in idx: p[i]=kk[rg.permutation(i)]
            sm.append(G[p].mean())
        print('azar mismo mes: media %.1f%%, lo igualan %.1f%%'%(100*np.mean(sm),100*np.mean(np.array(sm)>=x.mean())))
        print('meses',{int(n):r(x[q.f0.dt.month==n],q.dd) for n in range(2,7)}); print('ladder +1,+2',[round(100*((q.pts-q.ap-s*j)*s<0).sum()/(q.pts!=q.ap+s*j).sum(),1) for j in(0,1,2)]); dd=x.groupby(q.dd).sum(); print('días verdes/rojos',int((dd>0).sum()),int((dd<0).sum()),'por año',q.groupby('y').size().to_dict())
